package io.github.pluszwanzig.app.nativetools

import java.io.ByteArrayInputStream
import java.io.ByteArrayOutputStream
import java.io.File
import java.nio.file.Files
import java.util.Random
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

/** Low iteration count only in tests; the app uses [BackupCrypto.ITERATIONS]. */
private const val FAST = 100_000

class BackupCryptoTest {
  private fun seal(plain: ByteArray, password: String = "geheim123"): ByteArray {
    val out = ByteArrayOutputStream()
    BackupCrypto.encrypt(out, password, FAST).use { it.write(plain) }
    return out.toByteArray()
  }

  private fun open(sealed: ByteArray, password: String = "geheim123"): ByteArray =
    BackupCrypto.decrypt(ByteArrayInputStream(sealed), password).use { it.readBytes() }

  private fun bytes(n: Int) = ByteArray(n).also { Random(n.toLong()).nextBytes(it) }

  private inline fun <reified T : Throwable> assertThrows(block: () -> Unit) {
    try {
      block()
    } catch (e: Throwable) {
      assertTrue("expected ${T::class.simpleName}, was $e", e is T)
      return
    }
    throw AssertionError("no ${T::class.simpleName}")
  }

  @Test
  fun roundTripAtChunkBoundaries() {
    val c = BackupCrypto.CHUNK_BYTES
    for (n in listOf(0, 1, c - 1, c, c + 1, 2 * c, 2 * c + 17)) {
      val plain = bytes(n)
      val sealed = seal(plain)
      val chunks = n / c + 1
      assertEquals("size at $n", BackupCrypto.HEADER_BYTES + n + 16 * chunks, sealed.size)
      assertArrayEquals("content at $n", plain, open(sealed))
    }
  }

  @Test
  fun sameInputGivesDifferentFiles() {
    val plain = bytes(100)
    assertTrue(!seal(plain).contentEquals(seal(plain)))
  }

  @Test
  fun unicodePasswordIsNormalized() {
    val composed = "Grüße"
    val decomposed = "Grüße"
    assertArrayEquals(bytes(10), open(seal(bytes(10), composed), decomposed))
  }

  @Test
  fun wrongPasswordIsRejected() {
    assertThrows<BackupCrypto.WrongPasswordException> { open(seal(bytes(10)), "falsch") }
  }

  @Test
  fun everyTamperedByteIsDetected() {
    val sealed = seal(bytes(BackupCrypto.CHUNK_BYTES + 100))
    // Header, first chunk, tag of the first chunk, second chunk, last byte
    for (at in listOf(9, 12, 20, 40, 1000, BackupCrypto.HEADER_BYTES + BackupCrypto.CHUNK_BYTES + 5, sealed.size - 1)) {
      val bad = sealed.copyOf().also { it[at] = (it[at].toInt() xor 1).toByte() }
      assertThrows<java.io.IOException> { open(bad) }
    }
  }

  @Test
  fun truncationIsDetected() {
    val c = BackupCrypto.CHUNK_BYTES
    val sealed = seal(bytes(2 * c + 50))
    // mid-chunk, exactly at a chunk boundary, header only, empty
    for (len in listOf(sealed.size - 1, BackupCrypto.HEADER_BYTES + c + 16, BackupCrypto.HEADER_BYTES, 0)) {
      assertThrows<java.io.IOException> { open(sealed.copyOf(len)) }
    }
  }

  @Test
  fun swappedChunksAreDetected() {
    val c = BackupCrypto.CHUNK_BYTES + 16
    val h = BackupCrypto.HEADER_BYTES
    val sealed = seal(bytes(3 * BackupCrypto.CHUNK_BYTES))
    // Swap chunks 1 and 2 (a failure in chunk 0 counts as "wrong password")
    val swapped = sealed.copyOf()
    System.arraycopy(sealed, h + 2 * c, swapped, h + c, c)
    System.arraycopy(sealed, h + c, swapped, h + 2 * c, c)
    assertThrows<BackupCrypto.CorruptException> { open(swapped) }
  }

  private fun hex(b: ByteArray) = b.joinToString("") { "%02x".format(it) }

  @Test
  fun pbkdf2MatchesRfc7914TestVectors() {
    // RFC 7914, section 11: PBKDF2-HMAC-SHA256
    assertEquals(
      "55ac046e56e3089fec1691c22544b605f94185216dde0465e68b9d57c20dacbc" +
        "49ca9cccf179b645991664b39d77ef317c71b845b1e30bd509112041d3a19783",
      hex(BackupCrypto.pbkdf2HmacSha256("passwd".toByteArray(), "salt".toByteArray(), 1, 64)),
    )
    assertEquals(
      "4ddcd8f60b98be21830cee5ef22701f9641a4418d04c0414aeff08876b34ab56" +
        "a1d425a1225833549adb841b51c9b3176a272bdebba1d078478f62b397f33c8d",
      hex(BackupCrypto.pbkdf2HmacSha256("Password".toByteArray(), "NaCl".toByteArray(), 80000, 64)),
    )
  }

  @Test
  fun pbkdf2MatchesJavaStandardImplementation() {
    // Cross-check against the JVM's SecretKeyFactory (on Android only available from version 8), also with umlauts
    val salt = bytes(16)
    for (pw in listOf("geheim123", "Grüße aus Köln", "密码-pässwörd-🚆")) {
      val factory = javax.crypto.SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256")
        .generateSecret(javax.crypto.spec.PBEKeySpec(pw.toCharArray(), salt, 1000, 256)).encoded
      assertArrayEquals(pw, factory, BackupCrypto.pbkdf2HmacSha256(pw.toByteArray(Charsets.UTF_8), salt, 1000, 32))
    }
  }

  @Test
  fun foreignFileIsNoBackup() {
    assertThrows<BackupCrypto.NotABackupException> { open("%PDF-1.7 not a backup, but long enough".toByteArray()) }
  }
}

class BackupArchiveTest {
  private fun tempDir(): File = Files.createTempDirectory("backup-test").toFile()

  @Test
  fun writeAndReadBack() {
    val dir = tempDir()
    val pdf = File(dir, "a.pdf").apply { writeBytes(ByteArray(3_000_000) { it.toByte() }) }
    val photo = File(dir, "b.jpg").apply { writeBytes(byteArrayOf(1, 2, 3)) }
    val target = File(dir, "x.plus20")
    BackupArchive.write(
      target,
      "pw-12345",
      """{"version":1,"text":"Grüße"}""",
      listOf(
        BackupArchive.BackupFile("files/tickets/abc-1.pdf", pdf),
        BackupArchive.BackupFile("files/evidence/def-2.jpg", photo),
      ),
    )
    assertTrue(!File(dir, "x.plus20.tmp").exists())

    val out = File(dir, "out").apply { mkdirs() }
    BackupArchive.read(target, "pw-12345", out)
    assertEquals("""{"version":1,"text":"Grüße"}""", File(out, "data.json").readText())
    assertArrayEquals(pdf.readBytes(), File(out, "files/tickets/abc-1.pdf").readBytes())
    assertArrayEquals(photo.readBytes(), File(out, "files/evidence/def-2.jpg").readBytes())
    dir.deleteRecursively()
  }

  @Test
  fun failedReadLeavesOutDirEmpty() {
    val dir = tempDir()
    val target = File(dir, "x.plus20")
    BackupArchive.write(target, "richtig1", "{}", emptyList())
    val out = File(dir, "out").apply { mkdirs() }
    try {
      BackupArchive.read(target, "falsch12", out)
      throw AssertionError("no error")
    } catch (e: BackupCrypto.WrongPasswordException) {
      assertTrue(out.list()!!.isEmpty())
    }
    dir.deleteRecursively()
  }

  @Test
  fun truncatedArchiveFailsAndCleansUp() {
    val dir = tempDir()
    val big = File(dir, "big.pdf").apply { writeBytes(ByteArray(2_500_000) { (it * 7).toByte() }) }
    val target = File(dir, "x.plus20")
    BackupArchive.write(target, "richtig1", "{}", listOf(BackupArchive.BackupFile("files/tickets/big.pdf", big)))
    val cut = File(dir, "cut.plus20").apply { writeBytes(target.readBytes().copyOf(target.length().toInt() - 10)) }
    val out = File(dir, "out").apply { mkdirs() }
    try {
      BackupArchive.read(cut, "richtig1", out)
      throw AssertionError("no error")
    } catch (e: java.io.IOException) {
      assertTrue(out.list()!!.isEmpty())
    }
    dir.deleteRecursively()
  }

  @Test
  fun pathTraversalIsRejected() {
    val dir = tempDir()
    val target = File(dir, "evil.plus20")
    // A correctly encrypted archive with an entry outside the target folder
    ZipOutputStream(BackupCrypto.encrypt(target.outputStream(), "richtig1", FAST)).use { zip ->
      zip.putNextEntry(ZipEntry("data.json"))
      zip.write("{}".toByteArray())
      zip.closeEntry()
      zip.putNextEntry(ZipEntry("files/tickets/../../evil.pdf"))
      zip.write(1)
      zip.closeEntry()
    }
    val out = File(dir, "out").apply { mkdirs() }
    try {
      BackupArchive.read(target, "richtig1", out)
      throw AssertionError("no error")
    } catch (e: BackupCrypto.CorruptException) {
      assertTrue(out.list()!!.isEmpty())
      assertTrue(!File(dir, "evil.pdf").exists())
    }
    dir.deleteRecursively()
  }

  @Test(expected = IllegalArgumentException::class)
  fun writeRejectsForeignNames() {
    val dir = tempDir()
    BackupArchive.write(File(dir, "x"), "richtig1", "{}", listOf(BackupArchive.BackupFile("../x.pdf", File(dir, "x"))))
  }
}
