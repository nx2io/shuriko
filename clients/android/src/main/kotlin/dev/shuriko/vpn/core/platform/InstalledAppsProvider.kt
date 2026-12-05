package dev.shuriko.vpn.core.platform

import android.content.Context
import android.content.pm.ApplicationInfo
import dev.shuriko.vpn.feature.settings.model.InstalledAppInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

object InstalledAppsProvider {
    suspend fun loadInstalledApps(context: Context): List<InstalledAppInfo> = withContext(Dispatchers.IO) {
        val appContext = context.applicationContext
        runCatching {
            val pm = appContext.packageManager
            val selfPackage = appContext.packageName
            pm.getInstalledApplications(0)
                .asSequence()
                .filter { it.packageName != selfPackage }
                .map { appInfo ->
                    val label = runCatching { pm.getApplicationLabel(appInfo).toString() }
                        .getOrDefault(appInfo.packageName)
                        .ifBlank { appInfo.packageName }
                    val isSystem = (appInfo.flags and ApplicationInfo.FLAG_SYSTEM) != 0 &&
                        (appInfo.flags and ApplicationInfo.FLAG_UPDATED_SYSTEM_APP) == 0
                    InstalledAppInfo(
                        packageName = appInfo.packageName,
                        label = label,
                        isSystemApp = isSystem,
                    )
                }
                .sortedWith(
                    compareBy<InstalledAppInfo> { it.label.lowercase() }
                        .thenBy { it.packageName },
                )
                .toList()
        }.getOrDefault(emptyList())
    }
}
