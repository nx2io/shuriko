package dev.shuriko.vpn.feature.servers.data

import dev.shuriko.vpn.testutil.AndroidTestFixtures.sampleAndroidServerNode
import dev.shuriko.vpn.testutil.FakeControlApiServer
import kotlinx.coroutines.runBlocking
import java.net.InetAddress
import java.net.ServerSocket
import java.util.Locale
import java.util.concurrent.atomic.AtomicBoolean
import java.util.concurrent.atomic.AtomicInteger
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNotNull
import kotlin.test.assertTrue

class ServersRepositoryTest {

    @Test
    fun fetchServersParsesNodesPreservesExistingPingsAndRetriesOnceOn401() = runBlocking {
        val calls = AtomicInteger(0)
        FakeControlApiServer { req ->
            assertEquals("/v1/servers", req.path)
            assertEquals("includeMultiProtocol=true", req.query)
            if (calls.incrementAndGet() == 1) {
                401 to """{"error":"expired"}"""
            } else {
                200 to """
                    {
                      "servers": [
                        {"id":"us-dal-01","label":"Dallas","region":"us-central","country":"US","endpoint":"198.51.100.10:51820","publicKey":"pk1","load":15,"freeTier":true,"agentUrl":"https://dal.invalid:3001"},
                        {"id":"de-fra-01","label":"Frankfurt","region":"eu-central","country":"DE","endpoint":"198.51.100.11:51820","publicKey":"pk2","load":50,"freeTier":false,"agentUrl":"https://fra.invalid:3001"}
                      ]
                    }
                """.trimIndent()
            }
        }.use { server ->
            val repo = ServersRepository(server.createControlApi())
            val existing = listOf(sampleAndroidServerNode(id = "us-dal-01", pingMs = 33))
            var retried = false
            val result = repo.fetchServers(existing) {
                retried = true
                true
            }
            assertTrue(retried)
            assertTrue(result is FetchServersResult.Success)
            assertEquals(2, result.servers.size)
            assertEquals(33, result.servers.first { it.id == "us-dal-01" }.pingMs)
        }
    }

    @Test
    fun measurePingsResolveOptimalServerAndFormatServerLabelWorkCorrectly() = runBlocking {
        val running = AtomicBoolean(true)
        val listener = ServerSocket(0, 8, InetAddress.getByName("127.0.0.1"))
        val acceptThread = Thread {
            while (running.get()) {
                runCatching { listener.accept().close() }
            }
        }.apply {
            isDaemon = true
            start()
        }

        try {
            FakeControlApiServer { 200 to "{}" }.use { apiServer ->
                val repo = ServersRepository(apiServer.createControlApi())
                val liveNode = sampleAndroidServerNode(
                    id = "local-1",
                    label = "Dallas",
                    region = "Texas",
                    country = "US",
                    endpoint = "127.0.0.1:${listener.localPort}",
                    agentUrl = "http://127.0.0.1:${listener.localPort}",
                    pingMs = null,
                    load = 10,
                    freeTier = true,
                )
                val paidNode = sampleAndroidServerNode(
                    id = "paid-1",
                    label = "Tokyo",
                    region = "Japan",
                    country = "JP",
                    load = 5,
                    pingMs = 5,
                    freeTier = false,
                )

                val singlePing = repo.measureServerPing(liveNode)
                assertNotNull(singlePing)
                assertTrue(singlePing >= 1)

                val allPings = repo.measureAllPings(listOf(liveNode))
                assertNotNull(allPings["local-1"])

                assertEquals("local-1", repo.resolveOptimalServer(listOf(liveNode, paidNode), "free")?.id)
                assertEquals("paid-1", repo.resolveOptimalServer(listOf(liveNode, paidNode), "paid")?.id)

                assertEquals("Texas, United States", repo.formatServerLabel(liveNode, Locale.US, "Local Relay"))
                assertEquals("Japan", repo.formatServerLabel(paidNode, Locale.US, "Local Relay"))
            }
        } finally {
            running.set(false)
            runCatching { listener.close() }
            acceptThread.join(1_000L)
        }
    }
}
