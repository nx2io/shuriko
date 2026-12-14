package dev.shuriko.vpn.desktop.core.storage

import dev.shuriko.vpn.connect.DesktopSecretCipher
import dev.shuriko.vpn.desktop.app.model.DesktopDnsServerOption
import dev.shuriko.vpn.desktop.core.i18n.DesktopAppLanguage
import dev.shuriko.vpn.desktop.app.model.DesktopHomeViewMode
import dev.shuriko.vpn.desktop.app.model.DesktopLocalNetworkOption
import dev.shuriko.vpn.desktop.app.model.DesktopThemeMode
import dev.shuriko.vpn.desktop.app.model.DesktopVpnProtocolOption
import dev.shuriko.vpn.desktop.app.model.DesktopVpnUseCase
import dev.shuriko.vpn.desktop.core.platform.DesktopPreferencesStore
import dev.shuriko.vpn.desktop.core.platform.JvmPreferencesStore
import dev.shuriko.vpn.token.SpareTokenPool
import java.security.MessageDigest
import java.security.SecureRandom
import java.time.Instant
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.Locale

data class CachedBlindToken(
    val prepared: String,
    val signature: String,
    val info: String,
    val wgPrivateKey: String,
    val expiresAtMs: Long?,
)

/**
 * Typed persistence wrapper over [DesktopPreferencesStore].
 * Preserves all existing storage keys (including legacy `lanBypass`, `dnsValue`, and `darkTheme`
 * fallback keys) so existing user sessions and settings migrate seamlessly.
 */
class DesktopSettingsStore(
    private val prefs: DesktopPreferencesStore = JvmPreferencesStore(),
    private val secretStore: DesktopSecretStore =
        if (prefs is JvmPreferencesStore) OsDesktopKeychainStore() else InMemoryDesktopSecretStore(),
    private val legacyCipher: DesktopSecretCipher? = null,
) {
    private val lazyLegacyCipher: DesktopSecretCipher? by lazy {
        legacyCipher ?: DesktopSecretCipher.defaultKeyFile().takeIf { it.isFile }?.let { DesktopSecretCipher(it) }
    }

    private fun readSecret(key: String): String? {
        secretStore.get(key)?.let { return it }
        // Transparent one-way migration from legacy Preferences (plaintext or enc:v1: AES-GCM)
        // into the OS keychain, deleting the legacy Preferences entry once persisted.
        val legacyRaw = prefs.getString(key, null) ?: return null
        val plaintext = if (legacyRaw.startsWith("enc:v1:")) {
            lazyLegacyCipher?.decrypt(legacyRaw)
        } else {
            legacyRaw
        } ?: return null
        if (secretStore.put(key, plaintext)) {
            prefs.remove(key)
        }
        return plaintext
    }

    private fun writeSecret(key: String, value: String?) {
        // Always ensure no copy remains in Java Preferences XML/Registry
        prefs.remove(key)
        if (value == null) {
            secretStore.delete(key)
        } else {
            secretStore.put(key, value)
        }
    }
    val deviceId: String
        get() {
            val existing = prefs.getString(KEY_DEVICE_ID, null)
            if (!existing.isNullOrBlank() && existing.length == 64) return existing
            val randomBytes = ByteArray(32).also { SecureRandom().nextBytes(it) }
            val digest = MessageDigest.getInstance("SHA-256").digest(randomBytes)
            val hex = digest.joinToString("") { "%02x".format(it) }
            prefs.putString(KEY_DEVICE_ID, hex)
            return hex
        }

    var onboardingCompleted: Boolean
        get() = prefs.getBoolean(KEY_ONBOARDING_COMPLETED, false)
        set(value) = prefs.putBoolean(KEY_ONBOARDING_COMPLETED, value)

    var homeLayoutChosen: Boolean
        get() = prefs.getBoolean(KEY_HOME_LAYOUT_CHOSEN, false)
        set(value) = prefs.putBoolean(KEY_HOME_LAYOUT_CHOSEN, value)

    var homeViewMode: DesktopHomeViewMode
        get() = DesktopHomeViewMode.fromKey(prefs.getString(KEY_HOME_VIEW_MODE, DesktopHomeViewMode.MAP.storageKey))
        set(value) = prefs.putString(KEY_HOME_VIEW_MODE, value.storageKey)

    var appLanguage: DesktopAppLanguage
        get() = DesktopAppLanguage.fromTag(prefs.getString(KEY_APP_LANGUAGE, ""))
        set(value) = prefs.putString(KEY_APP_LANGUAGE, value.languageTag)

    var vpnDisclosureAccepted: Boolean
        get() = prefs.getBoolean(KEY_VPN_DISCLOSURE_ACCEPTED, false)
        set(value) = prefs.putBoolean(KEY_VPN_DISCLOSURE_ACCEPTED, value)

    var autoSelectServer: Boolean
        get() = prefs.getBoolean(KEY_AUTO_SELECT_SERVER, true)
        set(value) = prefs.putBoolean(KEY_AUTO_SELECT_SERVER, value)

    var diagnosticsEnabled: Boolean
        get() = prefs.getBoolean(KEY_DIAGNOSTICS_ENABLED, false)
        set(value) = prefs.putBoolean(KEY_DIAGNOSTICS_ENABLED, value)

    var selectedUseCases: Set<DesktopVpnUseCase>
        get() {
            val raw = prefs.getString(KEY_SELECTED_USE_CASES, "").orEmpty()
            if (raw.isBlank()) return emptySet()
            val ids = raw.split(",").toSet()
            return DesktopVpnUseCase.entries.filter { it.id in ids }.toSet()
        }
        set(value) = prefs.putString(KEY_SELECTED_USE_CASES, value.joinToString(",") { it.id })

    var sessionToken: String?
        get() = readSecret(KEY_SESSION)
        set(value) = writeSecret(KEY_SESSION, value)

    var email: String
        get() = prefs.getString(KEY_EMAIL, "").orEmpty()
        set(value) = prefs.putString(KEY_EMAIL, value)

    var isGuest: Boolean
        get() = prefs.getBoolean(KEY_IS_GUEST, false)
        set(value) = prefs.putBoolean(KEY_IS_GUEST, value)

    var hasPassword: Boolean
        get() = prefs.getBoolean(KEY_HAS_PASSWORD, !isGuest)
        set(value) = prefs.putBoolean(KEY_HAS_PASSWORD, value)

    var googleLinked: Boolean
        get() = prefs.getBoolean(KEY_GOOGLE_LINKED, false)
        set(value) = prefs.putBoolean(KEY_GOOGLE_LINKED, value)

    var plan: String
        get() = prefs.getString(KEY_PLAN, "free").orEmpty().ifBlank { "free" }
        set(value) = prefs.putString(KEY_PLAN, value)

    var killSwitch: Boolean
        get() = prefs.getBoolean(KEY_KILL_SWITCH, true)
        set(value) = prefs.putBoolean(KEY_KILL_SWITCH, value)

    var localNetworkOption: DesktopLocalNetworkOption
        get() {
            val stored = prefs.getString(KEY_LOCAL_NETWORK, null)
            return if (stored != null) {
                DesktopLocalNetworkOption.fromKey(stored)
            } else if (prefs.getBoolean(KEY_LEGACY_LAN_BYPASS, true)) {
                DesktopLocalNetworkOption.REACHABLE
            } else {
                DesktopLocalNetworkOption.BLOCK
            }
        }
        set(value) {
            prefs.putString(KEY_LOCAL_NETWORK, value.storageKey)
            prefs.putBoolean(KEY_LEGACY_LAN_BYPASS, value.lanBypassEnabled)
        }

    var lanBypass: Boolean
        get() = localNetworkOption.lanBypassEnabled
        set(value) {
            localNetworkOption = if (value) {
                DesktopLocalNetworkOption.REACHABLE
            } else {
                DesktopLocalNetworkOption.BLOCK
            }
        }

    var dnsServerOption: DesktopDnsServerOption
        get() {
            val stored = prefs.getString(KEY_DNS_SERVER, null)
            return if (stored != null) {
                DesktopDnsServerOption.fromKey(stored)
            } else {
                DesktopDnsServerOption.fromDnsValue(prefs.getString(KEY_LEGACY_DNS_VALUE, null))
            }
        }
        set(value) {
            prefs.putString(KEY_DNS_SERVER, value.storageKey)
            prefs.putString(KEY_LEGACY_DNS_VALUE, value.dnsValue)
        }

    var dnsValue: String
        get() = dnsServerOption.dnsValue
        set(value) {
            dnsServerOption = DesktopDnsServerOption.fromDnsValue(value)
        }

    var vpnProtocol: DesktopVpnProtocolOption
        get() = DesktopVpnProtocolOption.fromKey(
            prefs.getString(KEY_VPN_PROTOCOL, DesktopVpnProtocolOption.AUTOMATIC.storageKey),
        )
        set(value) {
            if (value.enabled) {
                prefs.putString(KEY_VPN_PROTOCOL, value.storageKey)
            }
        }

    var themeMode: DesktopThemeMode
        get() {
            val stored = prefs.getString(KEY_THEME_MODE, null)
            return if (stored != null) {
                DesktopThemeMode.fromKey(stored)
            } else if (prefs.getBoolean(KEY_LEGACY_DARK_THEME, true)) {
                DesktopThemeMode.DARK
            } else {
                DesktopThemeMode.LIGHT
            }
        }
        set(value) {
            prefs.putString(KEY_THEME_MODE, value.storageKey)
            if (value != DesktopThemeMode.SYSTEM) {
                prefs.putBoolean(KEY_LEGACY_DARK_THEME, value == DesktopThemeMode.DARK)
            }
        }

    var selectedServerId: String?
        get() = prefs.getString(KEY_SELECTED_SERVER_ID, null)
        set(value) {
            if (value == null) prefs.remove(KEY_SELECTED_SERVER_ID) else prefs.putString(KEY_SELECTED_SERVER_ID, value)
        }

    val tokenExpiresAtMs: Long?
        get() = prefs.getLong(KEY_TOKEN_EXPIRES_AT, 0L).takeIf { it > 0L }

    val wgPrivateKey: String?
        get() = readSecret(KEY_WG_PRIVATE)

    fun readCachedBlindToken(): CachedBlindToken? {
        val prepared = readSecret(KEY_PREPARED) ?: return null
        val signature = readSecret(KEY_SIGNATURE) ?: return null
        val info = prefs.getString(KEY_INFO, null) ?: return null
        val wgPrivate = readSecret(KEY_WG_PRIVATE) ?: return null
        return CachedBlindToken(
            prepared = prepared,
            signature = signature,
            info = info,
            wgPrivateKey = wgPrivate,
            expiresAtMs = tokenExpiresAtMs,
        )
    }

    fun saveCachedBlindToken(
        prepared: String,
        signature: String,
        info: String,
        wgPrivateKey: String,
        expiresAtMs: Long?,
    ) {
        if (expiresAtMs != null && expiresAtMs > 0L) {
            prefs.putLong(KEY_TOKEN_EXPIRES_AT, expiresAtMs)
        }
        writeSecret(KEY_PREPARED, prepared)
        writeSecret(KEY_SIGNATURE, signature)
        prefs.putString(KEY_INFO, info)
        writeSecret(KEY_WG_PRIVATE, wgPrivateKey)
    }

    fun clearCachedToken() {
        writeSecret(KEY_PREPARED, null)
        writeSecret(KEY_SIGNATURE, null)
        prefs.remove(KEY_INFO)
        writeSecret(KEY_WG_PRIVATE, null)
        prefs.remove(KEY_TOKEN_EXPIRES_AT)
    }

    fun loadSpareTokenPool(): SpareTokenPool =
        SpareTokenPool.deserialize(readSecret(KEY_SPARE_TOKEN_POOL))

    fun saveSpareTokenPool(pool: SpareTokenPool) {
        writeSecret(KEY_SPARE_TOKEN_POOL, pool.serialize())
    }

    var cachedHostIpsJson: String?
        get() = prefs.getString(KEY_CACHED_HOST_IPS, null)
        set(value) {
            if (value == null) prefs.remove(KEY_CACHED_HOST_IPS) else prefs.putString(KEY_CACHED_HOST_IPS, value)
        }

    fun currentAccountKey(): String? =
        if (isGuest) GUEST_ACCOUNT_KEY else normalizeAccountKey(email)

    fun addOfflinePendingQuotaBytes(
        accountKey: String?,
        deltaBytes: Long,
        month: String = currentUtcMonthKey(),
    ) {
        val normalized = normalizeAccountKey(accountKey) ?: return
        if (deltaBytes <= 0L) return
        synchronized(pendingQuotaLock) {
            val map = loadPendingQuotaMap(month)
            val compositeKey = "$normalized|$month"
            map[compositeKey] = ((map[compositeKey] ?: 0L) + deltaBytes).coerceAtLeast(0L)
            savePendingQuotaMap(map)
        }
    }

    fun peekOfflinePendingQuotaBytes(
        accountKey: String?,
        month: String = currentUtcMonthKey(),
    ): Long {
        val normalized = normalizeAccountKey(accountKey) ?: return 0L
        return synchronized(pendingQuotaLock) {
            val map = loadPendingQuotaMap(month)
            map["$normalized|$month"]?.coerceAtLeast(0L) ?: 0L
        }
    }

    fun subtractOfflinePendingQuotaBytes(
        accountKey: String?,
        acknowledgedBytes: Long,
        month: String = currentUtcMonthKey(),
    ) {
        val normalized = normalizeAccountKey(accountKey) ?: return
        if (acknowledgedBytes <= 0L) return
        synchronized(pendingQuotaLock) {
            val map = loadPendingQuotaMap(month)
            val compositeKey = "$normalized|$month"
            val remaining = ((map[compositeKey] ?: 0L) - acknowledgedBytes).coerceAtLeast(0L)
            if (remaining <= 0L) {
                map.remove(compositeKey)
            } else {
                map[compositeKey] = remaining
            }
            savePendingQuotaMap(map)
        }
    }

    fun clearOfflinePendingQuotaBytes(
        accountKey: String?,
        month: String = currentUtcMonthKey(),
    ) {
        val normalized = normalizeAccountKey(accountKey) ?: return
        synchronized(pendingQuotaLock) {
            val map = loadPendingQuotaMap(month)
            if (map.remove("$normalized|$month") != null) {
                savePendingQuotaMap(map)
            }
        }
    }

    private fun loadPendingQuotaMap(activeMonth: String): MutableMap<String, Long> {
        val raw = prefs.getString(KEY_PENDING_QUOTA_QUEUE, null).orEmpty()
        if (raw.isBlank()) return mutableMapOf()
        val result = mutableMapOf<String, Long>()
        var pruned = false
        raw.split(';').forEach { entry ->
            if (entry.isBlank()) return@forEach
            val idx = entry.lastIndexOf('=')
            if (idx <= 0 || idx >= entry.lastIndex) {
                pruned = true
                return@forEach
            }
            val key = entry.substring(0, idx)
            val value = entry.substring(idx + 1).toLongOrNull() ?: 0L
            val suffix = key.substringAfterLast('|', "")
            if (value > 0L && suffix == activeMonth) {
                result[key] = value
            } else {
                pruned = true
            }
        }
        if (pruned) {
            savePendingQuotaMap(result)
        }
        return result
    }

    private fun savePendingQuotaMap(map: Map<String, Long>) {
        if (map.isEmpty()) {
            prefs.remove(KEY_PENDING_QUOTA_QUEUE)
            return
        }
        val serialized = map.entries
            .filter { it.value > 0L }
            .joinToString(";") { "${it.key}=${it.value}" }
        if (serialized.isBlank()) {
            prefs.remove(KEY_PENDING_QUOTA_QUEUE)
        } else {
            prefs.putString(KEY_PENDING_QUOTA_QUEUE, serialized)
        }
    }

    fun resetSettingsToDefaults() {
        themeMode = DesktopThemeMode.SYSTEM
        homeViewMode = DesktopHomeViewMode.MAP
        appLanguage = DesktopAppLanguage.SYSTEM
        vpnProtocol = DesktopVpnProtocolOption.AUTOMATIC
        localNetworkOption = DesktopLocalNetworkOption.REACHABLE
        dnsServerOption = DesktopDnsServerOption.NODE_UNBOUND
        killSwitch = true
        autoSelectServer = true
        diagnosticsEnabled = false
    }

    companion object {
        const val GUEST_ACCOUNT_KEY = "guest"
        private val pendingQuotaLock = Any()
        private val UTC_MONTH_FORMATTER: DateTimeFormatter =
            DateTimeFormatter.ofPattern("yyyy-MM", Locale.US).withZone(ZoneOffset.UTC)

        fun normalizeAccountKey(raw: String?): String? =
            raw?.trim()?.lowercase(Locale.US)?.replace(";", "")?.replace("=", "")
                ?.takeIf { it.isNotEmpty() }

        fun currentUtcMonthKey(nowMs: Long = System.currentTimeMillis()): String =
            UTC_MONTH_FORMATTER.format(Instant.ofEpochMilli(nowMs))

        private const val KEY_DEVICE_ID = "deviceId"
        private const val KEY_PENDING_QUOTA_QUEUE = "pendingQuotaQueue"
        const val KEY_ONBOARDING_COMPLETED = "onboardingCompleted"
        const val KEY_HOME_LAYOUT_CHOSEN = "homeLayoutChosen"
        const val KEY_HOME_VIEW_MODE = "homeViewMode"
        const val KEY_APP_LANGUAGE = "appLanguage"
        const val KEY_VPN_DISCLOSURE_ACCEPTED = "vpnDisclosureAccepted"
        const val KEY_AUTO_SELECT_SERVER = "autoSelectServer"
        const val KEY_DIAGNOSTICS_ENABLED = "diagnosticsEnabled"
        const val KEY_SELECTED_USE_CASES = "selectedUseCases"
        const val KEY_SESSION = "session"
        const val KEY_EMAIL = "email"
        const val KEY_IS_GUEST = "isGuest"
        const val KEY_HAS_PASSWORD = "hasPassword"
        const val KEY_GOOGLE_LINKED = "googleLinked"
        const val KEY_PLAN = "plan"
        const val KEY_KILL_SWITCH = "killSwitch"
        const val KEY_LOCAL_NETWORK = "localNetwork"
        const val KEY_LEGACY_LAN_BYPASS = "lanBypass"
        const val KEY_DNS_SERVER = "dnsServer"
        const val KEY_LEGACY_DNS_VALUE = "dnsValue"
        const val KEY_VPN_PROTOCOL = "vpnProtocol"
        const val KEY_THEME_MODE = "themeMode"
        const val KEY_LEGACY_DARK_THEME = "darkTheme"
        const val KEY_SELECTED_SERVER_ID = "selectedServerId"
        const val KEY_PREPARED = "prepared"
        const val KEY_SIGNATURE = "signature"
        const val KEY_INFO = "info"
        const val KEY_WG_PRIVATE = "wgPrivate"
        const val KEY_TOKEN_EXPIRES_AT = "tokenExpiresAt"
        const val KEY_SPARE_TOKEN_POOL = "spareTokenPool"
        const val KEY_CACHED_HOST_IPS = "cachedHostIps"
    }
}
