package dev.shuriko.vpn.connect

import java.security.SecureRandom
import java.util.Base64
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertNotEquals

class WgKeyPairTest {

    @Test
    fun x25519KeyPairDerivesRfc7748PublicKeyAndRoundTrips() {
        // RFC 7748 Section 6.1 scalar for base point 9:
        // a = 77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a
        // X25519(a, 9) = 8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a
        val scalarHex = "77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a"
        val expectedPubHex = "8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a"
        val scalarBytes = ByteArray(32) { i -> scalarHex.substring(i * 2, i * 2 + 2).toInt(16).toByte() }
        val privB64 = Base64.getEncoder().encodeToString(scalarBytes)
        val pair = WgKeyPair.fromPrivateKeyBase64("  $privB64  ")
        val actualPubHex = Base64.getDecoder().decode(pair.publicKeyBase64)
            .joinToString("") { "%02x".format(it) }
        assertEquals(expectedPubHex, actualPubHex)
        assertEquals(pair, WgKeyPair.fromPrivateKeyBase64(pair.privateKeyBase64))
    }

    @Test
    fun wgKeyPairEnforcesRfc7748ClampingAnd32ByteLength() {
        val generated = WgKeyPair.generate()
        val privBytes = Base64.getDecoder().decode(generated.privateKeyBase64)
        val pubBytes = Base64.getDecoder().decode(generated.publicKeyBase64)
        assertEquals(32, privBytes.size)
        assertEquals(32, pubBytes.size)

        // Verify RFC 7748 clamping bits on private key
        assertEquals(0, privBytes[0].toInt() and 0x07)
        assertEquals(0, privBytes[31].toInt() and 0x80)
        assertEquals(0x40, privBytes[31].toInt() and 0x40)

        // Distinct keypairs generated sequentially
        val second = WgKeyPair.generate(SecureRandom())
        assertNotEquals(generated.privateKeyBase64, second.privateKeyBase64)

        // Rejects non-32-byte key
        assertFailsWith<IllegalArgumentException> {
            WgKeyPair.fromPrivateKeyBase64(Base64.getEncoder().encodeToString(ByteArray(16)))
        }
    }
}
