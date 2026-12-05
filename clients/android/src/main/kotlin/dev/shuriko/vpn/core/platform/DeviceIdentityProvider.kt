package dev.shuriko.vpn.core.platform

import android.annotation.SuppressLint
import android.content.Context
import android.provider.Settings
import java.security.MessageDigest
import java.util.Locale

/**
 * Derives a privacy-preserving, deterministic device identifier for server-side guest quota
 * enforcement.
 *
 * Uses Android's app-signing-scoped [Settings.Secure.ANDROID_ID] (unique per device, user profile,
 * and signing key on Android 8+, requiring zero runtime permissions, surviving app data clears and
 * reinstalls) and hashes it with SHA-256 and a fixed domain separator before leaving the device.
 * The raw Android ID is never transmitted or stored by the server.
 */
object DeviceIdentityProvider {
    private const val DOMAIN_PREFIX = "shuriko-guest-device-v1:"

    @SuppressLint("HardwareIds")
    fun hashedDeviceId(context: Context?): String? {
        if (context == null) return null
        val raw = runCatching {
            Settings.Secure.getString(context.contentResolver, Settings.Secure.ANDROID_ID)
        }.getOrNull()
        return hashRawAndroidId(raw)
    }

    internal fun hashRawAndroidId(rawAndroidId: String?): String? {
        val normalized = rawAndroidId?.trim()?.lowercase(Locale.ROOT)
        if (normalized.isNullOrEmpty()) return null
        val digest = MessageDigest.getInstance("SHA-256")
            .digest((DOMAIN_PREFIX + normalized).toByteArray(Charsets.UTF_8))
        return digest.joinToString(separator = "") { byte -> "%02x".format(byte) }
    }
}
