package dev.shuriko.vpn.desktop.core.network

import dev.shuriko.vpn.connect.BillingInterval
import dev.shuriko.vpn.desktop.testutil.DesktopTestFixtures
import dev.shuriko.vpn.desktop.testutil.FakeDesktopSystemBridge
import dev.shuriko.vpn.desktop.testutil.LocalFakeControlServer
import java.util.concurrent.CopyOnWriteArrayList
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNotNull
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopBillingApiTest {

    @Test
    fun checkoutSessionSanitizesPackageIdAndRejectsInsecureUrls() {
        val checkoutBodies = CopyOnWriteArrayList<String>()
        var nextCheckoutUrl = "https://pay.rev.cat/shuriko/abc"
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/billing/web/checkout") { ex ->
                checkoutBodies += ex.requestBody.bufferedReader().readText()
                200 to """{"sessionId":"rcw_1","checkoutUrl":"$nextCheckoutUrl","provider":"revenuecat_web"}"""
            }
            srv.start()

            val bridge = FakeDesktopSystemBridge()
            val settings = DesktopTestFixtures.createSettingsStore().apply { sessionToken = "sess" }
            val api = DesktopBillingApi(DesktopHttpClient(srv.baseUrl, settings), settings, bridge)

            // Unsafe packageId with quotes/spaces is stripped
            val s1 = api.launchWebCheckout(BillingInterval.YEARLY, packageId = "bad\"pkg")
            assertNotNull(s1)
            assertFalse(checkoutBodies.last().contains("packageId"))
            assertEquals(listOf("https://pay.rev.cat/shuriko/abc"), bridge.openedUrls)

            // Safe packageId is preserved
            val s2 = api.fetchWebCheckoutSession(BillingInterval.MONTHLY, packageId = "\$rc_monthly")
            assertNotNull(s2)
            assertTrue(checkoutBodies.last().contains(""""packageId":"${'$'}rc_monthly""""))

            // Non-HTTPS checkoutUrl is rejected
            nextCheckoutUrl = "http://insecure.example/pay"
            assertNull(api.fetchWebCheckoutSession(BillingInterval.YEARLY))

            // Non-HTTPS portal URLs are rejected
            assertFalse(api.openManagementPortal("http://insecure.example/portal"))
            assertFalse(api.openManagementPortal("javascript:alert(1)"))
            assertTrue(api.openManagementPortal("https://billing.revenuecat.com/portal/xyz"))
        }
    }

    @Test
    fun statusSyncIsReadOnlyWhileVerifyMergesSyncWithStatusAndQuotaReportsOrFetches() {
        var syncStatus = 502
        var syncPlan = "paid"
        val paths = CopyOnWriteArrayList<String>()
        LocalFakeControlServer().use { srv ->
            srv.handle("/v1/billing/revenuecat/sync") {
                paths += "/v1/billing/revenuecat/sync"
                syncStatus to if (syncStatus == 200) {
                    """{"plan":"$syncPlan","accessExpiresAt":1900000000000,"managementUrl":"https://billing.revenuecat.com/p/1"}"""
                } else {
                    """{"error":"rc_down"}"""
                }
            }
            srv.handle("/v1/billing/status") {
                paths += "/v1/billing/status"
                // The control plane already granted paid access (direct/support grant with no
                // live store subscription); passive startup must recognize it.
                200 to """{"plan":"paid","accessExpiresAt":1950000000000,"billingAccountToken":"bat_1","quota":{"month":"2026-10","usedBytes":1024,"limitBytes":5368709120,"remainingBytes":5368708096,"resetsAt":1800000000000,"exceeded":false}}"""
            }
            srv.handle("/v1/quota") { ex ->
                paths += "${ex.requestMethod} ${ex.requestURI.path}"
                200 to """{"month":"2026-10","usedBytes":4096,"limitBytes":5368709120,"remainingBytes":5368705024,"resetsAt":1800000000000,"exceeded":false}"""
            }
            srv.start()

            val settings = DesktopTestFixtures.createSettingsStore().apply { sessionToken = "sess" }
            val api = DesktopBillingApi(DesktopHttpClient(srv.baseUrl, settings), settings, FakeDesktopSystemBridge())

            // verifyWebSubscription fails when sync fails
            assertNull(api.verifyWebSubscription())

            // Passive fetchBillingStatus is read-only: it only reads /v1/billing/status and
            // never posts the mutating revenuecat sync endpoint.
            paths.clear()
            val status = api.fetchBillingStatus()
            assertEquals("paid", status?.plan)
            assertEquals(1950000000000L, status?.accessExpiresAtMs)
            assertEquals("bat_1", status?.billingAccountToken)
            assertEquals(1024L, status?.quota?.usedBytes)
            assertEquals("paid", settings.plan)
            assertEquals(listOf("/v1/billing/status"), paths)

            // When sync succeeds, verifyWebSubscription merges quota from status
            syncStatus = 200
            val verified = api.verifyWebSubscription()
            assertEquals("paid", verified?.plan)
            assertEquals("paid", settings.plan)
            assertEquals("https://billing.revenuecat.com/p/1", verified?.managementUrl)
            assertEquals(1024L, verified?.quota?.usedBytes)

            // Even when RevenueCat reports no subscription, a paid status snapshot keeps
            // the recognized entitlement instead of downgrading the desktop app to free.
            syncPlan = "free"
            val preserved = api.verifyWebSubscription()
            assertEquals("paid", preserved?.plan)
            assertEquals("paid", settings.plan)

            // Zero delta reports via GET /v1/quota; positive delta POSTs /v1/quota/report
            assertEquals(4096L, api.reportQuotaUsage(0L)?.usedBytes)
            assertEquals("GET /v1/quota", paths.last())
            assertEquals(4096L, api.reportQuotaUsage(512L)?.usedBytes)
            assertEquals("POST /v1/quota/report", paths.last())
        }
    }
}
