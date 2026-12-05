// SPDX-License-Identifier: AGPL-3.0-only
package dev.shuriko.vpn.core.json

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.longOrNull

internal fun parseJsonObject(raw: String): JsonObject =
    Json.parseToJsonElement(raw).jsonObject

internal fun JsonObject.reqString(key: String): String {
    val el = this[key] ?: throw IllegalArgumentException("Missing key '$key'")
    if (el is JsonNull) throw IllegalArgumentException("Null key '$key'")
    return el.jsonPrimitive.content
}

internal fun JsonObject.optString(key: String, default: String = ""): String {
    val el = this[key] ?: return default
    if (el is JsonNull) return default
    return (el as? JsonPrimitive)?.content ?: default
}

internal fun JsonObject.reqLong(key: String): Long {
    val el = this[key] ?: throw IllegalArgumentException("Missing key '$key'")
    return el.jsonPrimitive.longOrNull
        ?: throw IllegalArgumentException("Expected long for key '$key'")
}

internal fun JsonObject.optLong(key: String, default: Long = 0L): Long {
    val el = this[key] ?: return default
    if (el is JsonNull) return default
    return (el as? JsonPrimitive)?.longOrNull ?: default
}

internal fun JsonObject.optInt(key: String, default: Int = 0): Int {
    val el = this[key] ?: return default
    if (el is JsonNull) return default
    return (el as? JsonPrimitive)?.intOrNull ?: default
}

internal fun JsonObject.optBoolean(key: String, default: Boolean = false): Boolean {
    val el = this[key] ?: return default
    if (el is JsonNull) return default
    return (el as? JsonPrimitive)?.booleanOrNull ?: default
}

internal fun JsonObject.optJsonObject(key: String): JsonObject? =
    this[key] as? JsonObject

internal fun JsonObject.optJsonArray(key: String): JsonArray? =
    this[key] as? JsonArray

internal fun JsonObject.reqJsonArray(key: String): JsonArray =
    (this[key] ?: throw IllegalArgumentException("Missing key '$key'")).jsonArray
