package io.github.pluszwanzig.app.nativetools

import java.io.ByteArrayOutputStream
import java.io.DataInputStream
import java.io.EOFException
import java.io.IOException
import java.io.InputStream
import java.io.OutputStream
import java.io.PushbackInputStream
import java.security.SecureRandom
import java.text.Normalizer
import javax.crypto.AEADBadTagException
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * Encrypted backup file, format 1.
 *
 * Header (37 bytes, also the additional authenticated data of every chunk):
 *   "PLUS20BK" · format version (1) · key derivation (1 = PBKDF2-HMAC-SHA256) ·
 *   iterations (uint32, big endian) · salt (16) · nonce prefix (7)
 * Then chunks of 1 MiB plaintext each, encrypted individually with AES-256-GCM (16-byte tag).
 * Nonce per chunk: prefix (7) · chunk counter (uint32) · 1 for the last chunk, otherwise 0.
 * This detects swapped, missing or truncated chunks (STREAM construction).
 */
internal object BackupCrypto {
  private val MAGIC = "PLUS20BK".toByteArray(Charsets.US_ASCII)
  private const val VERSION: Byte = 1
  private const val KDF_PBKDF2_SHA256: Byte = 1
  /** OWASP recommendation for PBKDF2-HMAC-SHA256 (as of 2023). */
  const val ITERATIONS = 600_000
  private const val MIN_ITERATIONS = 100_000
  private const val MAX_ITERATIONS = 10_000_000
  private const val SALT_BYTES = 16
  private const val PREFIX_BYTES = 7
  const val HEADER_BYTES = 8 + 1 + 1 + 4 + SALT_BYTES + PREFIX_BYTES
  const val CHUNK_BYTES = 1 shl 20
  private const val TAG_BYTES = 16

  class WrongPasswordException : IOException("Wrong password or corrupt file")
  class CorruptException(message: String) : IOException(message)
  class NotABackupException : IOException("Not a +20 backup file")

  /** Writes the header and returns a stream that seals the last chunk when closed. */
  fun encrypt(out: OutputStream, password: String, iterations: Int = ITERATIONS): OutputStream {
    val random = SecureRandom()
    val salt = ByteArray(SALT_BYTES).also(random::nextBytes)
    val prefix = ByteArray(PREFIX_BYTES).also(random::nextBytes)
    val header = ByteArrayOutputStream(HEADER_BYTES).apply {
      write(MAGIC)
      write(VERSION.toInt())
      write(KDF_PBKDF2_SHA256.toInt())
      write(intBytes(iterations))
      write(salt)
      write(prefix)
    }.toByteArray()
    out.write(header)
    return EncryptingStream(out, deriveKey(password, salt, iterations), header, prefix)
  }

  /** Reads and checks the header; the stream only returns authenticated plaintext. */
  fun decrypt(input: InputStream, password: String): InputStream {
    val header = ByteArray(HEADER_BYTES)
    try {
      DataInputStream(input).readFully(header)
    } catch (e: EOFException) {
      throw NotABackupException()
    }
    if (!header.copyOfRange(0, MAGIC.size).contentEquals(MAGIC)) throw NotABackupException()
    if (header[8] != VERSION || header[9] != KDF_PBKDF2_SHA256) {
      throw CorruptException("Unknown format version")
    }
    val iterations = readInt(header, 10)
    if (iterations !in MIN_ITERATIONS..MAX_ITERATIONS) throw CorruptException("Invalid iteration count")
    val salt = header.copyOfRange(14, 14 + SALT_BYTES)
    val prefix = header.copyOfRange(14 + SALT_BYTES, HEADER_BYTES)
    return DecryptingStream(input, deriveKey(password, salt, iterations), header, prefix)
  }

  /**
   * Password in Unicode NFC and UTF-8, so that identical-looking input yields the same key on every device.
   * PBKDF2 is computed here directly (RFC 8018, only `Mac("HmacSHA256")`) instead of via `SecretKeyFactory`,
   * so the key derivation does not depend on the security provider of the device.
   */
  private fun deriveKey(password: String, salt: ByteArray, iterations: Int): SecretKey {
    val bytes = Normalizer.normalize(password, Normalizer.Form.NFC).toByteArray(Charsets.UTF_8)
    try {
      val raw = pbkdf2HmacSha256(bytes, salt, iterations, 32)
      return SecretKeySpec(raw, "AES").also { raw.fill(0) }
    } finally {
      bytes.fill(0)
    }
  }

  /** PBKDF2 with HMAC-SHA256 per RFC 8018, section 5.2. */
  internal fun pbkdf2HmacSha256(password: ByteArray, salt: ByteArray, iterations: Int, length: Int): ByteArray {
    require(password.isNotEmpty()) { "Empty password" }
    require(iterations >= 1 && length >= 1)
    val mac = Mac.getInstance("HmacSHA256")
    mac.init(SecretKeySpec(password, "HmacSHA256"))
    val out = ByteArray(length)
    var block = 1
    var pos = 0
    while (pos < length) {
      mac.update(salt)
      mac.update(intBytes(block))
      var u = mac.doFinal()
      val t = u.copyOf()
      for (i in 2..iterations) {
        u = mac.doFinal(u)
        for (k in t.indices) t[k] = (t[k].toInt() xor u[k].toInt()).toByte()
      }
      val n = minOf(t.size, length - pos)
      System.arraycopy(t, 0, out, pos, n)
      t.fill(0)
      u.fill(0)
      pos += n
      block++
    }
    return out
  }

  private fun cipher(mode: Int, key: SecretKey, header: ByteArray, prefix: ByteArray, counter: Long, last: Boolean) =
    Cipher.getInstance("AES/GCM/NoPadding").apply {
      val nonce = prefix + intBytes(counter.toInt()) + byteArrayOf(if (last) 1 else 0)
      init(mode, key, GCMParameterSpec(TAG_BYTES * 8, nonce))
      updateAAD(header)
    }

  private class EncryptingStream(
    private val out: OutputStream,
    private val key: SecretKey,
    private val header: ByteArray,
    private val prefix: ByteArray,
  ) : OutputStream() {
    private val buf = ByteArray(CHUNK_BYTES)
    private var len = 0
    private var counter = 0L
    private var closed = false

    override fun write(b: Int) = write(byteArrayOf(b.toByte()), 0, 1)

    override fun write(b: ByteArray, off: Int, length: Int) {
      check(!closed) { "Stream is closed" }
      var pos = off
      var rest = length
      while (rest > 0) {
        val n = minOf(rest, CHUNK_BYTES - len)
        System.arraycopy(b, pos, buf, len, n)
        len += n
        pos += n
        rest -= n
        if (len == CHUNK_BYTES) writeChunk(last = false)
      }
    }

    override fun close() {
      if (closed) return
      writeChunk(last = true)
      closed = true
      buf.fill(0)
      out.close()
    }

    private fun writeChunk(last: Boolean) {
      if (counter > UINT32_MAX) throw IOException("Backup too large")
      out.write(cipher(Cipher.ENCRYPT_MODE, key, header, prefix, counter, last).doFinal(buf, 0, len))
      counter++
      len = 0
    }
  }

  private class DecryptingStream(
    input: InputStream,
    private val key: SecretKey,
    private val header: ByteArray,
    private val prefix: ByteArray,
  ) : InputStream() {
    private val input = PushbackInputStream(input, 1)
    private val sealed = ByteArray(CHUNK_BYTES + TAG_BYTES)
    private var plain = ByteArray(0)
    private var pos = 0
    private var counter = 0L
    private var done = false

    override fun read(): Int {
      val one = ByteArray(1)
      return if (read(one, 0, 1) < 0) -1 else one[0].toInt() and 0xff
    }

    override fun read(b: ByteArray, off: Int, len: Int): Int {
      if (len == 0) return 0
      while (pos == plain.size) {
        if (done) return -1
        nextChunk()
      }
      val n = minOf(len, plain.size - pos)
      System.arraycopy(plain, pos, b, off, n)
      pos += n
      return n
    }

    override fun close() = input.close()

    private fun nextChunk() {
      val n = readUpTo(sealed)
      // A full chunk is only the last one if nothing follows it.
      val last = n < sealed.size || peekEnd()
      if (n < TAG_BYTES) throw CorruptException("File truncated")
      if (counter > UINT32_MAX) throw CorruptException("File too large")
      plain = try {
        cipher(Cipher.DECRYPT_MODE, key, header, prefix, counter, last).doFinal(sealed, 0, n)
      } catch (e: AEADBadTagException) {
        throw if (counter == 0L) WrongPasswordException() else CorruptException("File corrupt")
      }
      pos = 0
      counter++
      done = last
    }

    private fun readUpTo(target: ByteArray): Int {
      var n = 0
      while (n < target.size) {
        val r = input.read(target, n, target.size - n)
        if (r < 0) break
        n += r
      }
      return n
    }

    private fun peekEnd(): Boolean {
      val b = input.read()
      if (b < 0) return true
      input.unread(b)
      return false
    }
  }

  private const val UINT32_MAX = 0xffff_ffffL

  private fun intBytes(v: Int) = byteArrayOf((v ushr 24).toByte(), (v ushr 16).toByte(), (v ushr 8).toByte(), v.toByte())

  private fun readInt(b: ByteArray, at: Int) =
    ((b[at].toInt() and 0xff) shl 24) or ((b[at + 1].toInt() and 0xff) shl 16) or
      ((b[at + 2].toInt() and 0xff) shl 8) or (b[at + 3].toInt() and 0xff)
}
