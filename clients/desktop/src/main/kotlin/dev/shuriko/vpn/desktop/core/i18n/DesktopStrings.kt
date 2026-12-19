package dev.shuriko.vpn.desktop.core.i18n

import androidx.compose.runtime.Composable
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import dev.shuriko.vpn.protocol.RegionLocalization
import java.io.InputStream
import java.util.Locale
import java.util.concurrent.ConcurrentHashMap
import javax.xml.XMLConstants
import javax.xml.parsers.DocumentBuilderFactory
import org.w3c.dom.Element

@Immutable
class DesktopStringBundle(
    val effectiveLanguage: DesktopAppLanguage,
    val locale: Locale,
    private val localized: Map<String, String>,
    private val fallbackEnglish: Map<String, String>,
) {
    fun get(key: String, vararg args: Any): String {
        val raw = localized[key] ?: fallbackEnglish[key] ?: return key
        if (args.isEmpty()) return raw
        return runCatching {
            String.format(locale, raw, *args)
        }.getOrElse { raw }
    }

    fun hasKey(key: String): Boolean = localized.containsKey(key) || fallbackEnglish.containsKey(key)

    fun getOrLiteral(keyOrLiteral: String): String =
        if (hasKey(keyOrLiteral)) get(keyOrLiteral) else keyOrLiteral
}

object DesktopStringsLoader {
    private val cache = ConcurrentHashMap<String, Map<String, String>>()

    fun loadBundle(
        selected: DesktopAppLanguage,
        systemLocale: Locale = Locale.getDefault(),
    ): DesktopStringBundle {
        val effective = DesktopAppLanguage.resolveEffective(selected, systemLocale)
        val englishMap = loadResDir("values")
        val targetMap = if (effective.resDir.isBlank() || effective.resDir == "values") {
            englishMap
        } else {
            loadResDir(effective.resDir)
        }
        val locale = if (selected == DesktopAppLanguage.SYSTEM) {
            systemLocale
        } else {
            effective.toLocale(systemLocale)
        }
        return DesktopStringBundle(
            effectiveLanguage = effective,
            locale = locale,
            localized = targetMap,
            fallbackEnglish = englishMap,
        )
    }

    fun loadResDir(resDir: String): Map<String, String> {
        return cache.computeIfAbsent(resDir) { dir ->
            val path = "$dir/strings.xml"
            val stream = Thread.currentThread().contextClassLoader?.getResourceAsStream(path)
                ?: DesktopStringsLoader::class.java.classLoader?.getResourceAsStream(path)
                ?: return@computeIfAbsent emptyMap()
            stream.use { parseAndroidStringsXml(it) }
        }
    }

    internal fun parseAndroidStringsXml(input: InputStream): Map<String, String> {
        return runCatching {
            val factory = DocumentBuilderFactory.newInstance().apply {
                setFeature(XMLConstants.FEATURE_SECURE_PROCESSING, true)
                runCatching { setFeature("http://apache.org/xml/features/disallow-doctype-decl", true) }
                runCatching { setFeature("http://xml.org/sax/features/external-general-entities", false) }
                runCatching { setFeature("http://xml.org/sax/features/external-parameter-entities", false) }
                isXIncludeAware = false
                isExpandEntityReferences = false
            }
            val doc = factory.newDocumentBuilder().parse(input)
            val nodes = doc.getElementsByTagName("string")
            val result = LinkedHashMap<String, String>(nodes.length)
            for (i in 0 until nodes.length) {
                val elem = nodes.item(i) as? Element ?: continue
                val name = elem.getAttribute("name")?.trim().orEmpty()
                if (name.isEmpty()) continue
                val raw = elem.textContent.orEmpty()
                result[name] = unescapeAndroidString(raw)
            }
            result
        }.getOrDefault(emptyMap())
    }

    internal fun unescapeAndroidString(raw: String): String {
        val trimmed = if (raw.length >= 2 && raw.startsWith("\"") && raw.endsWith("\"")) {
            raw.substring(1, raw.length - 1)
        } else {
            raw
        }
        val sb = StringBuilder(trimmed.length)
        var i = 0
        while (i < trimmed.length) {
            val c = trimmed[i]
            if (c == '\\' && i + 1 < trimmed.length) {
                when (val next = trimmed[i + 1]) {
                    'n' -> sb.append('\n')
                    't' -> sb.append('\t')
                    '\'' -> sb.append('\'')
                    '"' -> sb.append('"')
                    '\\' -> sb.append('\\')
                    else -> sb.append(next)
                }
                i += 2
            } else {
                sb.append(c)
                i++
            }
        }
        return sb.toString()
    }
}

val LocalDesktopStrings = staticCompositionLocalOf {
    DesktopStringsLoader.loadBundle(DesktopAppLanguage.ENGLISH)
}

val LocalDesktopLocale = staticCompositionLocalOf<Locale> { Locale.ENGLISH }

val LocalDesktopLanguage = staticCompositionLocalOf { DesktopAppLanguage.ENGLISH }

@Composable
fun desktopString(key: String, vararg args: Any): String =
    LocalDesktopStrings.current.get(key, *args)

/**
 * Resolves a localization key if present in the active string bundle, otherwise returns
 * the input string verbatim. Deduplicates repeated `bundle.hasKey(...)` lookups across screens.
 */
@Composable
fun desktopStringOrLiteral(keyOrLiteral: String): String =
    LocalDesktopStrings.current.getOrLiteral(keyOrLiteral)

@Composable
fun desktopRegionLabel(region: String, displayName: String): String {
    val clean = region.trim()
    if (clean.isBlank() || clean.equals("local", ignoreCase = true)) return displayName
    val key = RegionLocalization.stringKeyFor(clean)
    return if (key != null) {
        desktopString(key)
    } else {
        clean.replaceFirstChar { if (it.isLowerCase()) it.titlecase(Locale.US) else it.toString() }
    }
}

@Composable
fun desktopLocationDetail(region: String, displayName: String): String {
    val place = desktopRegionLabel(region, displayName)
    if (place.isBlank() || place.equals(displayName, ignoreCase = true)) return displayName
    return "$place · $displayName"
}

/**
 * Resolves and formats a localization key for the given language outside Compose
 * (used by coordinators that store transient messages in UI state).
 */
fun desktopStringFor(
    language: DesktopAppLanguage,
    key: String,
    vararg args: Any,
): String = DesktopStringsLoader.loadBundle(language).get(key, *args)
