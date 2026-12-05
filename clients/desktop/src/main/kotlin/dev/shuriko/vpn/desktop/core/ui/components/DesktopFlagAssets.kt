package dev.shuriko.vpn.desktop.core.ui.components

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Public
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.painter.Painter
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.loadSvgPainter
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import dev.shuriko.vpn.desktop.core.i18n.DesktopStringsLoader
import dev.shuriko.vpn.desktop.core.ui.theme.ShurikoDesktopThemeTokens
import java.io.ByteArrayInputStream
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap

private val flagPainterCache = ConcurrentHashMap<String, Painter>()

private fun sanitizeSvgCssVariables(rawSvg: String): String {
    if (!rawSvg.contains("var(")) return rawSvg
    val varDefs = mutableMapOf<String, String>()
    Regex("""(--[A-Za-z0-9_-]+)\s*:\s*([^;}"']+)""").findAll(rawSvg).forEach { m ->
        val name = m.groupValues[1].trim()
        val value = m.groupValues[2].trim()
        if (name.isNotEmpty() && value.isNotEmpty()) {
            varDefs[name] = value
        }
    }
    val varCallRegex = Regex("""var\(\s*(--[A-Za-z0-9_-]+)\s*(?:,\s*([^)]+))?\)""")
    var resolved = rawSvg
    repeat(3) {
        if (!resolved.contains("var(")) return@repeat
        resolved = varCallRegex.replace(resolved) { m ->
            val key = m.groupValues[1].trim()
            val fallback = m.groupValues[2].trim()
            varDefs[key] ?: fallback.ifEmpty { "#000000" }
        }
    }
    return resolved
}

@Suppress("DEPRECATION")
private fun loadSanitizedFlagSvgPainter(code: String, density: Density): Painter? {
    val cacheKey = "${code}_${density.density}"
    flagPainterCache[cacheKey]?.let { return it }
    val path = "flags/$code.svg"
    val rawBytes = Thread.currentThread().contextClassLoader?.getResourceAsStream(path)?.use { it.readBytes() }
        ?: DesktopStringsLoader::class.java.classLoader?.getResourceAsStream(path)?.use { it.readBytes() }
        ?: return null
    val sanitized = sanitizeSvgCssVariables(String(rawBytes, Charsets.UTF_8))
    return runCatching {
        loadSvgPainter(ByteArrayInputStream(sanitized.toByteArray(Charsets.UTF_8)), density)
    }.getOrNull()?.also { flagPainterCache[cacheKey] = it }
}

@Composable
fun DesktopCountryFlagBadge(
    countryCode: String?,
    contentDescription: String,
    size: Dp = 32.dp,
    modifier: Modifier = Modifier,
) {
    val colors = ShurikoDesktopThemeTokens.colors
    val density = LocalDensity.current
    val normalized = countryCode
        ?.trim()
        ?.lowercase(Locale.US)
        ?.takeIf { it.length == 2 && it != "zz" && it.all { ch -> ch in 'a'..'z' } }
    val painter = remember(normalized, density.density) {
        normalized?.let { loadSanitizedFlagSvgPainter(it, density) }
    }

    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(colors.surfaceHigh)
            .border(1.dp, colors.border, CircleShape),
        contentAlignment = Alignment.Center,
    ) {
        if (painter != null) {
            Image(
                painter = painter,
                contentDescription = contentDescription,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
        } else if (normalized != null) {
            Text(
                text = normalized.uppercase(Locale.US),
                style = MaterialTheme.typography.labelSmall,
                color = colors.textPrimary,
                maxLines = 1,
            )
        } else {
            Icon(
                imageVector = Icons.Filled.Public,
                contentDescription = contentDescription,
                tint = colors.textMuted,
                modifier = Modifier.size(size * 0.56f),
            )
        }
    }
}
