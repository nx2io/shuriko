package dev.shuriko.vpn.desktop.core.platform

import java.util.prefs.Preferences

/**
 * Platform-neutral key-value preference store contract so storage and feature logic
 * never depend directly on `java.util.prefs.Preferences`.
 */
interface DesktopPreferencesStore {
    fun getString(key: String, default: String? = null): String?
    fun putString(key: String, value: String)
    fun getBoolean(key: String, default: Boolean): Boolean
    fun putBoolean(key: String, value: Boolean)
    fun getLong(key: String, default: Long): Long
    fun putLong(key: String, value: Long)
    fun remove(key: String)
}

/**
 * JVM desktop preference store backed by `java.util.prefs.Preferences`.
 * Uses the original `dev/shuriko/vpn/desktop` node path to preserve existing user settings
 * and session state across package restructures.
 */
class JvmPreferencesStore(
    private val prefs: Preferences = Preferences.userRoot().node(DEFAULT_NODE_PATH),
) : DesktopPreferencesStore {
    override fun getString(key: String, default: String?): String? = prefs.get(key, default)

    override fun putString(key: String, value: String) {
        prefs.put(key, value)
    }

    override fun getBoolean(key: String, default: Boolean): Boolean = prefs.getBoolean(key, default)

    override fun putBoolean(key: String, value: Boolean) {
        prefs.putBoolean(key, value)
    }

    override fun getLong(key: String, default: Long): Long = prefs.getLong(key, default)

    override fun putLong(key: String, value: Long) {
        prefs.putLong(key, value)
    }

    override fun remove(key: String) {
        prefs.remove(key)
    }

    companion object {
        const val DEFAULT_NODE_PATH: String = "dev/shuriko/vpn/desktop"
    }
}
