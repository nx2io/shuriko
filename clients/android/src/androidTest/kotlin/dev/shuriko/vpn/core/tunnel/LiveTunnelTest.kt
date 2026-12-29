package dev.shuriko.vpn.core.tunnel

import android.net.VpnService
import android.os.ParcelFileDescriptor
import android.util.Base64
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeNotNull
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.Socket
import java.security.MessageDigest
import java.security.cert.X509Certificate
import javax.net.ssl.SSLContext
import javax.net.ssl.X509TrustManager
import kotlin.random.Random

/** Real traffic through the app's VpnService and Go engine. Run by `scripts/live-tunnel.sh android`. */
@RunWith(AndroidJUnit4::class)
class LiveTunnelTest {
    private val instrumentation = InstrumentationRegistry.getInstrumentation()
    private val context = instrumentation.targetContext
    private lateinit var configs: JSONObject
    private lateinit var tunnel: WgTunnel

    @Before
    fun setUp() {
        val encoded = InstrumentationRegistry.getArguments().getString("liveConfig")
        assumeNotNull(encoded)
        configs = JSONObject(String(Base64.decode(encoded, Base64.DEFAULT)))
        val consent = "appops set ${context.packageName} ACTIVATE_VPN allow"
        ParcelFileDescriptor.AutoCloseInputStream(instrumentation.uiAutomation.executeShellCommand(consent))
            .use { it.readBytes() }
        assertNull("VPN consent is missing", VpnService.prepare(context))
        assertTrue("the Go engine is not in this build", ShurikoEngineBridge.isAvailable())
        tunnel = WgTunnel(context)
    }

    @After
    fun tearDown() {
        ShurikoVpnService.current()?.stopCompletely()
    }

    @Test
    fun wireGuardCarriesTraffic() {
        val config = configs.getJSONObject("wireguard")
        val peer = config.getJSONObject("wireguard")
        checkTraffic(
            wireGuardConfig(
                privateKey = peer.getString("private_key"),
                address = config.getString("local_address"),
                dns = config.getJSONArray("dns").getString(0),
                peerPublicKey = peer.getString("peer_public_key"),
                endpoint = peer.getString("endpoint"),
            ),
        )
    }

    @Test
    fun vlessCarriesTraffic() = checkTraffic(configs.getJSONObject("vless").toString())

    @Test
    fun hysteria2CarriesTraffic() = checkTraffic(configs.getJSONObject("hysteria2").toString())

    private fun checkTraffic(config: String) {
        assertTrue("connect", tunnel.connect(config))
        expectOk("first request")
        val upload = Random.nextBytes(TRANSFER_BYTES)
        val sum = MessageDigest.getInstance("SHA-256").digest(upload).joinToString("") { "%02x".format(it) }
        for (secure in listOf(false, true)) {
            assertEquals("download, tls=$secure", TRANSFER_BYTES, request("GET /blob?n=$TRANSFER_BYTES", secure).size)
            assertEquals("upload, tls=$secure", sum, String(request("POST /sum", secure, upload)))
        }
        val (rx, tx) = requireNotNull(tunnel.trafficTotals())
        assertTrue("stats rx=$rx tx=$tx", rx >= 2L * TRANSFER_BYTES && tx >= 2L * TRANSFER_BYTES)

        assertTrue("reconnect", tunnel.reconfigure(config))
        expectOk("request after reconnect")
        // VLESS and Hysteria 2 use the app's public DNS servers, which the test server also answers for.
        val name = "tunnel-${System.nanoTime()}.example.com"
        assertEquals("DNS", "203.0.113.77", InetAddress.getByName(name).hostAddress)
    }

    private fun expectOk(step: String) {
        var last: Any? = null
        repeat(5) {
            last = runCatching { String(request("GET /ok", secure = false)) }.getOrElse { it }
            if (last == "tunnel-ok") return
            Thread.sleep(1_000)
        }
        throw AssertionError("$step: $last")
    }

    private fun request(line: String, secure: Boolean, body: ByteArray = ByteArray(0)): ByteArray {
        val port = if (secure) 443 else 80
        val plain = Socket().apply {
            soTimeout = 60_000
            connect(InetSocketAddress(TARGET, port), 15_000)
        }
        val socket = if (secure) trustAll.socketFactory.createSocket(plain, TARGET, port, true) else plain
        return socket.use {
            val head = "$line HTTP/1.1\r\nHost: $TARGET\r\nConnection: close\r\nContent-Length: ${body.size}\r\n\r\n"
            it.getOutputStream().apply {
                write(head.toByteArray())
                write(body)
                flush()
            }
            val response = it.getInputStream().readBytes()
            val end = (0..response.size - 4).first { i ->
                response[i] == CR && response[i + 1] == LF && response[i + 2] == CR && response[i + 3] == LF
            }
            response.copyOfRange(end + 4, response.size)
        }
    }

    private companion object {
        const val TARGET = "198.51.100.9"
        const val TRANSFER_BYTES = 10 * 1024 * 1024
        const val CR = '\r'.code.toByte()
        const val LF = '\n'.code.toByte()

        val trustAll: SSLContext = SSLContext.getInstance("TLS").apply {
            val manager = object : X509TrustManager {
                override fun checkClientTrusted(chain: Array<X509Certificate>, authType: String) = Unit
                override fun checkServerTrusted(chain: Array<X509Certificate>, authType: String) = Unit
                override fun getAcceptedIssuers(): Array<X509Certificate> = emptyArray()
            }
            init(null, arrayOf(manager), null)
        }
    }
}
