package dev.shuriko.vpn.feature.servers.ui

import android.content.Context
import coil.ImageLoader
import coil.decode.DataSource
import coil.decode.ImageSource
import coil.fetch.FetchResult
import coil.fetch.Fetcher
import coil.fetch.SourceResult
import coil.request.Options
import okio.Buffer
import java.io.IOException
import java.util.Locale

/** Marker type for a bundled square-flags country asset. */
data class SquareFlag(val country: String)

/**
 * Loads square flags bundled from https://github.com/kapowaz/square-flags.
 *
 * The SVGs use CSS variables with fallbacks (`fill="var(--flag-palette-red, #d80027)"`),
 * which AndroidSVG cannot resolve. Reading them through this fetcher lets us inline the
 * fallback colours before the SVG decoder sees them.
 */
class SquareFlagFetcher(private val country: String, private val context: Context) : Fetcher {
    override suspend fun fetch(): FetchResult {
        val code = country.lowercase(Locale.US)
        if (!FLAG_CODE.matches(code)) throw IOException("Invalid flag code: $country")
        val svg = try {
            context.assets.open("flags/$code.svg").bufferedReader().use { it.readText() }
        } catch (error: IOException) {
            throw IOException("Missing bundled flag: $code", error)
        }
        val sanitized = CSS_VARIABLE.replace(svg) { it.groupValues[1] }
        return SourceResult(
            source = ImageSource(Buffer().writeUtf8(sanitized), context),
            mimeType = "image/svg+xml",
            dataSource = DataSource.DISK,
        )
    }

    class Factory : Fetcher.Factory<SquareFlag> {
        override fun create(data: SquareFlag, options: Options, imageLoader: ImageLoader): Fetcher =
            SquareFlagFetcher(data.country, options.context)
    }

    companion object {
        private val FLAG_CODE = Regex("^[a-z]{2}$")
        private val CSS_VARIABLE = Regex("""var\(--[a-z0-9-]+,\s*(#[0-9a-fA-F]{3,8})\)""")
    }
}
