package dev.shuriko.vpn.connect

import java.math.BigInteger
import java.security.SecureRandom
import java.util.Base64

/**
 * Portable RFC 7748 X25519 keypair generator for WireGuard across Android, iOS, Windows, and Linux.
 * Eliminates the need for platform-specific JNI libraries when generating client keys.
 */
data class WgKeyPair(
    val privateKeyBase64: String,
    val publicKeyBase64: String,
) {
    companion object {
        private val P: BigInteger = BigInteger.ONE.shiftLeft(255).subtract(BigInteger.valueOf(19))
        private val A24: BigInteger = BigInteger.valueOf(121665)

        fun generate(random: SecureRandom = SecureRandom()): WgKeyPair {
            val raw = ByteArray(32)
            random.nextBytes(raw)
            clamp(raw)
            val pub = scalarMultBase(raw)
            return WgKeyPair(
                privateKeyBase64 = Base64.getEncoder().encodeToString(raw),
                publicKeyBase64 = Base64.getEncoder().encodeToString(pub),
            )
        }

        fun fromPrivateKeyBase64(privateKeyBase64: String): WgKeyPair {
            val raw = Base64.getDecoder().decode(privateKeyBase64.trim())
            require(raw.size == 32) { "WireGuard private key must be 32 bytes" }
            val clamped = raw.copyOf()
            clamp(clamped)
            val pub = scalarMultBase(clamped)
            return WgKeyPair(
                privateKeyBase64 = Base64.getEncoder().encodeToString(clamped),
                publicKeyBase64 = Base64.getEncoder().encodeToString(pub),
            )
        }

        private fun clamp(k: ByteArray) {
            k[0] = (k[0].toInt() and 248).toByte()
            k[31] = (k[31].toInt() and 127).toByte()
            k[31] = (k[31].toInt() or 64).toByte()
        }

        internal fun scalarMultBase(scalar: ByteArray): ByteArray {
            val k = decodeScalar(scalar)
            val u = BigInteger.valueOf(9)
            var x1 = u
            var x2 = BigInteger.ONE
            var z2 = BigInteger.ZERO
            var x3 = u
            var z3 = BigInteger.ONE
            var swap = 0

            for (t in 254 downTo 0) {
                val kt = if (k.testBit(t)) 1 else 0
                swap = swap xor kt
                if (swap != 0) {
                    val tx = x2; x2 = x3; x3 = tx
                    val tz = z2; z2 = z3; z3 = tz
                }
                swap = kt

                val a = x2.add(z2).mod(P)
                val aa = a.multiply(a).mod(P)
                val b = x2.subtract(z2).mod(P)
                val bb = b.multiply(b).mod(P)
                val e = aa.subtract(bb).mod(P)
                val c = x3.add(z3).mod(P)
                val d = x3.subtract(z3).mod(P)
                val da = d.multiply(a).mod(P)
                val cb = c.multiply(b).mod(P)

                val sum = da.add(cb).mod(P)
                x3 = sum.multiply(sum).mod(P)
                val diff = da.subtract(cb).mod(P)
                z3 = x1.multiply(diff.multiply(diff).mod(P)).mod(P)
                x2 = aa.multiply(bb).mod(P)
                z2 = e.multiply(aa.add(A24.multiply(e).mod(P)).mod(P)).mod(P)
            }

            if (swap != 0) {
                val tx = x2; x2 = x3; x3 = tx
                val tz = z2; z2 = z3; z3 = tz
            }

            val z2Inv = z2.modPow(P.subtract(BigInteger.TWO), P)
            val result = x2.multiply(z2Inv).mod(P)
            return encodeUCoordinate(result)
        }

        private fun decodeScalar(bytes: ByteArray): BigInteger {
            val copy = bytes.copyOf(32)
            clamp(copy)
            val reversed = ByteArray(32) { i -> copy[31 - i] }
            return BigInteger(1, reversed)
        }

        private fun encodeUCoordinate(u: BigInteger): ByteArray {
            val raw = u.toByteArray()
            val out = ByteArray(32)
            val start = if (raw.size > 32 && raw[0] == 0.toByte()) 1 else 0
            val count = minOf(32, raw.size - start)
            for (i in 0 until count) {
                out[i] = raw[raw.size - 1 - i]
            }
            return out
        }
    }
}
