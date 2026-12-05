package dev.shuriko.vpn.desktop.feature.home.map

import kotlin.math.PI
import kotlin.math.ln
import kotlin.math.tan

/**
 * Lightweight, zero-dependency parser and memory cache for bundled Natural Earth
 * `world_countries.geojson` polygons projected into normalized Web Mercator `[0, 1] x [0, 1]`.
 */
data class MapPolygonRing(
    val xs: FloatArray,
    val ys: FloatArray,
    val minX: Float,
    val maxX: Float,
    val minY: Float,
    val maxY: Float,
)

data class MapCountryGeometry(
    val iso: String,
    val rings: List<MapPolygonRing>,
    val minX: Float,
    val maxX: Float,
    val minY: Float,
    val maxY: Float,
)

object DesktopWorldGeoJson {
    const val MIN_LAT = -60.0
    const val MAX_LAT = 82.0

    private val cachedCountries: List<MapCountryGeometry> by lazy {
        loadFromResources()
    }

    fun countries(): List<MapCountryGeometry> = cachedCountries

    fun projectLng(lng: Double): Float {
        return ((lng.coerceIn(-180.0, 180.0) + 180.0) / 360.0).toFloat()
    }

    fun projectLat(lat: Double): Float {
        val clamped = lat.coerceIn(MIN_LAT, MAX_LAT)
        val rad = clamped * PI / 180.0
        val mercN = ln(tan(PI / 4.0 + rad / 2.0))
        val minMerc = ln(tan(PI / 4.0 + (MIN_LAT * PI / 180.0) / 2.0))
        val maxMerc = ln(tan(PI / 4.0 + (MAX_LAT * PI / 180.0) / 2.0))
        return ((maxMerc - mercN) / (maxMerc - minMerc)).toFloat().coerceIn(0f, 1f)
    }

    fun findCountryAt(normX: Float, normY: Float, countries: List<MapCountryGeometry> = cachedCountries): String? {
        val wrappedX = ((normX % 1f) + 1f) % 1f
        for (country in countries) {
            if (wrappedX < country.minX || wrappedX > country.maxX || normY < country.minY || normY > country.maxY) {
                continue
            }
            for (ring in country.rings) {
                if (wrappedX < ring.minX || wrappedX > ring.maxX || normY < ring.minY || normY > ring.maxY) {
                    continue
                }
                if (pointInRing(wrappedX, normY, ring)) {
                    return country.iso
                }
            }
        }
        return null
    }

    internal fun pointInRing(px: Float, py: Float, ring: MapPolygonRing): Boolean {
        val n = ring.xs.size
        if (n < 3) return false
        var inside = false
        var j = n - 1
        for (i in 0 until n) {
            val xi = ring.xs[i]
            val yi = ring.ys[i]
            val xj = ring.xs[j]
            val yj = ring.ys[j]
            val intersects = ((yi > py) != (yj > py)) &&
                (px < (xj - xi) * (py - yi) / ((yj - yi).takeIf { it != 0f } ?: 1e-9f) + xi)
            if (intersects) inside = !inside
            j = i
        }
        return inside
    }

    private fun loadFromResources(): List<MapCountryGeometry> {
        val stream = Thread.currentThread().contextClassLoader?.getResourceAsStream("world_countries.geojson")
            ?: DesktopWorldGeoJson::class.java.classLoader?.getResourceAsStream("world_countries.geojson")
            ?: return emptyList()
        val text = stream.bufferedReader(Charsets.UTF_8).use { it.readText() }
        return parseGeoJson(text)
    }

    internal fun parseGeoJson(json: String): List<MapCountryGeometry> {
        val countries = ArrayList<MapCountryGeometry>(200)
        val featureMarker = "\"properties\":"
        var cursor = 0
        while (cursor < json.length) {
            val propIdx = json.indexOf(featureMarker, cursor)
            if (propIdx < 0) break
            val isoKeyIdx = json.indexOf("\"iso\":", propIdx)
            if (isoKeyIdx < 0) break
            val isoStart = json.indexOf('"', isoKeyIdx + 6)
            if (isoStart < 0) break
            val isoEnd = json.indexOf('"', isoStart + 1)
            if (isoEnd < 0) break
            val iso = json.substring(isoStart + 1, isoEnd).uppercase()

            val typeKeyIdx = json.indexOf("\"type\":", isoEnd)
            if (typeKeyIdx < 0) break
            val typeStart = json.indexOf('"', typeKeyIdx + 7)
            if (typeStart < 0) break
            val typeEnd = json.indexOf('"', typeStart + 1)
            if (typeEnd < 0) break
            val geomType = json.substring(typeStart + 1, typeEnd)

            val coordsKeyIdx = json.indexOf("\"coordinates\":", typeEnd)
            if (coordsKeyIdx < 0) break
            val arrStart = json.indexOf('[', coordsKeyIdx + 14)
            if (arrStart < 0) break

            val parser = CoordArrayParser(json, arrStart)
            val rings = when (geomType) {
                "Polygon" -> parser.parsePolygonRings()
                "MultiPolygon" -> parser.parseMultiPolygonRings()
                else -> emptyList()
            }
            cursor = parser.pos.coerceAtLeast(arrStart + 1)

            if (rings.isNotEmpty() && iso != "AQ") {
                var minX = Float.MAX_VALUE
                var maxX = -Float.MAX_VALUE
                var minY = Float.MAX_VALUE
                var maxY = -Float.MAX_VALUE
                for (r in rings) {
                    if (r.minX < minX) minX = r.minX
                    if (r.maxX > maxX) maxX = r.maxX
                    if (r.minY < minY) minY = r.minY
                    if (r.maxY > maxY) maxY = r.maxY
                }
                countries.add(MapCountryGeometry(iso, rings, minX, maxX, minY, maxY))
            }
        }
        return countries
    }

    private class CoordArrayParser(
        private val src: String,
        var pos: Int,
    ) {
        private val len = src.length

        private fun skipWs() {
            while (pos < len && src[pos] <= ' ') pos++
        }

        private fun expect(ch: Char): Boolean {
            skipWs()
            if (pos < len && src[pos] == ch) {
                pos++
                return true
            }
            return false
        }

        private fun readDouble(): Double {
            skipWs()
            val start = pos
            while (pos < len) {
                val c = src[pos]
                if ((c in '0'..'9') || c == '-' || c == '+' || c == '.' || c == 'e' || c == 'E') {
                    pos++
                } else {
                    break
                }
            }
            return src.substring(start, pos).toDoubleOrNull() ?: 0.0
        }

        private fun parseRing(): MapPolygonRing? {
            if (!expect('[')) return null
            val xs = ArrayList<Float>(32)
            val ys = ArrayList<Float>(32)
            var minX = Float.MAX_VALUE
            var maxX = -Float.MAX_VALUE
            var minY = Float.MAX_VALUE
            var maxY = -Float.MAX_VALUE
            while (pos < len) {
                skipWs()
                if (pos < len && src[pos] == ']') {
                    pos++
                    break
                }
                if (!expect('[')) {
                    pos++
                    continue
                }
                val lng = readDouble()
                expect(',')
                val lat = readDouble()
                while (pos < len && src[pos] != ']') pos++
                if (pos < len) pos++
                val nx = projectLng(lng)
                val ny = projectLat(lat)
                xs.add(nx)
                ys.add(ny)
                if (nx < minX) minX = nx
                if (nx > maxX) maxX = nx
                if (ny < minY) minY = ny
                if (ny > maxY) maxY = ny
                expect(',')
            }
            if (xs.size < 3) return null
            return MapPolygonRing(
                xs = xs.toFloatArray(),
                ys = ys.toFloatArray(),
                minX = minX,
                maxX = maxX,
                minY = minY,
                maxY = maxY,
            )
        }

        fun parsePolygonRings(): List<MapPolygonRing> {
            if (!expect('[')) return emptyList()
            val rings = ArrayList<MapPolygonRing>(2)
            var ringIndex = 0
            while (pos < len) {
                skipWs()
                if (pos < len && src[pos] == ']') {
                    pos++
                    break
                }
                val ring = parseRing()
                // Keep outer shell ring (index 0) for crisp rendering and hit testing
                if (ring != null && ringIndex == 0) {
                    rings.add(ring)
                }
                ringIndex++
                expect(',')
            }
            return rings
        }

        fun parseMultiPolygonRings(): List<MapPolygonRing> {
            if (!expect('[')) return emptyList()
            val rings = ArrayList<MapPolygonRing>(4)
            while (pos < len) {
                skipWs()
                if (pos < len && src[pos] == ']') {
                    pos++
                    break
                }
                rings.addAll(parsePolygonRings())
                expect(',')
            }
            return rings
        }
    }
}
