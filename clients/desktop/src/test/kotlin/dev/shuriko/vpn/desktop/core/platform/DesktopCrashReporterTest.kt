package dev.shuriko.vpn.desktop.core.platform

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class DesktopCrashReporterTest {
    private val dsn = "https://${"ab".repeat(18)}@api.example.com/sentry/1"
    private val sent = mutableListOf<Pair<String, String>>()

    private fun reporter(dsn: String? = this.dsn, enabled: () -> Boolean = { true }) = DesktopCrashReporter(
        dsn = dsn,
        appVersion = "2.0.0",
        osName = "Linux",
        isEnabled = enabled,
        send = { endpoint, _, body -> synchronized(sent) { sent += endpoint to body } },
    )

    @Test
    fun staysOffWithoutADsn() {
        for (value in listOf(null, "", "nope", dsn.replace("https", "http"), "https://short@api.example.com/sentry/1")) {
            assertNull(reporter(dsn = value).report(IllegalStateException("x")))
        }
        assertTrue(sent.isEmpty())
    }

    @Test
    fun followsTheSettingAtTheMomentOfTheCrash() {
        var enabled = false
        val reporter = reporter(enabled = { enabled })
        val error = IllegalStateException("x")
        assertNull(reporter.report(error))
        enabled = true
        reporter.report(error)?.join()
        enabled = false
        assertNull(reporter.report(IllegalArgumentException("y")))
        assertEquals(1, sent.size)
    }

    @Test
    fun sendsClassesAndFramesButNoMessages() {
        val cause = java.io.IOException("could not reach 203.0.113.77 for person@example.com")
        reporter().report(IllegalStateException("token secret-value in /home/someone", cause))?.join()

        val (endpoint, body) = sent.single()
        assertEquals("https://api.example.com/sentry/api/1/envelope/", endpoint)
        for (secret in listOf("203.0.113.77", "person@", "secret-value", "someone", "could not reach")) {
            assertFalse(body.contains(secret), secret)
        }
        val event = Json.parseToJsonElement(body.lines()[2]).jsonObject
        assertEquals(
            setOf("event_id", "timestamp", "platform", "level", "release", "tags", "exception"),
            event.keys,
        )
        val values = event.getValue("exception").jsonObject.getValue("values").jsonArray
        assertEquals(
            listOf("java.io.IOException", "java.lang.IllegalStateException"),
            values.map { it.jsonObject.getValue("type").jsonPrimitive.content },
        )
        assertTrue(body.contains("DesktopCrashReporterTest.kt"))
    }

    @Test
    fun sendsTheSameCrashOnce() {
        val reporter = reporter()
        val error = IllegalStateException("x")
        reporter.report(error)?.join()
        assertNull(reporter.report(error))
        assertEquals(1, sent.size)
    }
}
