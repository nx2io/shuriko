// SPDX-License-Identifier: AGPL-3.0-only
// Copyright (C) 2026 KYRAZO LLC and contributors
// Additional terms under AGPL section 7 apply. See ADDITIONAL_TERMS.md.
package dev.shuriko.vpn

import android.app.Activity
import android.content.Context
import android.net.VpnService
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.core.splashscreen.SplashScreen.Companion.installSplashScreen
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import dev.shuriko.vpn.app.ShurikoVpnRoot
import dev.shuriko.vpn.app.VpnAppViewModel
import dev.shuriko.vpn.core.billing.RevenueCatBilling
import dev.shuriko.vpn.core.billing.StripeBilling
import dev.shuriko.vpn.core.tunnel.VpnConnectionViewModel
import dev.shuriko.vpn.core.ui.theme.AppLanguage
import dev.shuriko.vpn.core.ui.theme.ShurikoTheme

class MainActivity : ComponentActivity() {
    override fun attachBaseContext(newBase: Context) {
        val prefs = newBase.getSharedPreferences("vpn", Context.MODE_PRIVATE)
        val appLanguage = AppLanguage.fromKey(prefs.getString("appLanguage", AppLanguage.SYSTEM.storageKey))
        super.attachBaseContext(AppLanguage.createLocalizedContext(newBase, appLanguage))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        val splashScreen = installSplashScreen()
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()

        val tunnelViewModel = ViewModelProvider(this)[VpnConnectionViewModel::class.java]
        val appViewModel = ViewModelProvider(this)[VpnAppViewModel::class.java]

        // One startup screen: hold the system splash until the map cache and catalog are ready.
        splashScreen.setKeepOnScreenCondition {
            appViewModel.uiState.value.isAppLaunching
        }

        tunnelViewModel.killSwitch = appViewModel.uiState.value.killSwitch

        val permissionLauncher = registerForActivityResult(
            ActivityResultContracts.StartActivityForResult(),
        ) { result ->
            tunnelViewModel.connection.permissionResult(result.resultCode == Activity.RESULT_OK)
        }

        setContent {
            val uiState by appViewModel.uiState.collectAsStateWithLifecycle()
            val connectionState by tunnelViewModel.connection.state.collectAsStateWithLifecycle()

            val stripeBilling = remember { StripeBilling(appViewModel.api) }
            val revenueCatBilling = remember {
                lateinit var holder: RevenueCatBilling
                holder = RevenueCatBilling(appViewModel.api) { hasActivePro, _ ->
                    runOnUiThread {
                        appViewModel.onRevenueCatBackgroundEntitlementUpdate(
                            hasActivePro = hasActivePro,
                            revenueCatBilling = holder,
                            stripeBilling = stripeBilling,
                            runtimeSync = tunnelViewModel::syncServerQuota,
                        )
                    }
                }
                holder
            }

            LaunchedEffect(revenueCatBilling) {
                revenueCatBilling.attachListener()
            }

            LaunchedEffect(uiState.plan) {
                tunnelViewModel.updatePlan(uiState.plan)
            }

            DisposableEffect(stripeBilling) {
                tunnelViewModel.setQuotaCallbacks(
                    onDeltaReady = { deltaBytes ->
                        appViewModel.reportQuotaDelta(
                            deltaBytes = deltaBytes,
                            stripeBilling = stripeBilling,
                            runtimeSync = tunnelViewModel::syncServerQuota,
                            onReportFailed = tunnelViewModel::onQuotaDeltaReportFailed,
                            onReportConfirmed = tunnelViewModel::onQuotaDeltaReported,
                        )
                    },
                    onCutoff = {
                        runOnUiThread {
                            appViewModel.onQuotaCutoffTriggered()
                        }
                    },
                    onTunnelStale = {
                        runOnUiThread {
                            appViewModel.connect(
                                connection = tunnelViewModel.connection,
                                forceFreshToken = true,
                            )
                        }
                    },
                )
                onDispose {
                    tunnelViewModel.setQuotaCallbacks(onDeltaReady = null, onCutoff = null)
                }
            }

            LaunchedEffect(connectionState.phase) {
                appViewModel.syncTokenWindow()
                if (tunnelViewModel.connection.claimPermissionRequest()) {
                    try {
                        val intent = VpnService.prepare(this@MainActivity)
                        if (intent == null) {
                            tunnelViewModel.connection.permissionResult(true)
                        } else {
                            permissionLauncher.launch(intent)
                        }
                    } catch (_: Exception) {
                        tunnelViewModel.connection.permissionResult(false)
                    }
                }
            }

            ShurikoTheme(
                themeMode = uiState.themeMode,
                appLanguage = uiState.appLanguage,
            ) {
                Box(
                    modifier = Modifier
                        .fillMaxSize()
                        .background(ShurikoTheme.colors.canvas),
                ) {
                    ShurikoVpnRoot(
                        activity = this@MainActivity,
                        appViewModel = appViewModel,
                        tunnelViewModel = tunnelViewModel,
                        stripeBilling = stripeBilling,
                        revenueCatBilling = revenueCatBilling,
                    )
                }
            }
        }
    }
}
