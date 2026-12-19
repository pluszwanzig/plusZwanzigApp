package io.github.pluszwanzig.app.nativetools

import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.IOException
import java.util.zip.ZipEntry
import java.util.zip.ZipInputStream
import java.util.zip.ZipOutputStream

/**
 * Content of the backup file: a ZIP archive with `data.json` and the files under `files/`,
 * encrypted as a whole with [BackupCrypto].
 */
internal object BackupArchive {
  const val DATA = "data.json"
  /** Only names assigned by the app; protects against paths outside the target folder when unpacking. */
  private val FILE_NAME = Regex("^files/(tickets|evidence)/[A-Za-z0-9_-]{1,64}\\.[a-z0-9]{1,8}$")
  /** Upper limit for the unpacked content (protection against manipulated archives). */
  private const val MAX_TOTAL_BYTES = 4L shl 30
  private const val MAX_DATA_BYTES = 64L shl 20

  class BackupFile(val name: String, val file: File)

  /** Writes to a temporary file first and renames it only on success. */
  fun write(target: File, password: String, dataJson: String, files: List<BackupFile>) {
    files.forEach { require(FILE_NAME.matches(it.name)) { "Invalid file name: ${it.name}" } }
    require(files.map { it.name }.toSet().size == files.size) { "Duplicate file name" }
    val tmp = File(target.path + ".tmp")
    try {
      ZipOutputStream(BackupCrypto.encrypt(FileOutputStream(tmp), password)).use { zip ->
        zip.putNextEntry(ZipEntry(DATA))
        zip.write(dataJson.toByteArray(Charsets.UTF_8))
        zip.closeEntry()
        for (f in files) {
          zip.putNextEntry(ZipEntry(f.name))
          FileInputStream(f.file).use { it.copyTo(zip) }
          zip.closeEntry()
        }
      }
      if (!tmp.renameTo(target)) throw IOException("Could not save backup")
    } finally {
      tmp.delete()
    }
  }

  /**
   * Decrypts and unpacks into [outDir] (must be empty). If anything fails, [outDir] is empty afterwards.
   * Success means: every chunk authenticated, up to the end of the file.
   */
  fun read(source: File, password: String, outDir: File) {
    require(outDir.isDirectory && outDir.list().isNullOrEmpty()) { "Target folder must be empty" }
    try {
      BackupCrypto.decrypt(FileInputStream(source), password).use { plain ->
        val zip = ZipInputStream(plain)
        val seen = HashSet<String>()
        var total = 0L
        while (true) {
          val entry = zip.nextEntry ?: break
          val name = entry.name
          if (entry.isDirectory || !(name == DATA || FILE_NAME.matches(name)) || !seen.add(name)) {
            throw BackupCrypto.CorruptException("Unexpected entry in backup")
          }
          val limit = if (name == DATA) MAX_DATA_BYTES else MAX_TOTAL_BYTES - total
          val target = File(outDir, name)
          target.parentFile?.mkdirs()
          total += FileOutputStream(target).use { copyLimited(zip, it, limit) }
        }
        if (DATA !in seen) throw BackupCrypto.CorruptException("Backup without data")
        // ZipInputStream stops before the end of the file; read the rest so the last chunk is verified too.
        val sink = ByteArray(64 * 1024)
        while (plain.read(sink) >= 0) Unit
      }
    } catch (e: Exception) {
      outDir.listFiles()?.forEach { it.deleteRecursively() }
      throw e
    }
  }

  private fun copyLimited(from: ZipInputStream, to: FileOutputStream, limit: Long): Long {
    val buf = ByteArray(64 * 1024)
    var n = 0L
    while (true) {
      val r = from.read(buf)
      if (r < 0) return n
      n += r
      if (n > limit) throw BackupCrypto.CorruptException("Backup too large")
      to.write(buf, 0, r)
    }
  }
}
