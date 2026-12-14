package dev.shuriko.vpn.core.storage

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class KeystoreSecretCipherTest {

    @Test
    fun identifiesEncryptedPrefixAndPreservesLegacyPlaintextOnDecrypt() {
        assertFalse(KeystoreSecretCipher.isEncrypted(null))
        assertFalse(KeystoreSecretCipher.isEncrypted(""))
        assertFalse(KeystoreSecretCipher.isEncrypted("legacy-token"))
        assertTrue(KeystoreSecretCipher.isEncrypted("enc:v1:abc123"))

        assertNull(KeystoreSecretCipher.decrypt(null))
        assertEquals("legacy-token", KeystoreSecretCipher.decrypt("legacy-token"))
        assertEquals("", KeystoreSecretCipher.decrypt(""))
    }

    @Test
    fun failsClosedForEncryptedPayloadWhenAndroidKeystoreIsUnavailable() {
        // On pure JVM without AndroidKeyStore, encrypted payloads must NOT return raw ciphertext
        assertNull(KeystoreSecretCipher.decrypt("enc:v1:not-valid-base64-or-no-keystore"))
        assertNull(KeystoreSecretCipher.decrypt("enc:v1:"))
    }

    @Test
    fun encryptLeavesEmptyOrAlreadyEncryptedInputsUnchanged() {
        assertEquals("", KeystoreSecretCipher.encrypt(""))
        assertEquals("enc:v1:already", KeystoreSecretCipher.encrypt("enc:v1:already"))
        // Falls back cleanly without throwing when AndroidKeyStore is absent
        assertEquals("raw-secret", KeystoreSecretCipher.encrypt("raw-secret"))
    }
}
