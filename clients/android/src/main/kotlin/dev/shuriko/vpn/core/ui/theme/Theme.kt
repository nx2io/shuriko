package dev.shuriko.vpn.core.ui.theme

import android.app.Activity
import android.content.res.Configuration
import android.graphics.Color
import androidx.activity.ComponentActivity
import androidx.activity.SystemBarStyle
import androidx.activity.enableEdgeToEdge
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.ReadOnlyComposable
import androidx.compose.runtime.remember
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.LayoutDirection
import androidx.core.view.WindowCompat
import java.util.Locale

val LocalShurikoLocale = staticCompositionLocalOf { Locale.getDefault() }

object ShurikoTheme {
    val colors: ShurikoPalette
        @Composable
        @ReadOnlyComposable
        get() = LocalShurikoPalette.current

    val dimens: ShurikoDimens
        @Composable
        @ReadOnlyComposable
        get() = LocalShurikoDimens.current

    val spacing: ShurikoDimens
        @Composable
        @ReadOnlyComposable
        get() = LocalShurikoDimens.current
}

@Composable
fun ShurikoTheme(
    themeMode: ThemeMode = ThemeMode.SYSTEM,
    appLanguage: AppLanguage = AppLanguage.SYSTEM,
    content: @Composable () -> Unit,
) {
    val useDark = when (themeMode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.DARK -> true
        ThemeMode.LIGHT -> false
    }

    val palette = if (useDark) DarkShurikoPalette else LightShurikoPalette
    val colorScheme = if (useDark) DarkMaterialColorScheme else LightMaterialColorScheme
    val dimens = ShurikoDimens()

    val baseContext = LocalContext.current
    val baseConfig = LocalConfiguration.current
    val systemLocale = remember(baseConfig) {
        val configLocale = baseConfig.locales.takeIf { !it.isEmpty }?.get(0) ?: Locale.getDefault()
        AppLanguage.resolveDeviceSystemLocale(fallback = configLocale)
    }
    val activeLocale = remember(appLanguage, systemLocale) {
        appLanguage.resolveLocale(systemLocale)
    }
    val isRtl = remember(appLanguage, systemLocale) {
        appLanguage.isRtl(systemLocale)
    }
    val layoutDirection = if (isRtl) LayoutDirection.Rtl else LayoutDirection.Ltr

    val nightMask = if (useDark) Configuration.UI_MODE_NIGHT_YES else Configuration.UI_MODE_NIGHT_NO
    val localizedConfig = remember(baseConfig, activeLocale, useDark) {
        Configuration(baseConfig).apply {
            setLocale(activeLocale)
            setLayoutDirection(activeLocale)
            uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or nightMask
        }
    }
    val localizedContext = remember(baseContext, appLanguage, activeLocale, useDark) {
        AppLanguage.createLocalizedContext(baseContext, appLanguage, useDarkTheme = useDark)
    }
    val activeLanguageTag = activeLocale.toLanguageTag()
    val typography = remember(activeLanguageTag) {
        shurikoTypographyForLanguage(activeLanguageTag)
    }

    val view = LocalView.current
    if (!view.isInEditMode) {
        DisposableEffect(view, useDark) {
            val activity = view.context as? Activity
            if (activity is ComponentActivity) {
                val barStyle = if (useDark) {
                    SystemBarStyle.dark(Color.TRANSPARENT)
                } else {
                    SystemBarStyle.light(Color.TRANSPARENT, Color.TRANSPARENT)
                }
                activity.enableEdgeToEdge(
                    statusBarStyle = barStyle,
                    navigationBarStyle = barStyle,
                )
            } else if (activity != null) {
                val controller = WindowCompat.getInsetsController(activity.window, view)
                controller.isAppearanceLightStatusBars = !useDark
                controller.isAppearanceLightNavigationBars = !useDark
            }
            onDispose {}
        }
    }

    CompositionLocalProvider(
        LocalContext provides localizedContext,
        LocalConfiguration provides localizedConfig,
        LocalLayoutDirection provides layoutDirection,
        LocalShurikoLocale provides activeLocale,
        LocalShurikoPalette provides palette,
        LocalShurikoDimens provides dimens,
    ) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = typography,
            shapes = ShurikoShapes,
        ) {
            Surface(
                color = palette.canvas,
                contentColor = palette.textPrimary,
                content = content,
            )
        }
    }
}
