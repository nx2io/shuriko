package dev.shuriko.vpn.protocol

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.buildJsonArray
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull
import kotlinx.serialization.json.put

/**
 * Unified node-agent response from `POST /v1/session` or `POST /v1/session/resume`.
 * Sensitive fields (privateKey, uuid, auth, sessionSecret) must never be logged.
 */
sealed class SessionAssignment {
    abstract val protocol: VpnProtocol
    abstract val endpoint: String
    abstract val expiresAtSeconds: Long
    abstract val sessionSecret: String?

    data class WireGuard(
        val address: String,
        val dns: String,
        val serverPublicKey: String,
        override val endpoint: String,
        val allowedIps: List<String>,
        val persistentKeepalive: Int,
        override val expiresAtSeconds: Long,
        override val sessionSecret: String?,
    ) : SessionAssignment() {
        override val protocol: VpnProtocol = VpnProtocol.WIREGUARD
    }

    data class Vless(
        val uuid: String,
        val flow: String,
        override val endpoint: String,
        val sni: String,
        val realityPublicKey: String,
        val shortId: String,
        val fingerprint: String,
        override val expiresAtSeconds: Long,
        override val sessionSecret: String?,
    ) : SessionAssignment() {
        override val protocol: VpnProtocol = VpnProtocol.VLESS
    }

    data class Hysteria2(
        override val endpoint: String,
        val auth: String,
        val sni: String,
        val obfs: String,
        val certMode: String,
        val certPinSha256: String?,
        override val expiresAtSeconds: Long,
        override val sessionSecret: String?,
    ) : SessionAssignment() {
        override val protocol: VpnProtocol = VpnProtocol.HYSTERIA2
    }
}

/**
 * Parses node-agent session responses and builds sanitized `clients/engine` JSON configs.
 */
object ProtocolConfigBuilder {
    private val json = Json { ignoreUnknownKeys = true }

    fun parseSessionAssignment(rawJson: String): SessionAssignment {
        val obj: JsonObject = json.parseToJsonElement(rawJson).jsonObject
        val proto = VpnProtocol.fromWireName(obj["protocol"]?.jsonPrimitive?.contentOrNull)
            ?: VpnProtocol.WIREGUARD
        val expiresAt = obj["expiresAt"]?.jsonPrimitive?.longOrNull ?: 0L
        val sessionSecret = obj["sessionSecret"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() }

        return when (proto) {
            VpnProtocol.WIREGUARD -> {
                val allowed = (obj["allowedIps"] as? JsonArray)
                    ?.mapNotNull { it.jsonPrimitive.contentOrNull }
                    ?.filter { it.isNotBlank() }
                    ?.ifEmpty { listOf("0.0.0.0/0", "::/0") }
                    ?: listOf("0.0.0.0/0", "::/0")
                SessionAssignment.WireGuard(
                    address = obj["address"]?.jsonPrimitive?.contentOrNull ?: error("missing address"),
                    dns = obj["dns"]?.jsonPrimitive?.contentOrNull ?: "1.1.1.1",
                    serverPublicKey = obj["serverPublicKey"]?.jsonPrimitive?.contentOrNull
                        ?: error("missing serverPublicKey"),
                    endpoint = obj["endpoint"]?.jsonPrimitive?.contentOrNull ?: error("missing endpoint"),
                    allowedIps = allowed,
                    persistentKeepalive = obj["persistentKeepalive"]?.jsonPrimitive?.intOrNull ?: 25,
                    expiresAtSeconds = expiresAt,
                    sessionSecret = sessionSecret,
                )
            }

            VpnProtocol.VLESS -> SessionAssignment.Vless(
                uuid = obj["uuid"]?.jsonPrimitive?.contentOrNull ?: error("missing vless uuid"),
                flow = obj["flow"]?.jsonPrimitive?.contentOrNull ?: "xtls-rprx-vision",
                endpoint = obj["endpoint"]?.jsonPrimitive?.contentOrNull ?: error("missing vless endpoint"),
                sni = obj["sni"]?.jsonPrimitive?.contentOrNull ?: error("missing vless sni"),
                realityPublicKey = obj["realityPublicKey"]?.jsonPrimitive?.contentOrNull
                    ?: error("missing realityPublicKey"),
                shortId = obj["shortId"]?.jsonPrimitive?.contentOrNull ?: "",
                fingerprint = obj["fingerprint"]?.jsonPrimitive?.contentOrNull ?: "chrome",
                expiresAtSeconds = expiresAt,
                sessionSecret = sessionSecret,
            )

            VpnProtocol.HYSTERIA2 -> SessionAssignment.Hysteria2(
                endpoint = obj["endpoint"]?.jsonPrimitive?.contentOrNull ?: error("missing hysteria2 endpoint"),
                auth = obj["auth"]?.jsonPrimitive?.contentOrNull ?: error("missing hysteria2 auth"),
                sni = obj["sni"]?.jsonPrimitive?.contentOrNull ?: error("missing hysteria2 sni"),
                obfs = obj["obfs"]?.jsonPrimitive?.contentOrNull ?: "none",
                certMode = obj["certMode"]?.jsonPrimitive?.contentOrNull ?: "acme",
                certPinSha256 = obj["certPinSha256"]?.jsonPrimitive?.contentOrNull?.takeIf { it.isNotBlank() },
                expiresAtSeconds = expiresAt,
                sessionSecret = sessionSecret,
            )
        }
    }

    /**
     * Builds the narrow JSON payload accepted by `clients/engine` `Start()` and `Switch()`.
     */
    fun buildEngineStartConfigJson(
        assignment: SessionAssignment,
        tunFd: Int,
        tunName: String = "shuriko0",
        wgPrivateKey: String? = null,
        dnsServers: List<String> = listOf("1.1.1.1", "1.0.0.1"),
        mtu: Int = 1280,
        mobileMemoryMode: Boolean = false,
    ): String {
        val localAddress = when (assignment) {
            is SessionAssignment.WireGuard -> assignment.address
            else -> "10.0.0.2/32"
        }
        val effectiveDns = when (assignment) {
            is SessionAssignment.WireGuard -> assignment.dns.split(',').map { it.trim() }.filter { it.isNotEmpty() }
                .ifEmpty { dnsServers }
            else -> dnsServers
        }
        return buildJsonObject {
            put("protocol", assignment.protocol.wireName)
            put("tun_fd", tunFd)
            if (tunName.isNotBlank()) put("tun_name", tunName)
            put("local_address", localAddress)
            put("dns", buildJsonArray { effectiveDns.forEach { add(kotlinx.serialization.json.JsonPrimitive(it)) } })
            put("mtu", mtu)
            put("mobile_memory_mode", mobileMemoryMode)

            when (assignment) {
                is SessionAssignment.WireGuard -> {
                    val priv = wgPrivateKey?.takeIf { it.isNotBlank() }
                        ?: error("WireGuard engine config requires ephemeral wgPrivateKey")
                    put(
                        "wireguard",
                        buildJsonObject {
                            put("private_key", priv)
                            put("peer_public_key", assignment.serverPublicKey)
                            put("endpoint", assignment.endpoint)
                            put(
                                "allowed_ips",
                                buildJsonArray {
                                    assignment.allowedIps.forEach {
                                        add(kotlinx.serialization.json.JsonPrimitive(it))
                                    }
                                },
                            )
                            put("keepalive_seconds", assignment.persistentKeepalive)
                        },
                    )
                }

                is SessionAssignment.Vless -> {
                    put(
                        "vless",
                        buildJsonObject {
                            put("server_address", assignment.endpoint)
                            put("uuid", assignment.uuid)
                            put("flow", assignment.flow)
                            put("server_name", assignment.sni)
                            put("public_key", assignment.realityPublicKey)
                            put("short_id", assignment.shortId)
                            put("fingerprint", assignment.fingerprint)
                        },
                    )
                }

                is SessionAssignment.Hysteria2 -> {
                    put(
                        "hysteria2",
                        buildJsonObject {
                            put("server_address", assignment.endpoint)
                            put("auth", assignment.auth)
                            put("server_name", assignment.sni)
                            assignment.certPinSha256?.let { put("cert_pin_sha256", it) }
                        },
                    )
                }
            }
        }.toString()
    }
}
