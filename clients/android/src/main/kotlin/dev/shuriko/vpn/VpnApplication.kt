package dev.shuriko.vpn

import android.app.Application
import android.util.Log
import coil.ImageLoader
import coil.ImageLoaderFactory
import coil.decode.SvgDecoder
import com.google.firebase.FirebaseApp
import com.google.firebase.appcheck.FirebaseAppCheck
import com.google.firebase.appcheck.playintegrity.PlayIntegrityAppCheckProviderFactory
import com.revenuecat.purchases.LogLevel
import com.revenuecat.purchases.Purchases
import com.revenuecat.purchases.PurchasesConfiguration
import dev.shuriko.vpn.core.analytics.DiagnosticsController
import dev.shuriko.vpn.core.billing.RevenueCatPreloadCache
import dev.shuriko.vpn.core.storage.VpnPreferencesStore
import dev.shuriko.vpn.core.tunnel.VpnSessionRuntime
import dev.shuriko.vpn.feature.servers.ui.SquareFlagFetcher
import dev.shuriko.vpn.feature.home.ui.WorldGeoJsonCache
import org.maplibre.android.MapLibre

class VpnApplication : Application(), ImageLoaderFactory {

    lateinit var sessionRuntime: VpnSessionRuntime
        private set

    override fun onCreate() {
        super.onCreate()
        sessionRuntime = VpnSessionRuntime(this)
        runCatching { MapLibre.getInstance(this) }
        WorldGeoJsonCache.preload(this)
        val diagnosticsEnabled = runCatching { VpnPreferencesStore(this).diagnosticsEnabled }
            .getOrDefault(DiagnosticsController.DEFAULT_DIAGNOSTICS_ENABLED)
        runCatching {
            val app = FirebaseApp.initializeApp(this)
                ?: FirebaseApp.getApps(this).firstOrNull()
            if (app != null) {
                FirebaseAppCheck.getInstance(app).installAppCheckProviderFactory(
                    PlayIntegrityAppCheckProviderFactory.getInstance(),
                )
            }
        }
        DiagnosticsController.initialize(this, diagnosticsEnabled)

        runCatching {
            val apiKey = BuildConfig.REVENUECAT_API_KEY.trim()
            if (apiKey.isEmpty()) {
                Log.w("ShurikoBilling", "REVENUECAT_API_KEY is empty in BuildConfig; RevenueCat SDK not configured.")
                RevenueCatPreloadCache.markUnavailable()
            } else {
                if (!Purchases.isConfigured) {
                    Purchases.logLevel = if (BuildConfig.DEV || BuildConfig.DEBUG) LogLevel.DEBUG else LogLevel.WARN
                    Purchases.configure(
                        PurchasesConfiguration.Builder(this, apiKey).build(),
                    )
                }
                RevenueCatPreloadCache.startPreload()
            }
        }.onFailure { err ->
            Log.e("ShurikoBilling", "Failed to configure RevenueCat SDK: ${err.message}", err)
            DiagnosticsController.recordNonFatal("billing_init", err, "RevenueCat SDK configuration failed")
            RevenueCatPreloadCache.markUnavailable()
        }
    }

    override fun newImageLoader(): ImageLoader = ImageLoader.Builder(this)
        .components {
            add(SquareFlagFetcher.Factory())
            add(SvgDecoder.Factory())
        }
        .crossfade(true)
        .build()
}
