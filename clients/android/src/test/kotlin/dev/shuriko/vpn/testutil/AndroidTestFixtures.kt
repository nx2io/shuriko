package dev.shuriko.vpn.testutil

import android.app.Activity
import android.app.Application
import android.content.ComponentName
import android.content.ContentResolver
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.SharedPreferences
import android.content.res.AssetManager
import android.content.res.Resources
import android.os.Looper
import com.revenuecat.purchases.CustomerInfo
import com.revenuecat.purchases.EntitlementInfo
import com.revenuecat.purchases.EntitlementInfos
import com.revenuecat.purchases.Offering
import com.revenuecat.purchases.Offerings
import com.revenuecat.purchases.OwnershipType
import com.revenuecat.purchases.Package
import com.revenuecat.purchases.PackageType
import com.revenuecat.purchases.PeriodType
import com.revenuecat.purchases.PresentedOfferingContext
import com.revenuecat.purchases.ProductType
import com.revenuecat.purchases.Store
import com.revenuecat.purchases.VerificationResult
import com.revenuecat.purchases.models.InstallmentsInfo
import com.revenuecat.purchases.models.Period
import com.revenuecat.purchases.models.Price
import com.revenuecat.purchases.models.PricingPhase
import com.revenuecat.purchases.models.PurchaseState
import com.revenuecat.purchases.models.PurchaseType
import com.revenuecat.purchases.models.PurchasingData
import com.revenuecat.purchases.models.StoreProduct
import com.revenuecat.purchases.models.StoreTransaction
import com.revenuecat.purchases.models.SubscriptionOption
import com.revenuecat.purchases.models.SubscriptionOptions
import com.wireguard.config.Config
import com.wireguard.crypto.KeyPair
import dev.shuriko.vpn.core.network.ControlApi
import dev.shuriko.vpn.core.network.HeldToken
import dev.shuriko.vpn.core.storage.VpnPreferencesStore
import dev.shuriko.vpn.core.tunnel.AndroidWireGuardEngine
import dev.shuriko.vpn.core.tunnel.TunnelDriver
import dev.shuriko.vpn.core.tunnel.WireGuardUapiParser
import dev.shuriko.vpn.core.tunnel.wireGuardConfig
import dev.shuriko.vpn.feature.servers.model.ServerNode
import dev.shuriko.vpn.protocol.NodeProtocolCapabilities
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.Closeable
import java.io.File
import java.lang.reflect.Method
import java.math.BigInteger
import java.net.InetAddress
import java.net.ServerSocket
import java.nio.charset.StandardCharsets
import java.security.KeyFactory
import java.security.KeyPairGenerator
import java.security.interfaces.RSAPrivateCrtKey
import java.security.interfaces.RSAPublicKey
import java.security.spec.PKCS8EncodedKeySpec
import java.security.spec.RSAPublicKeySpec
import java.util.Base64
import java.util.Collections
import java.util.Date
import java.util.IdentityHashMap
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.CopyOnWriteArrayList
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger

object AndroidTestFixtures {

    private val unsafePair: Pair<Any?, Method> by lazy {
        val cls = Class.forName("sun.misc.Unsafe")
        val field = cls.getDeclaredField("theUnsafe").apply { isAccessible = true }
        val instance = field.get(null)
        val alloc = cls.getDeclaredMethod("allocateInstance", Class::class.java)
        instance to alloc
    }

    @Suppress("UNCHECKED_CAST")
    fun <T> allocateStubInstance(clazz: Class<T>): T =
        unsafePair.second.invoke(unsafePair.first, clazz) as T

    fun newStubJsonObject(): JSONObject = allocateStubInstance(FakeJsonObject::class.java)

    // Safe-prime RSA-2048 keypair loaded from packages/token/testdata/signing-key.pem so deriveExponent is always invertible mod phi.
    val testRsaKeyPair: java.security.KeyPair by lazy {
        val pemFile = listOf(
            File("../../packages/token/testdata/signing-key.pem"),
            File("../packages/token/testdata/signing-key.pem"),
            File("packages/token/testdata/signing-key.pem"),
        ).firstOrNull { it.isFile }
        if (pemFile != null) {
            val base64Body = pemFile.readText()
                .lineSequence()
                .map { it.trim() }
                .filter { it.isNotEmpty() && !it.startsWith("-----") }
                .joinToString("")
            val pkcs8 = Base64.getDecoder().decode(base64Body)
            val kf = KeyFactory.getInstance("RSA")
            val priv = kf.generatePrivate(PKCS8EncodedKeySpec(pkcs8)) as RSAPrivateCrtKey
            val pub = kf.generatePublic(RSAPublicKeySpec(priv.modulus, priv.publicExponent))
            java.security.KeyPair(pub, priv)
        } else {
            KeyPairGenerator.getInstance("RSA").apply { initialize(2048) }.generateKeyPair()
        }
    }

    fun waitUntil(timeoutMs: Long = 5_000L, predicate: () -> Boolean) {
        val deadline = System.currentTimeMillis() + timeoutMs
        while (System.currentTimeMillis() < deadline) {
            if (predicate()) return
            Thread.sleep(10L)
        }
        if (!predicate()) {
            throw AssertionError("Condition not met within ${timeoutMs}ms")
        }
    }

    fun testRsaPublicKeyPem(): String {
        val encoded = Base64.getEncoder().encodeToString(testRsaKeyPair.public.encoded)
        return "-----BEGIN PUBLIC KEY-----\n$encoded\n-----END PUBLIC KEY-----"
    }

    fun signBlindedMessageWithTestKey(blindedMsg: ByteArray, infoBytes: ByteArray): ByteArray {
        val pub = testRsaKeyPair.public as RSAPublicKey
        val priv = testRsaKeyPair.private as RSAPrivateCrtKey
        val modulus = pub.modulus
        val exponent = dev.shuriko.vpn.token.deriveExponent(modulus, infoBytes)
        val p = priv.primeP
        val q = priv.primeQ
        val phi = p.subtract(BigInteger.ONE).multiply(q.subtract(BigInteger.ONE))
        val d = exponent.modInverse(phi)
        val blindedInt = BigInteger(1, blindedMsg)
        val signedInt = blindedInt.modPow(d, modulus)
        val width = (modulus.bitLength() + 7) / 8
        return dev.shuriko.vpn.token.i2osp(signedInt, width)
    }

    fun createFakeContext(packageName: String = "dev.shuriko.vpn.dev"): FakeContext {
        val ctx = allocateStubInstance(FakeContext::class.java)
        FakeContext.initInstance(ctx, packageName)
        return ctx
    }

    fun createFakeApplication(packageName: String = "dev.shuriko.vpn.dev"): FakeApplication {
        val app = allocateStubInstance(FakeApplication::class.java)
        FakeContext.initInstance(app, packageName)
        return app
    }

    fun createFakeActivity(): Activity = allocateStubInstance(Activity::class.java)

    fun createPreferencesStore(context: Context = createFakeContext()): VpnPreferencesStore =
        VpnPreferencesStore(context)

    fun fakeLocalizedString(): (Int, Array<out Any>) -> String = { resId, args ->
        if (args.isEmpty()) "res:$resId" else "res:$resId:${args.joinToString(",")}"
    }

    fun sampleWgConfig(
        endpoint: String = "198.51.100.1:51820",
        dns: String = "10.8.0.1",
        allowedIps: List<String> = listOf("0.0.0.0/0", "::/0"),
    ): String {
        val keys = KeyPair()
        val peerKeys = KeyPair()
        return wireGuardConfig(
            privateKey = keys.privateKey.toBase64(),
            address = "10.8.0.2/32",
            dns = dns,
            peerPublicKey = peerKeys.publicKey.toBase64(),
            endpoint = endpoint,
            allowedIps = allowedIps,
        )
    }

    fun sampleAndroidServerNode(
        id: String = "us-dal-01",
        label: String = "Dallas",
        region: String = "us-central",
        country: String = "US",
        endpoint: String = "198.51.100.10:51820",
        publicKey: String = "AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=",
        load: Int = 20,
        freeTier: Boolean = true,
        agentUrl: String = "https://us-dal-01.shuriko.invalid:3001",
        pingMs: Int? = 25,
        protocols: NodeProtocolCapabilities = NodeProtocolCapabilities.LEGACY_WIREGUARD_ONLY,
    ): ServerNode = ServerNode(
        id = id,
        label = label,
        region = region,
        country = country,
        endpoint = endpoint,
        publicKey = publicKey,
        load = load,
        freeTier = freeTier,
        agentUrl = agentUrl,
        pingMs = pingMs,
        protocols = protocols,
    )

    fun sampleHeldToken(
        prepared: String = "cHJlcGFyZWQtdG9rZW4=",
        signature: String = "c2lnbmF0dXJl",
        info: String = Base64.getEncoder().encodeToString(
            """{"exp":${(System.currentTimeMillis() / 1000L) + 3600L},"kid":"k1","tier":"free_16m","v":2}"""
                .toByteArray(StandardCharsets.UTF_8),
        ),
        wgPrivate: String? = null,
        expiresAtMs: Long = System.currentTimeMillis() + 3_600_000L,
    ): HeldToken = HeldToken(
        prepared = prepared,
        signature = signature,
        info = info,
        wgPrivate = wgPrivate,
        expiresAtMs = expiresAtMs,
    )

    fun makeTestCustomerInfo(
        hasActivePro: Boolean,
        appUserId: String = "billing-token-123",
        productId: String = "shuriko_pro_yearly",
        expirationDate: Date? = Date(System.currentTimeMillis() + 86_400_000L),
        willRenew: Boolean = true,
    ): CustomerInfo {
        val entitlementsMap = if (hasActivePro) {
            mapOf(
                "shuriko_pro" to EntitlementInfo(
                    identifier = "shuriko_pro",
                    isActive = true,
                    willRenew = willRenew,
                    periodType = PeriodType.NORMAL,
                    latestPurchaseDate = Date(),
                    originalPurchaseDate = Date(),
                    expirationDate = expirationDate,
                    store = Store.PLAY_STORE,
                    productIdentifier = productId,
                    productPlanIdentifier = null,
                    isSandbox = true,
                    unsubscribeDetectedAt = null,
                    billingIssueDetectedAt = null,
                    ownershipType = OwnershipType.PURCHASED,
                    jsonObject = newStubJsonObject(),
                    verification = VerificationResult.NOT_REQUESTED,
                ),
            )
        } else {
            emptyMap()
        }
        return CustomerInfo(
            entitlements = EntitlementInfos(entitlementsMap, VerificationResult.NOT_REQUESTED),
            allExpirationDatesByProduct = emptyMap(),
            allPurchaseDatesByProduct = emptyMap(),
            requestDate = Date(),
            schemaVersion = 3,
            firstSeen = Date(),
            originalAppUserId = appUserId,
            managementURL = null,
            originalPurchaseDate = null,
            jsonObject = newStubJsonObject(),
        )
    }

    fun makeTestStoreTransaction(
        productIds: List<String> = listOf("shuriko_pro_yearly"),
    ): StoreTransaction = StoreTransaction(
        orderId = "GPA.1234",
        productIds = productIds,
        type = ProductType.SUBS,
        purchaseTime = System.currentTimeMillis(),
        purchaseToken = "tok-play-1",
        purchaseState = PurchaseState.PURCHASED,
        isAutoRenewing = true,
        signature = null,
        originalJson = newStubJsonObject(),
        presentedOfferingContext = null,
        storeUserID = null,
        purchaseType = PurchaseType.GOOGLE_PURCHASE,
        marketplace = null,
        subscriptionOptionId = null,
        replacementMode = null,
    )

    fun makeTestPackage(
        identifier: String = "\$rc_annual",
        packageType: PackageType = PackageType.ANNUAL,
        productId: String = "shuriko_pro_yearly",
        priceFormatted: String = "$49.99",
        priceMicros: Long = 49_990_000L,
        currencyCode: String = "USD",
        period: Period? = Period(1, Period.Unit.YEAR, "P1Y"),
        options: List<SubscriptionOption> = emptyList(),
        defaultOption: SubscriptionOption? = options.firstOrNull(),
        offeringId: String = "default",
    ): Package {
        val product = FakeStoreProduct(
            id = productId,
            price = Price(priceFormatted, priceMicros, currencyCode),
            period = period,
            subscriptionOptions = if (options.isNotEmpty()) SubscriptionOptions(options) else null,
            defaultOption = defaultOption,
            presentedOfferingContext = PresentedOfferingContext(offeringId),
        )
        return Package(
            identifier = identifier,
            packageType = packageType,
            product = product,
            presentedOfferingContext = PresentedOfferingContext(offeringId),
        )
    }

    fun makeTestOffering(
        identifier: String = "default",
        packages: List<Package>,
    ): Offering = Offering(
        identifier = identifier,
        serverDescription = "Test Offering",
        metadata = emptyMap(),
        availablePackages = packages,
    )

    fun makeTestOfferings(
        current: Offering?,
        all: Map<String, Offering> = current?.let { mapOf(it.identifier to it) }.orEmpty(),
    ): Offerings = Offerings(current = current, all = all)
}

class FakeJsonObject : JSONObject() {
    override fun has(name: String?): Boolean = false
    override fun isNull(name: String?): Boolean = true
    override fun getJSONObject(name: String): JSONObject = this
    override fun optJSONObject(name: String?): JSONObject? = null
    override fun optJSONArray(name: String?): JSONArray? = null
    override fun optString(name: String?): String = ""
    override fun optString(name: String?, fallback: String): String = fallback
    override fun optBoolean(name: String?): Boolean = false
    override fun optBoolean(name: String?, fallback: Boolean): Boolean = fallback
}

class FakeSubscriptionOption(
    override val id: String,
    override val pricingPhases: List<PricingPhase>,
    override val tags: List<String> = emptyList(),
    override val presentedOfferingIdentifier: String? = null,
    override val presentedOfferingContext: PresentedOfferingContext? = null,
    override val installmentsInfo: InstallmentsInfo? = null,
    productId: String = "shuriko_pro_yearly",
) : SubscriptionOption {
    override val purchasingData: PurchasingData = object : PurchasingData {
        override val productId: String = productId
        override val productType: ProductType = ProductType.SUBS
    }
}

class FakeStoreProduct(
    override val id: String,
    override val price: Price,
    override val period: Period?,
    override val subscriptionOptions: SubscriptionOptions? = null,
    override val defaultOption: SubscriptionOption? = null,
    override val presentedOfferingContext: PresentedOfferingContext? = PresentedOfferingContext("default"),
    override val type: ProductType = ProductType.SUBS,
    override val name: String = id,
    override val title: String = id,
    override val description: String = id,
    override val sku: String = id,
) : StoreProduct {
    override val purchasingData: PurchasingData = object : PurchasingData {
        override val productId: String = id
        override val productType: ProductType = type
    }

    override val presentedOfferingIdentifier: String?
        get() = presentedOfferingContext?.offeringIdentifier

    @Deprecated("Deprecated in RevenueCat SDK")
    override fun copyWithOfferingId(offeringId: String): StoreProduct =
        copyWithPresentedOfferingContext(PresentedOfferingContext(offeringId))

    override fun copyWithPresentedOfferingContext(presentedOfferingContext: PresentedOfferingContext?): StoreProduct =
        FakeStoreProduct(
            id = id,
            price = price,
            period = period,
            subscriptionOptions = subscriptionOptions,
            defaultOption = defaultOption,
            presentedOfferingContext = presentedOfferingContext,
            type = type,
            name = name,
            title = title,
            description = description,
            sku = sku,
        )
}

class FakeSharedPreferences : SharedPreferences {
    private val lock = Any()
    private val data = LinkedHashMap<String, Any?>()
    private val listeners = CopyOnWriteArrayList<SharedPreferences.OnSharedPreferenceChangeListener>()

    override fun getAll(): MutableMap<String, *> = synchronized(lock) { LinkedHashMap(data) }

    override fun getString(key: String?, defValue: String?): String? =
        synchronized(lock) { (data[key] as? String) ?: defValue }

    @Suppress("UNCHECKED_CAST")
    override fun getStringSet(key: String?, defValues: MutableSet<String>?): MutableSet<String>? =
        synchronized(lock) { (data[key] as? Set<String>)?.toMutableSet() ?: defValues }

    override fun getInt(key: String?, defValue: Int): Int =
        synchronized(lock) { (data[key] as? Int) ?: defValue }

    override fun getLong(key: String?, defValue: Long): Long =
        synchronized(lock) { (data[key] as? Long) ?: defValue }

    override fun getFloat(key: String?, defValue: Float): Float =
        synchronized(lock) { (data[key] as? Float) ?: defValue }

    override fun getBoolean(key: String?, defValue: Boolean): Boolean =
        synchronized(lock) { (data[key] as? Boolean) ?: defValue }

    override fun contains(key: String?): Boolean = synchronized(lock) { data.containsKey(key) }

    override fun edit(): SharedPreferences.Editor = EditorImpl()

    override fun registerOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) {
        if (listener != null) listeners += listener
    }

    override fun unregisterOnSharedPreferenceChangeListener(listener: SharedPreferences.OnSharedPreferenceChangeListener?) {
        if (listener != null) listeners -= listener
    }

    fun putRawStringForTest(key: String, value: String) {
        synchronized(lock) {
            data[key] = value
        }
    }

    private inner class EditorImpl : SharedPreferences.Editor {
        private var clearRequested = false
        private val pending = LinkedHashMap<String, Any?>()
        private val removals = LinkedHashSet<String>()

        override fun putString(key: String?, value: String?): SharedPreferences.Editor = apply {
            if (key != null) {
                if (value == null) removals += key else pending[key] = value
            }
        }

        override fun putStringSet(key: String?, values: MutableSet<String>?): SharedPreferences.Editor = apply {
            if (key != null) {
                if (values == null) removals += key else pending[key] = values.toSet()
            }
        }

        override fun putInt(key: String?, value: Int): SharedPreferences.Editor = apply {
            if (key != null) pending[key] = value
        }

        override fun putLong(key: String?, value: Long): SharedPreferences.Editor = apply {
            if (key != null) pending[key] = value
        }

        override fun putFloat(key: String?, value: Float): SharedPreferences.Editor = apply {
            if (key != null) pending[key] = value
        }

        override fun putBoolean(key: String?, value: Boolean): SharedPreferences.Editor = apply {
            if (key != null) pending[key] = value
        }

        override fun remove(key: String?): SharedPreferences.Editor = apply {
            if (key != null) {
                pending.remove(key)
                removals += key
            }
        }

        override fun clear(): SharedPreferences.Editor = apply {
            clearRequested = true
            pending.clear()
            removals.clear()
        }

        override fun commit(): Boolean {
            apply()
            return true
        }

        override fun apply() {
            val changedKeys = LinkedHashSet<String>()
            synchronized(lock) {
                if (clearRequested) {
                    changedKeys += data.keys
                    data.clear()
                }
                for (key in removals) {
                    if (data.remove(key) != null || clearRequested) {
                        changedKeys += key
                    }
                }
                for ((k, v) in pending) {
                    data[k] = v
                    changedKeys += k
                }
            }
            for (listener in listeners) {
                for (key in changedKeys) {
                    listener.onSharedPreferenceChanged(this@FakeSharedPreferences, key)
                }
            }
        }
    }
}

data class FakeContextState(
    val packageName: String,
    val prefsByName: ConcurrentHashMap<String, FakeSharedPreferences> = ConcurrentHashMap(),
)

open class FakeContext : ContextWrapper(null) {
    override fun getApplicationContext(): Context = this
    override fun getPackageName(): String = stateOf(this).packageName
    override fun getSharedPreferences(name: String?, mode: Int): SharedPreferences {
        val key = name ?: "default"
        return stateOf(this).prefsByName.getOrPut(key) { FakeSharedPreferences() }
    }
    override fun getSystemService(name: String): Any? = null
    override fun getContentResolver(): ContentResolver? = null
    override fun getMainLooper(): Looper? = null
    override fun getAssets(): AssetManager? = null
    override fun getResources(): Resources? = null
    override fun startService(service: Intent?): ComponentName? = null
    override fun startForegroundService(service: Intent?): ComponentName? = null
    override fun stopService(name: Intent?): Boolean = false

    fun fakeSharedPreferences(name: String = VpnPreferencesStore.PREFS_NAME): FakeSharedPreferences =
        stateOf(this).prefsByName.getOrPut(name) { FakeSharedPreferences() }

    companion object {
        private val states: MutableMap<Any, FakeContextState> =
            Collections.synchronizedMap(IdentityHashMap())

        fun initInstance(instance: Any, packageName: String) {
            states[instance] = FakeContextState(packageName = packageName)
        }

        fun stateOf(instance: Any): FakeContextState =
            states.getOrPut(instance) { FakeContextState("dev.shuriko.vpn.dev") }
    }
}

class FakeApplication : Application() {
    override fun getApplicationContext(): Context = this
    override fun getPackageName(): String = FakeContext.stateOf(this).packageName
    override fun getSharedPreferences(name: String?, mode: Int): SharedPreferences {
        val key = name ?: "default"
        return FakeContext.stateOf(this).prefsByName.getOrPut(key) { FakeSharedPreferences() }
    }
    override fun getSystemService(name: String): Any? = null
    override fun getContentResolver(): ContentResolver? = null
    override fun getMainLooper(): Looper? = null
    override fun getAssets(): AssetManager? = null
    override fun getResources(): Resources? = null
    override fun startService(service: Intent?): ComponentName? = null
    override fun startForegroundService(service: Intent?): ComponentName? = null
    override fun stopService(name: Intent?): Boolean = false

    fun fakeSharedPreferences(name: String = VpnPreferencesStore.PREFS_NAME): FakeSharedPreferences =
        FakeContext.stateOf(this).prefsByName.getOrPut(name) { FakeSharedPreferences() }
}

class RecordingTunnelDriver : TunnelDriver {
    var starts = 0
    var reconfigures = 0
    var stops = 0
    var expiredStops = 0
    var unexpectedDrops = 0
    var config: String? = null
    var canStart = true
    var canReconfigure = true
    var onStop: () -> Unit = {}

    override fun start(config: String): Boolean {
        starts++
        this.config = config
        return canStart
    }

    override fun reconfigure(config: String): Boolean {
        reconfigures++
        this.config = config
        return canReconfigure && canStart
    }

    override fun stop() {
        onStop()
        stops++
    }

    override fun expireActive() {
        onStop()
        expiredStops++
    }

    override fun onUnexpectedDrop() {
        onStop()
        unexpectedDrops++
    }
}

class RecordingAndroidWireGuardEngine : AndroidWireGuardEngine {
    val events = CopyOnWriteArrayList<String>()
    val goEngineConfigs = CopyOnWriteArrayList<Pair<String, Boolean>>()
    val statsCalls = AtomicInteger(0)
    var blackholeActive = false
    var systemLockdownEnabled = false
    @Volatile
    var statsResult: WireGuardUapiParser.Stats? = null
    var startOrReplaceResult = true
    var startOrSwitchGoResult = true
    var blackholeResult = true
    var revokedListener: (() -> Unit)? = null

    override fun startOrReplace(config: Config): Boolean {
        events += "startOrReplace"
        if (startOrReplaceResult) {
            blackholeActive = false
        }
        return startOrReplaceResult
    }

    override fun startOrSwitchGoEngine(engineConfigJson: String, lanBypass: Boolean): Boolean {
        events += "startOrSwitchGoEngine:$lanBypass"
        goEngineConfigs += engineConfigJson to lanBypass
        if (startOrSwitchGoResult) {
            blackholeActive = false
        }
        return startOrSwitchGoResult
    }

    override fun enterBlackholeLockdown(lanBypass: Boolean): Boolean {
        events += "blackhole:$lanBypass"
        if (blackholeResult) {
            blackholeActive = true
        }
        return blackholeResult
    }

    override fun stopCompletely() {
        events += "stopCompletely"
        blackholeActive = false
    }

    override fun stats(): WireGuardUapiParser.Stats? {
        statsCalls.incrementAndGet()
        return statsResult
    }

    override fun isBlackholeActive(): Boolean = blackholeActive

    override fun isSystemLockdownEnabled(): Boolean = systemLockdownEnabled

    override fun setOnRevokedListener(listener: (() -> Unit)?) {
        revokedListener = listener
    }
}

data class RecordedHttpRequest(
    val method: String,
    val path: String,
    val query: String?,
    val body: String,
    val headers: Map<String, String>,
)

class FakeControlApiServer(
    private val handler: (RecordedHttpRequest) -> Pair<Int, String>,
) : Closeable {
    val requests = CopyOnWriteArrayList<RecordedHttpRequest>()
    private val running = AtomicBoolean(true)
    private val serverSocket = ServerSocket(0, 32, InetAddress.getByName("127.0.0.1"))
    private val acceptThread: Thread

    val port: Int
        get() = serverSocket.localPort

    val baseUrl: String
        get() = "http://127.0.0.1:$port"

    init {
        acceptThread = Thread {
            while (running.get()) {
                val client = runCatching { serverSocket.accept() }.getOrNull() ?: break
                runCatching {
                    client.use { sock ->
                        val input = BufferedInputStream(sock.getInputStream())
                        val reqLine = readHttpLine(input) ?: return@use
                        val parts = reqLine.split(' ')
                        val method = parts.getOrNull(0) ?: "GET"
                        val rawTarget = parts.getOrNull(1) ?: "/"
                        val path = rawTarget.substringBefore('?')
                        val query = rawTarget.substringAfter('?', "").takeIf { rawTarget.contains('?') }
                        val headers = LinkedHashMap<String, String>()
                        var contentLength = 0
                        while (true) {
                            val line = readHttpLine(input) ?: break
                            if (line.isEmpty()) break
                            val colon = line.indexOf(':')
                            if (colon > 0) {
                                val k = line.substring(0, colon).trim().lowercase()
                                val v = line.substring(colon + 1).trim()
                                headers[k] = v
                                if (k == "content-length") {
                                    contentLength = v.toIntOrNull() ?: 0
                                }
                            }
                        }
                        val bodyBytes = if (contentLength > 0) input.readNBytes(contentLength) else ByteArray(0)
                        val body = String(bodyBytes, StandardCharsets.UTF_8)
                        val recorded = RecordedHttpRequest(
                            method = method,
                            path = path,
                            query = query,
                            body = body,
                            headers = headers,
                        )
                        requests += recorded
                        val (status, respBody) = handler(recorded)
                        val respBytes = respBody.toByteArray(StandardCharsets.UTF_8)
                        val reason = when (status) {
                            200 -> "OK"
                            201 -> "Created"
                            400 -> "Bad Request"
                            401 -> "Unauthorized"
                            403 -> "Forbidden"
                            404 -> "Not Found"
                            409 -> "Conflict"
                            429 -> "Too Many Requests"
                            else -> "Status"
                        }
                        val httpResp = "HTTP/1.1 $status $reason\r\n" +
                            "Content-Type: application/json\r\n" +
                            "Content-Length: ${respBytes.size}\r\n" +
                            "Connection: close\r\n\r\n"
                        sock.getOutputStream().apply {
                            write(httpResp.toByteArray(StandardCharsets.ISO_8859_1))
                            if (respBytes.isNotEmpty()) write(respBytes)
                            flush()
                        }
                    }
                }
            }
        }.apply {
            isDaemon = true
            start()
        }
    }

    fun createControlApi(): ControlApi = ControlApi(
        base = baseUrl,
        protectSocketProvider = { null },
        isKillSwitchLockdownActive = { false },
    )

    override fun close() {
        running.set(false)
        runCatching { serverSocket.close() }
        acceptThread.join(1_000L)
    }

    private fun readHttpLine(input: BufferedInputStream): String? {
        val sb = StringBuilder()
        var prev = -1
        while (true) {
            val ch = input.read()
            if (ch < 0) return if (sb.isEmpty()) null else sb.toString()
            if (ch == '\n'.code) {
                if (prev == '\r'.code && sb.isNotEmpty()) sb.setLength(sb.length - 1)
                return sb.toString()
            }
            sb.append(ch.toChar())
            prev = ch
        }
    }
}
