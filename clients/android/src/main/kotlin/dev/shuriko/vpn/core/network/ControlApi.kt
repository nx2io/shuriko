package dev.shuriko.vpn.core.network

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

data class ApiResult(val status: Int, val body: String)

class ControlApi(private val base: String) {
    var session: String? = null
    var appCheck: String? = null
    var deviceId: String? = null

    fun post(path: String, json: String): ApiResult = exchange("POST", path, json)

    fun get(path: String): ApiResult = exchange("GET", path, null)

    fun delete(path: String, json: String? = null): ApiResult = exchange("DELETE", path, json)

    private fun exchange(method: String, path: String, json: String?): ApiResult {
        val connection = try {
            URL(base.trimEnd('/') + path).openConnection() as HttpURLConnection
        } catch (_: IOException) {
            return ApiResult(0, "")
        }
        return try {
            connection.requestMethod = method
            connection.connectTimeout = 15_000
            connection.readTimeout = 20_000
            connection.setRequestProperty("accept", "application/json")
            connection.setRequestProperty("X-Client-Platform", "android")
            session?.let { connection.setRequestProperty("authorization", "Bearer $it") }
            appCheck?.let { connection.setRequestProperty("X-Firebase-AppCheck", it) }
            deviceId?.takeIf { it.isNotBlank() }?.let { connection.setRequestProperty("X-Device-Id", it) }
            if (json != null) {
                connection.doOutput = true
                connection.setRequestProperty("content-type", "application/json")
                connection.outputStream.use { it.write(json.toByteArray()) }
            }
            val status = connection.responseCode
            val stream = if (status >= 400) connection.errorStream else connection.inputStream
            val body = stream?.bufferedReader()?.use { it.readText() } ?: ""
            ApiResult(status, body)
        } catch (_: IOException) {
            ApiResult(0, "")
        } finally {
            connection.disconnect()
        }
    }
}
