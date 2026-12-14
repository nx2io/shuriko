package dev.shuriko.vpn.core.storage

import android.content.Context
import android.content.SharedPreferences
import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.token.SpareTokenPool
import dev.shuriko.vpn.feature.home.model.HomeViewMode
import dev.shuriko.vpn.feature.settings.model.DnsServerOption
import dev.shuriko.vpn.feature.settings.model.LocalNetworkOption
import dev.shuriko.vpn.feature.settings.model.SplitTunnelingMode
import dev.shuriko.vpn.feature.settings.model.VpnProtocolOption
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ThemeMode
import dev.shuriko.vpn.core.json.optLong
import dev.shuriko.vpn.core.json.parseJsonObject
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.put
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

/**
 * Typed wrapper around the app's primary `SharedPreferences("vpn")` store.
 * Preserves all existing storage keys and default values verbatim.
 */
class VpnPreferencesStore(context: Context) {
    private val prefs: SharedPreferences =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun readSecret(key: String): String? {
        val raw = prefs.getString(key, null) ?: return null
        val decrypted = KeystoreSecretCipher.decrypt(raw)
        if (decrypted != null && !KeystoreSecretCipher.isEncrypted(raw)) {
            val migrated = KeystoreSecretCipher.encrypt(decrypted)
            if (migrated != raw) {
                prefs.edit().putString(key, migrated).apply()
            }
        }
        return decrypted
    }

    private fun SharedPreferences.Editor.putSecret(key: String, value: String?): SharedPreferences.Editor =
        if (value == null) remove(key) else putString(key, KeystoreSecretCipher.encrypt(value))

    var sessionToken: String?
        get() = readSecret(KEY_SESSION)
        set(value) {
            prefs.edit().putSecret(KEY_SESSION, value).apply()
        }

    var isGuest: Boolean
        get() = prefs.getBoolean(KEY_IS_GUEST, false)
        set(value) {
            prefs.edit().putBoolean(KEY_IS_GUEST, value).apply()
        }

    var hasPassword: Boolean
        get() = prefs.getBoolean(KEY_HAS_PASSWORD, !isGuest)
        set(value) {
            prefs.edit().putBoolean(KEY_HAS_PASSWORD, value).apply()
        }

    var googleLinked: Boolean
        get() = prefs.getBoolean(KEY_GOOGLE_LINKED, false)
        set(value) {
            prefs.edit().putBoolean(KEY_GOOGLE_LINKED, value).apply()
        }

    var sessionAccountKey: String?
        get() = prefs.getString(KEY_SESSION_ACCOUNT_KEY, null)?.takeIf { it.isNotBlank() }
        set(value) {
            val normalized = normalizeAccountKey(value)
            if (normalized == null) {
                prefs.edit().remove(KEY_SESSION_ACCOUNT_KEY).apply()
            } else {
                prefs.edit().putString(KEY_SESSION_ACCOUNT_KEY, normalized).apply()
            }
        }

    fun saveSession(
        token: String?,
        isGuest: Boolean = false,
        hasPassword: Boolean = !isGuest,
        googleLinked: Boolean = false,
        accountKey: String? = if (isGuest) GUEST_ACCOUNT_KEY else null,
    ) {
        if (token == null) {
            prefs.edit()
                .remove(KEY_SESSION)
                .remove(KEY_SESSION_ACCOUNT_KEY)
                .putBoolean(KEY_IS_GUEST, false)
                .putBoolean(KEY_HAS_PASSWORD, true)
                .putBoolean(KEY_GOOGLE_LINKED, false)
                .apply()
        } else {
            val resolvedKey = normalizeAccountKey(accountKey)
                ?: if (isGuest) GUEST_ACCOUNT_KEY else null
            prefs.edit().apply {
                putSecret(KEY_SESSION, token)
                putBoolean(KEY_IS_GUEST, isGuest)
                putBoolean(KEY_HAS_PASSWORD, hasPassword)
                putBoolean(KEY_GOOGLE_LINKED, googleLinked)
                if (resolvedKey != null) {
                    putString(KEY_SESSION_ACCOUNT_KEY, resolvedKey)
                } else {
                    remove(KEY_SESSION_ACCOUNT_KEY)
                }
            }.apply()
        }
    }

    fun addOfflinePendingQuotaBytes(
        accountKey: String?,
        deltaBytes: Long,
        month: String = currentUtcMonthKey(),
    ) {
        val normalizedKey = normalizeAccountKey(accountKey) ?: return
        if (deltaBytes <= 0L) return
        synchronized(pendingQuotaLock) {
            val map = loadPendingQuotaMap(month)
            val compositeKey = "$normalizedKey|$month"
            val updated = ((map[compositeKey] ?: 0L) + deltaBytes).coerceAtLeast(0L)
            map[compositeKey] = updated
            savePendingQuotaMap(map)
        }
    }

    fun peekOfflinePendingQuotaBytes(
        accountKey: String?,
        month: String = currentUtcMonthKey(),
    ): Long {
        val normalizedKey = normalizeAccountKey(accountKey) ?: return 0L
        return synchronized(pendingQuotaLock) {
            val map = loadPendingQuotaMap(month)
            map["$normalizedKey|$month"]?.coerceAtLeast(0L) ?: 0L
        }
    }

    fun subtractOfflinePendingQuotaBytes(
        accountKey: String?,
        acknowledgedBytes: Long,
        month: String = currentUtcMonthKey(),
    ) {
        val normalizedKey = normalizeAccountKey(accountKey) ?: return
        if (acknowledgedBytes <= 0L) return
        synchronized(pendingQuotaLock) {
            val map = loadPendingQuotaMap(month)
            val compositeKey = "$normalizedKey|$month"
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
        val normalizedKey = normalizeAccountKey(accountKey) ?: return
        synchronized(pendingQuotaLock) {
            val map = loadPendingQuotaMap(month)
            if (map.remove("$normalizedKey|$month") != null) {
                savePendingQuotaMap(map)
            }
        }
    }

    private fun loadPendingQuotaMap(activeMonth: String): MutableMap<String, Long> {
        val raw = prefs.getString(KEY_PENDING_QUOTA_QUEUE, null) ?: return mutableMapOf()
        val result = mutableMapOf<String, Long>()
        var pruned = false
        runCatching {
            val json = parseJsonObject(raw)
            for (key in json.keys) {
                val value = json.optLong(key, 0L)
                val suffix = key.substringAfterLast('|', "")
                if (value > 0L && suffix == activeMonth) {
                    result[key] = value
                } else {
                    pruned = true
                }
            }
        }
        if (pruned) {
            savePendingQuotaMap(result)
        }
        return result
    }

    private fun savePendingQuotaMap(map: Map<String, Long>) {
        if (map.isEmpty()) {
            prefs.edit().remove(KEY_PENDING_QUOTA_QUEUE).apply()
            return
        }
        val json = buildJsonObject {
            map.forEach { (k, v) ->
                if (v > 0L) put(k, v)
            }
        }
        prefs.edit().putString(KEY_PENDING_QUOTA_QUEUE, json.toString()).apply()
    }

    fun loadHeldToken(): HeldToken = HeldToken(
        prepared = readSecret(KEY_PREPARED),
        signature = readSecret(KEY_SIGNATURE),
        info = prefs.getString(KEY_INFO, null),
        wgPrivate = readSecret(KEY_WG_PRIVATE),
        expiresAtMs = prefs.getLong(KEY_TOKEN_EXPIRES_AT, 0L).takeIf { it > 0L },
    )

    fun saveHeldToken(token: HeldToken) {
        prefs.edit()
            .putSecret(KEY_PREPARED, token.prepared)
            .putSecret(KEY_SIGNATURE, token.signature)
            .putString(KEY_INFO, token.info)
            .putSecret(KEY_WG_PRIVATE, token.wgPrivate)
            .putLong(KEY_TOKEN_EXPIRES_AT, token.expiresAtMs ?: 0L)
            .apply()
    }

    fun loadSpareTokenPool(): SpareTokenPool =
        SpareTokenPool.deserialize(readSecret(KEY_SPARE_TOKEN_POOL))

    fun saveSpareTokenPool(pool: SpareTokenPool) {
        val raw = pool.serialize()
        prefs.edit().putSecret(KEY_SPARE_TOKEN_POOL, raw).apply()
    }

    var cachedHostIpsJson: String?
        get() = prefs.getString(KEY_CACHED_HOST_IPS, null)
        set(value) {
            if (value == null) {
                prefs.edit().remove(KEY_CACHED_HOST_IPS).apply()
            } else {
                prefs.edit().putString(KEY_CACHED_HOST_IPS, value).apply()
            }
        }

    var themeMode: ThemeMode
        get() = ThemeMode.fromKey(prefs.getString(KEY_THEME_MODE, ThemeMode.SYSTEM.storageKey))
        set(value) {
            prefs.edit().putString(KEY_THEME_MODE, value.storageKey).apply()
        }

    var homeViewMode: HomeViewMode
        get() = HomeViewMode.fromKey(prefs.getString(KEY_HOME_VIEW_MODE, HomeViewMode.MAP.storageKey))
        set(value) {
            prefs.edit()
                .putString(KEY_HOME_VIEW_MODE, value.storageKey)
                .putBoolean(KEY_HOME_LAYOUT_CHOSEN, true)
                .apply()
        }

    val homeLayoutChosen: Boolean
        get() = prefs.getBoolean(KEY_HOME_LAYOUT_CHOSEN, false)

    fun markHomeLayoutDefaulted() {
        prefs.edit()
            .putString(KEY_HOME_VIEW_MODE, HomeViewMode.MAP.storageKey)
            .putBoolean(KEY_HOME_LAYOUT_CHOSEN, true)
            .apply()
    }

    var onboardingCompleted: Boolean
        get() = prefs.getBoolean(KEY_ONBOARDING_COMPLETED, false)
        set(value) {
            prefs.edit().putBoolean(KEY_ONBOARDING_COMPLETED, value).apply()
        }

    var onboardingUseCases: Set<String>
        get() = prefs.getStringSet(KEY_ONBOARDING_USE_CASES, emptySet())?.toSet().orEmpty()
        set(value) {
            prefs.edit().putStringSet(KEY_ONBOARDING_USE_CASES, value).apply()
        }

    var appLanguage: AppLanguage
        get() = AppLanguage.fromKey(prefs.getString(KEY_APP_LANGUAGE, AppLanguage.SYSTEM.storageKey))
        set(value) {
            prefs.edit().putString(KEY_APP_LANGUAGE, value.storageKey).apply()
        }

    var vpnProtocol: VpnProtocolOption
        get() = VpnProtocolOption.fromKey(prefs.getString(KEY_VPN_PROTOCOL, VpnProtocolOption.AUTOMATIC.storageKey))
        set(value) {
            prefs.edit().putString(KEY_VPN_PROTOCOL, value.storageKey).apply()
        }

    var localNetwork: LocalNetworkOption
        get() = LocalNetworkOption.fromKey(prefs.getString(KEY_LOCAL_NETWORK, LocalNetworkOption.REACHABLE.storageKey))
        set(value) {
            prefs.edit().putString(KEY_LOCAL_NETWORK, value.storageKey).apply()
        }

    var dnsServer: DnsServerOption
        get() = DnsServerOption.fromKey(prefs.getString(KEY_DNS_SERVER, DnsServerOption.NODE_UNBOUND.storageKey))
        set(value) {
            prefs.edit().putString(KEY_DNS_SERVER, value.storageKey).apply()
        }

    var splitTunnelingMode: SplitTunnelingMode
        get() = SplitTunnelingMode.fromKey(prefs.getString(KEY_SPLIT_TUNNEL_MODE, SplitTunnelingMode.DISABLED.storageKey))
        set(value) {
            prefs.edit().putString(KEY_SPLIT_TUNNEL_MODE, value.storageKey).apply()
        }

    var includedApps: Set<String>
        get() = prefs.getStringSet(KEY_INCLUDED_APPS, emptySet())?.toSet().orEmpty()
        set(value) {
            prefs.edit().putStringSet(KEY_INCLUDED_APPS, value).apply()
        }

    var excludedApps: Set<String>
        get() = prefs.getStringSet(KEY_EXCLUDED_APPS, emptySet())?.toSet().orEmpty()
        set(value) {
            prefs.edit().putStringSet(KEY_EXCLUDED_APPS, value).apply()
        }

    var showSystemApps: Boolean
        get() = prefs.getBoolean(KEY_SHOW_SYSTEM_APPS, false)
        set(value) {
            prefs.edit().putBoolean(KEY_SHOW_SYSTEM_APPS, value).apply()
        }

    var autoSelectServer: Boolean
        get() = prefs.getBoolean(KEY_AUTO_SELECT_SERVER, true)
        set(value) {
            prefs.edit().putBoolean(KEY_AUTO_SELECT_SERVER, value).apply()
        }

    var selectedServerId: String?
        get() = prefs.getString(KEY_SELECTED_SERVER_ID, null)
        set(value) {
            if (value == null) {
                prefs.edit().remove(KEY_SELECTED_SERVER_ID).apply()
            } else {
                prefs.edit().putString(KEY_SELECTED_SERVER_ID, value).apply()
            }
        }

    fun saveAutoSelectServer() {
        prefs.edit()
            .putBoolean(KEY_AUTO_SELECT_SERVER, true)
            .remove(KEY_SELECTED_SERVER_ID)
            .apply()
    }

    fun saveManualServerSelection(serverId: String) {
        prefs.edit()
            .putBoolean(KEY_AUTO_SELECT_SERVER, false)
            .putString(KEY_SELECTED_SERVER_ID, serverId)
            .apply()
    }

    var killSwitch: Boolean
        get() = prefs.getBoolean(KEY_KILL_SWITCH, true)
        set(value) {
            prefs.edit().putBoolean(KEY_KILL_SWITCH, value).apply()
        }

    var hapticFeedback: Boolean
        get() = prefs.getBoolean(KEY_HAPTIC_FEEDBACK, true)
        set(value) {
            prefs.edit().putBoolean(KEY_HAPTIC_FEEDBACK, value).apply()
        }

    var vpnDisclosureAccepted: Boolean
        get() = prefs.getBoolean(KEY_VPN_DISCLOSURE_ACCEPTED, false)
        set(value) {
            prefs.edit().putBoolean(KEY_VPN_DISCLOSURE_ACCEPTED, value).apply()
        }

    var diagnosticsEnabled: Boolean
        get() = prefs.getBoolean(KEY_DIAGNOSTICS_ENABLED, DEFAULT_DIAGNOSTICS_ENABLED)
        set(value) {
            prefs.edit().putBoolean(KEY_DIAGNOSTICS_ENABLED, value).apply()
        }

    fun resetSettingsToDefault() {
        prefs.edit()
            .putString(KEY_THEME_MODE, ThemeMode.SYSTEM.storageKey)
            .putString(KEY_HOME_VIEW_MODE, HomeViewMode.MAP.storageKey)
            .putString(KEY_APP_LANGUAGE, AppLanguage.SYSTEM.storageKey)
            .putString(KEY_VPN_PROTOCOL, VpnProtocolOption.AUTOMATIC.storageKey)
            .putString(KEY_LOCAL_NETWORK, LocalNetworkOption.REACHABLE.storageKey)
            .putString(KEY_DNS_SERVER, DnsServerOption.NODE_UNBOUND.storageKey)
            .putString(KEY_SPLIT_TUNNEL_MODE, SplitTunnelingMode.DISABLED.storageKey)
            .putStringSet(KEY_INCLUDED_APPS, emptySet())
            .putStringSet(KEY_EXCLUDED_APPS, emptySet())
            .putBoolean(KEY_SHOW_SYSTEM_APPS, false)
            .putBoolean(KEY_AUTO_SELECT_SERVER, true)
            .putBoolean(KEY_KILL_SWITCH, true)
            .putBoolean(KEY_HAPTIC_FEEDBACK, true)
            .putBoolean(KEY_DIAGNOSTICS_ENABLED, DEFAULT_DIAGNOSTICS_ENABLED)
            .remove(KEY_SELECTED_SERVER_ID)
            .apply()
    }

    companion object {
        const val PREFS_NAME = "vpn"
        const val DEFAULT_DIAGNOSTICS_ENABLED = false
        const val GUEST_ACCOUNT_KEY = "guest"
        private val pendingQuotaLock = Any()
        private const val KEY_SESSION = "session"
        private const val KEY_SESSION_ACCOUNT_KEY = "sessionAccountKey"
        private const val KEY_PENDING_QUOTA_QUEUE = "pendingQuotaQueue"
        private const val KEY_IS_GUEST = "isGuest"
        private const val KEY_HAS_PASSWORD = "hasPassword"
        private const val KEY_GOOGLE_LINKED = "googleLinked"
        private const val KEY_PREPARED = "prepared"
        private const val KEY_SIGNATURE = "signature"
        private const val KEY_INFO = "info"
        private const val KEY_WG_PRIVATE = "wgPrivate"
        private const val KEY_TOKEN_EXPIRES_AT = "tokenExpiresAt"
        private const val KEY_SPARE_TOKEN_POOL = "spareTokenPool"
        private const val KEY_CACHED_HOST_IPS = "cachedHostIps"
        private const val KEY_THEME_MODE = "themeMode"
        private const val KEY_HOME_VIEW_MODE = "homeViewMode"
        private const val KEY_HOME_LAYOUT_CHOSEN = "homeLayoutChosen"
        private const val KEY_APP_LANGUAGE = "appLanguage"
        private const val KEY_VPN_PROTOCOL = "vpnProtocol"
        private const val KEY_LOCAL_NETWORK = "localNetwork"
        private const val KEY_DNS_SERVER = "dnsServer"
        private const val KEY_SPLIT_TUNNEL_MODE = "splitTunnelingMode"
        private const val KEY_INCLUDED_APPS = "includedApps"
        private const val KEY_EXCLUDED_APPS = "excludedApps"
        private const val KEY_SHOW_SYSTEM_APPS = "showSystemApps"
        private const val KEY_AUTO_SELECT_SERVER = "autoSelectServer"
        private const val KEY_SELECTED_SERVER_ID = "selectedServerId"
        private const val KEY_KILL_SWITCH = "killSwitch"
        private const val KEY_HAPTIC_FEEDBACK = "hapticFeedback"
        private const val KEY_VPN_DISCLOSURE_ACCEPTED = "vpnDisclosureAccepted"
        private const val KEY_ONBOARDING_COMPLETED = "onboardingCompleted"
        private const val KEY_ONBOARDING_USE_CASES = "onboardingUseCases"
        private const val KEY_DIAGNOSTICS_ENABLED = "diagnosticsEnabled"

        fun normalizeAccountKey(raw: String?): String? =
            raw?.trim()?.lowercase(Locale.US)?.takeIf { it.isNotEmpty() }

        fun currentUtcMonthKey(nowMs: Long = System.currentTimeMillis()): String {
            val cal = Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
                timeInMillis = nowMs
            }
            val year = cal.get(Calendar.YEAR)
            val month = cal.get(Calendar.MONTH) + 1
            return String.format(Locale.US, "%04d-%02d", year, month)
        }
    }
}
