package io.github.pluszwanzig.app.nativetools

import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Color
import android.graphics.pdf.PdfRenderer
import android.net.Uri
import android.os.ParcelFileDescriptor
import android.util.Base64
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.security.MessageDigest
import zxingcpp.BarcodeReader

/** Longest edge of a rendered PDF page in pixels. */
private const val MAX_RENDER_EDGE = 4000

/** A file in the backup: name in the archive (`files/tickets/…`) and location on the device. */
class BackupFileRecord : Record {
  @Field val name: String = ""
  @Field val uri: String = ""
}

/**
 * Reads PDFs offline (text layer, page as image, raw Aztec bytes, checksum) and writes/reads the backup file.
 * Opens files read-only and never writes to the PDF file.
 */
class NativeToolsModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("NativeTools")

    /** Control mode: original PDF unchanged, zoomable. */
    View(PdfPageView::class) {
      Prop("source") { view: PdfPageView, uri: String? -> view.setSource(uri) }
      Prop("page") { view: PdfPageView, page: Int -> view.setPage(page) }
    }

    /** Text layer of all pages (PdfRenderer text API, Android 15+; the app requires Android 16). */
    AsyncFunction("extractText") { uri: String ->
      openPdf(uri) { r ->
        (0 until r.pageCount).joinToString("\n") { i ->
          r.openPage(i).use { page -> page.textContents.joinToString("\n") { it.text } }
        }
      }
    }

    /** Renders a page as PNG into the cache; the caller deletes the file after use. */
    AsyncFunction("renderPage") { uri: String, index: Int, dpi: Int ->
      openPdf(uri) { r ->
        r.openPage(index).use { page ->
          // Cap the long edge: an A4 page at 300 dpi (3508 px) is unchanged, a poster-sized PDF does not
          // exhaust memory (ARGB, 4 bytes per pixel).
          val scale = minOf(dpi / 72f, MAX_RENDER_EDGE.toFloat() / maxOf(page.width, page.height))
          val bmp = Bitmap.createBitmap(
            maxOf(1, (page.width * scale).toInt()),
            maxOf(1, (page.height * scale).toInt()),
            Bitmap.Config.ARGB_8888,
          )
          bmp.eraseColor(Color.WHITE)
          page.render(bmp, null, null, PdfRenderer.Page.RENDER_MODE_FOR_DISPLAY)
          val out = File.createTempFile("page-", ".png", appContext.cacheDirectory)
          FileOutputStream(out).use { bmp.compress(Bitmap.CompressFormat.PNG, 100, it) }
          bmp.recycle()
          Uri.fromFile(out).toString()
        }
      }
    }

    /** Reads an Aztec code; raw bytes unchanged as Base64, or null. */
    AsyncFunction("readAztec") { imageUri: String ->
      val bmp = BitmapFactory.decodeFile(path(imageUri)) ?: throw CodedException("ERR_IMAGE", "Image not readable", null)
      try {
        val reader = BarcodeReader(BarcodeReader.Options(formats = setOf(BarcodeReader.Format.AZTEC), tryHarder = true))
        reader.read(bmp).firstNotNullOfOrNull { it.bytes }?.let { Base64.encodeToString(it, Base64.NO_WRAP) }
      } finally {
        bmp.recycle()
      }
    }

    /** Writes an encrypted backup (see BackupCrypto); returns the size in bytes. */
    AsyncFunction("createBackup") { password: String, dataJson: String, files: List<BackupFileRecord>, outUri: String ->
      val target = File(path(outUri))
      val entries = files.map { BackupArchive.BackupFile(it.name, File(path(it.uri))) }
      backupErrors { BackupArchive.write(target, password, dataJson, entries) }
      target.length().toDouble()
    }

    /** Verifies a backup and unpacks it into an empty folder; on errors the folder stays empty. */
    AsyncFunction("openBackup") { password: String, uri: String, outDirUri: String ->
      val outDir = File(path(outDirUri))
      backupErrors { BackupArchive.read(File(path(uri)), password, outDir) }
    }

    /** SHA-256 of a file as hex. */
    AsyncFunction("sha256") { uri: String ->
      val md = MessageDigest.getInstance("SHA-256")
      FileInputStream(File(path(uri))).use { input ->
        val buf = ByteArray(64 * 1024)
        while (true) {
          val n = input.read(buf)
          if (n < 0) break
          md.update(buf, 0, n)
        }
      }
      md.digest().joinToString("") { "%02x".format(it) }
    }
  }

  /** Backup format errors as fixed codes for the UI. */
  private fun <T> backupErrors(block: () -> T): T =
    try {
      block()
    } catch (e: BackupCrypto.WrongPasswordException) {
      throw CodedException("ERR_BACKUP_PASSWORD", e.message, null)
    } catch (e: BackupCrypto.NotABackupException) {
      throw CodedException("ERR_BACKUP_FOREIGN", e.message, null)
    } catch (e: BackupCrypto.CorruptException) {
      throw CodedException("ERR_BACKUP_CORRUPT", e.message, null)
    } catch (e: java.util.zip.ZipException) {
      throw CodedException("ERR_BACKUP_CORRUPT", e.message, null)
    }

  private fun path(uri: String): String =
    Uri.parse(uri).path ?: throw CodedException("ERR_PATH", "Invalid path: $uri", null)

  private fun <T> openPdf(uri: String, block: (PdfRenderer) -> T): T =
    ParcelFileDescriptor.open(File(path(uri)), ParcelFileDescriptor.MODE_READ_ONLY).use { pfd ->
      PdfRenderer(pfd).use(block)
    }
}
