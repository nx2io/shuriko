package dev.shuriko.vpn.geo

import java.util.Locale
import kotlin.math.cos
import kotlin.math.sin

data class GeoPoint(
    val lat: Double,
    val lng: Double,
)

data class GeoServerDescriptor(
    val id: String,
    val country: String?,
    val region: String?,
)

/**
 * Resolves real-world latitude/longitude coordinates for Shuriko VPN exit nodes using
 * city/region hints first, falling back to ISO 3166-1 alpha-2 country centroids.
 * Applies a small deterministic radial offset when multiple nodes share the same city
 * so every dot remains individually visible and tappable on the interactive globe.
 */
object ServerGeoCoordinates {

    fun resolveAll(servers: List<GeoServerDescriptor>): Map<String, GeoPoint> {
        if (servers.isEmpty()) return emptyMap()
        val rawPoints = servers.associate { server ->
            server.id to resolveSingle(server.country, server.region, server.id)
        }
        val grouped = servers.groupBy { server ->
            val pt = rawPoints[server.id] ?: GeoPoint(20.0, 0.0)
            "${(pt.lat * 10).toInt()}_${(pt.lng * 10).toInt()}"
        }
        val result = LinkedHashMap<String, GeoPoint>(servers.size)
        grouped.values.forEach { cluster ->
            if (cluster.size == 1) {
                val s = cluster.first()
                result[s.id] = rawPoints.getValue(s.id)
            } else {
                val base = rawPoints.getValue(cluster.first().id)
                val stepAngle = (2.0 * Math.PI) / cluster.size
                val radiusDeg = 0.45
                cluster.forEachIndexed { idx, s ->
                    val angle = idx * stepAngle
                    val lat = (base.lat + sin(angle) * radiusDeg).coerceIn(-75.0, 78.0)
                    val lng = (base.lng + cos(angle) * radiusDeg * 1.25).coerceIn(-178.0, 178.0)
                    result[s.id] = GeoPoint(lat = lat, lng = lng)
                }
            }
        }
        return result
    }

    fun resolveSingle(countryCode: String?, region: String?, serverId: String? = null): GeoPoint {
        val hint = "${region.orEmpty()} ${serverId.orEmpty()}".lowercase(Locale.US)
        for ((keyword, point) in CITY_HINTS) {
            if (hint.contains(keyword)) return point
        }
        val upper = countryCode?.trim()?.uppercase(Locale.US).orEmpty()
        return COUNTRY_COORDS[upper] ?: GeoPoint(lat = 35.6762, lng = 139.6503)
    }

    private val CITY_HINTS: List<Pair<String, GeoPoint>> = listOf(
        "tokyo" to GeoPoint(35.6762, 139.6503),
        "osaka" to GeoPoint(34.6937, 135.5023),
        "seoul" to GeoPoint(37.5665, 126.9780),
        "singapore" to GeoPoint(1.3521, 103.8198),
        "hong kong" to GeoPoint(22.3193, 114.1694),
        "hongkong" to GeoPoint(22.3193, 114.1694),
        "taipei" to GeoPoint(25.0330, 121.5654),
        "sydney" to GeoPoint(-33.8688, 151.2093),
        "melbourne" to GeoPoint(-37.8136, 144.9631),
        "perth" to GeoPoint(-31.9505, 115.8605),
        "auckland" to GeoPoint(-36.8485, 174.7633),
        "mumbai" to GeoPoint(19.0760, 72.8777),
        "bangalore" to GeoPoint(12.9716, 77.5946),
        "delhi" to GeoPoint(28.6139, 77.2090),
        "dubai" to GeoPoint(25.2048, 55.2708),
        "frankfurt" to GeoPoint(50.1109, 8.6821),
        "berlin" to GeoPoint(52.5200, 13.4050),
        "munich" to GeoPoint(48.1351, 11.5820),
        "amsterdam" to GeoPoint(52.3676, 4.9041),
        "london" to GeoPoint(51.5072, -0.1276),
        "manchester" to GeoPoint(53.4808, -2.2426),
        "paris" to GeoPoint(48.8566, 2.3522),
        "marseille" to GeoPoint(43.2965, 5.3698),
        "zurich" to GeoPoint(47.3769, 8.5417),
        "geneva" to GeoPoint(46.2044, 6.1432),
        "stockholm" to GeoPoint(59.3293, 18.0686),
        "oslo" to GeoPoint(59.9139, 10.7522),
        "helsinki" to GeoPoint(60.1699, 24.9384),
        "copenhagen" to GeoPoint(55.6761, 12.5683),
        "dublin" to GeoPoint(53.3498, -6.2603),
        "madrid" to GeoPoint(40.4168, -3.7038),
        "barcelona" to GeoPoint(41.3874, 2.1686),
        "milan" to GeoPoint(45.4642, 9.1900),
        "rome" to GeoPoint(41.9028, 12.4964),
        "vienna" to GeoPoint(48.2082, 16.3738),
        "warsaw" to GeoPoint(52.2297, 21.0122),
        "prague" to GeoPoint(50.0755, 14.4378),
        "bucharest" to GeoPoint(44.4268, 26.1025),
        "istanbul" to GeoPoint(41.0082, 28.9784),
        "brussels" to GeoPoint(50.8503, 4.3517),
        "lisbon" to GeoPoint(38.7223, -9.1393),
        "new york" to GeoPoint(40.7128, -74.0060),
        "newyork" to GeoPoint(40.7128, -74.0060),
        "nyc" to GeoPoint(40.7128, -74.0060),
        "newark" to GeoPoint(40.7357, -74.1724),
        "ashburn" to GeoPoint(39.0438, -77.4874),
        "virginia" to GeoPoint(38.9517, -77.4481),
        "miami" to GeoPoint(25.7617, -80.1918),
        "atlanta" to GeoPoint(33.7490, -84.3880),
        "chicago" to GeoPoint(41.8781, -87.6298),
        "dallas" to GeoPoint(32.7767, -96.7970),
        "denver" to GeoPoint(39.7392, -104.9903),
        "seattle" to GeoPoint(47.6062, -122.3321),
        "san jose" to GeoPoint(37.3382, -121.8863),
        "san francisco" to GeoPoint(37.7749, -122.4194),
        "los angeles" to GeoPoint(34.0522, -118.2437),
        "lax" to GeoPoint(34.0522, -118.2437),
        "us-east" to GeoPoint(39.0438, -77.4874),
        "us-west" to GeoPoint(37.3382, -121.8863),
        "us-central" to GeoPoint(32.7767, -96.7970),
        "toronto" to GeoPoint(43.6532, -79.3832),
        "montreal" to GeoPoint(45.5017, -73.5673),
        "vancouver" to GeoPoint(49.2827, -123.1207),
        "sao paulo" to GeoPoint(-23.5505, -46.6333),
        "saopaulo" to GeoPoint(-23.5505, -46.6333),
        "buenos aires" to GeoPoint(-34.6037, -58.3816),
        "santiago" to GeoPoint(-33.4489, -70.6693),
        "bogota" to GeoPoint(4.7110, -74.0721),
        "mexico" to GeoPoint(19.4326, -99.1332),
        "johannesburg" to GeoPoint(-26.2041, 28.0473),
        "cairo" to GeoPoint(30.0444, 31.2357),
        "riyadh" to GeoPoint(24.7136, 46.6753),
        "eu-central" to GeoPoint(50.1109, 8.6821),
        "eu-west" to GeoPoint(52.3676, 4.9041),
        "eu-north" to GeoPoint(59.3293, 18.0686),
        "ap-northeast" to GeoPoint(35.6762, 139.6503),
        "ap-southeast" to GeoPoint(1.3521, 103.8198),
        "ap-south" to GeoPoint(19.0760, 72.8777),
    )

    private val COUNTRY_COORDS: Map<String, GeoPoint> = mapOf(
        "JP" to GeoPoint(35.6762, 139.6503),
        "US" to GeoPoint(39.8283, -98.5795),
        "CA" to GeoPoint(45.4215, -75.6972),
        "GB" to GeoPoint(51.5072, -0.1276),
        "UK" to GeoPoint(51.5072, -0.1276),
        "DE" to GeoPoint(50.1109, 8.6821),
        "NL" to GeoPoint(52.3676, 4.9041),
        "FR" to GeoPoint(48.8566, 2.3522),
        "CH" to GeoPoint(47.3769, 8.5417),
        "SE" to GeoPoint(59.3293, 18.0686),
        "NO" to GeoPoint(59.9139, 10.7522),
        "FI" to GeoPoint(60.1699, 24.9384),
        "DK" to GeoPoint(55.6761, 12.5683),
        "IE" to GeoPoint(53.3498, -6.2603),
        "ES" to GeoPoint(40.4168, -3.7038),
        "PT" to GeoPoint(38.7223, -9.1393),
        "IT" to GeoPoint(45.4642, 9.1900),
        "AT" to GeoPoint(48.2082, 16.3738),
        "BE" to GeoPoint(50.8503, 4.3517),
        "PL" to GeoPoint(52.2297, 21.0122),
        "CZ" to GeoPoint(50.0755, 14.4378),
        "RO" to GeoPoint(44.4268, 26.1025),
        "BG" to GeoPoint(42.6977, 23.3219),
        "GR" to GeoPoint(37.9838, 23.7275),
        "HU" to GeoPoint(47.4979, 19.0402),
        "TR" to GeoPoint(41.0082, 28.9784),
        "UA" to GeoPoint(50.4501, 30.5234),
        "IS" to GeoPoint(64.1466, -21.9426),
        "LU" to GeoPoint(49.6116, 6.1319),
        "SG" to GeoPoint(1.3521, 103.8198),
        "KR" to GeoPoint(37.5665, 126.9780),
        "HK" to GeoPoint(22.3193, 114.1694),
        "TW" to GeoPoint(25.0330, 121.5654),
        "AU" to GeoPoint(-33.8688, 151.2093),
        "NZ" to GeoPoint(-36.8485, 174.7633),
        "IN" to GeoPoint(19.0760, 72.8777),
        "MY" to GeoPoint(3.1390, 101.6869),
        "TH" to GeoPoint(13.7563, 100.5018),
        "VN" to GeoPoint(10.8231, 106.6297),
        "ID" to GeoPoint(-6.2088, 106.8456),
        "PH" to GeoPoint(14.5995, 120.9842),
        "AE" to GeoPoint(25.2048, 55.2708),
        "SA" to GeoPoint(24.7136, 46.6753),
        "QA" to GeoPoint(25.2854, 51.5310),
        "IL" to GeoPoint(32.0853, 34.7818),
        "EG" to GeoPoint(30.0444, 31.2357),
        "ZA" to GeoPoint(-26.2041, 28.0473),
        "NG" to GeoPoint(6.5244, 3.3792),
        "KE" to GeoPoint(-1.2921, 36.8219),
        "MA" to GeoPoint(33.5731, -7.5898),
        "BR" to GeoPoint(-23.5505, -46.6333),
        "AR" to GeoPoint(-34.6037, -58.3816),
        "CL" to GeoPoint(-33.4489, -70.6693),
        "CO" to GeoPoint(4.7110, -74.0721),
        "MX" to GeoPoint(19.4326, -99.1332),
        "PE" to GeoPoint(-12.0464, -77.0428),
        "CR" to GeoPoint(9.9281, -84.0907),
        "PA" to GeoPoint(8.9824, -79.5199),
        "RU" to GeoPoint(55.7558, 37.6173),
        "CN" to GeoPoint(31.2304, 121.4737),
        "ZZ" to GeoPoint(35.6762, 139.6503),
    )
}
