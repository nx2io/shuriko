package dev.shuriko.vpn.core.json

import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonObject
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFailsWith
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

class JsonHelpersTest {

    @Test
    fun parsesValidJsonObjectAndReadsOptionalAndRequiredFields() {
        val obj = parseJsonObject(
            """
            {
              "name": "shuriko",
              "empty": "",
              "nullVal": null,
              "count": 42,
              "big": 9000000000,
              "flag": true,
              "nested": {"k": "v"},
              "items": ["a", "b"]
            }
            """.trimIndent(),
        )

        assertEquals("shuriko", obj.reqString("name"))
        assertEquals("shuriko", obj.optString("name", "fallback"))
        assertEquals("fallback", obj.optString("missing", "fallback"))
        assertEquals("fallback", obj.optString("nullVal", "fallback"))
        assertEquals("", obj.optString("empty", "fallback"))

        assertEquals(9_000_000_000L, obj.reqLong("big"))
        assertEquals(9_000_000_000L, obj.optLong("big", -1L))
        assertEquals(-1L, obj.optLong("missing", -1L))
        assertEquals(-1L, obj.optLong("nullVal", -1L))
        assertEquals(-1L, obj.optLong("name", -1L))

        assertEquals(42, obj.optInt("count", -1))
        assertEquals(-1, obj.optInt("missing", -1))
        assertEquals(-1, obj.optInt("nullVal", -1))
        assertEquals(-1, obj.optInt("name", -1))

        assertTrue(obj.optBoolean("flag", false))
        assertFalse(obj.optBoolean("missing", false))
        assertTrue(obj.optBoolean("nullVal", true))

        val nested: JsonObject? = obj.optJsonObject("nested")
        assertEquals("v", nested?.reqString("k"))
        assertNull(obj.optJsonObject("missing"))
        assertNull(obj.optJsonObject("name"))

        val items: JsonArray? = obj.optJsonArray("items")
        assertEquals(2, items?.size)
        assertEquals(2, obj.reqJsonArray("items").size)
        assertNull(obj.optJsonArray("missing"))
    }

    @Test
    fun throwsIllegalArgumentForMissingOrInvalidRequiredFields() {
        val obj = parseJsonObject("""{"nullVal":null,"text":"not-a-num"}""")
        assertFailsWith<IllegalArgumentException> { obj.reqString("missing") }
        assertFailsWith<IllegalArgumentException> { obj.reqString("nullVal") }
        assertFailsWith<IllegalArgumentException> { obj.reqLong("missing") }
        assertFailsWith<IllegalArgumentException> { obj.reqLong("text") }
        assertFailsWith<IllegalArgumentException> { obj.reqJsonArray("missing") }
    }
}
