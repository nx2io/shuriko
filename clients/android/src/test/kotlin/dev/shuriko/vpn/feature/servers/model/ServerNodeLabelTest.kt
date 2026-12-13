package dev.shuriko.vpn.feature.servers.model

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.jsonObject

class ServerNodeLabelTest {
    @Test
    fun labelReplacesTheNodeIdAndFallsBackWhenMissing() {
        val named = ServerNode.fromJson(
            Json.parseToJsonElement(
                """{"id":"us-dal-01","label":"No-Log","region":"us-central","country":"US"}""",
            ).jsonObject,
        )
        assertEquals("No-Log", named.displayName)
        assertEquals("Us-central · No-Log", named.locationDetail)
        assertEquals("No-Log", named.copy(region = "local").locationDetail)
        assertEquals("No-Log", named.toHomeServer().copy(region = "us-central").locationDetail.substringAfter(" · "))

        val unlabeled = named.copy(label = "")
        assertEquals("us-dal-01", unlabeled.displayName)
        assertEquals("Us-central · us-dal-01", unlabeled.locationDetail)
    }
}
