package com.example.core

import com.example.data.ExecutionStatus
import com.example.data.JarvisActionResult
import com.example.data.WindowsStatus
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.util.concurrent.TimeUnit

/**
 * Secure HTTP client for pairing with Koushik's optional Windows 11 JARVIS Companion backend.
 * Never fakes Windows connectivity or execution results.
 */
class WindowsCompanionClient(private val keyStore: SecureKeyStore) {

    private val client = OkHttpClient.Builder()
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(10, TimeUnit.SECONDS)
        .build()

    private val jsonType = "application/json; charset=utf-8".toMediaType()

    fun validateHostUrl(raw: String): String? {
        val trimmed = raw.trim().trimEnd('/')
        if (trimmed.isBlank()) return null
        return if (trimmed.startsWith("https://", ignoreCase = true)) trimmed else null
    }

    suspend fun ping(rawHostUrl: String): WindowsStatus = withContext(Dispatchers.IO) {
        val host = validateHostUrl(rawHostUrl)
        if (host == null) {
            return@withContext WindowsStatus(
                configured = rawHostUrl.isNotBlank(),
                connected = false,
                hostUrl = rawHostUrl,
                statusMessage = if (rawHostUrl.isBlank()) {
                    "Not paired — add your HTTPS Windows Companion URL in Settings."
                } else {
                    "HTTPS URL required for secure companion pairing."
                }
            )
        }
        val token = keyStore.getSecret(SecureKeyStore.SLOT_WINDOWS_TOKEN)
        try {
            val req = Request.Builder()
                .url("$host/api/status")
                .apply {
                    if (token.isNotBlank()) header("Authorization", "Bearer $token")
                }
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    return@withContext WindowsStatus(
                        configured = true,
                        connected = false,
                        hostUrl = host,
                        statusMessage = "Windows host rejected connection (HTTP ${resp.code})."
                    )
                }
                val json = JSONObject(resp.body?.string().orEmpty())
                WindowsStatus(
                    configured = true,
                    connected = true,
                    hostUrl = host,
                    statusMessage = "Paired & online",
                    pcCpuPercent = json.optInt("cpu_percent", -1).takeIf { it >= 0 },
                    pcGpuPercent = json.optInt("gpu_percent", -1).takeIf { it >= 0 },
                    pcRamPercent = json.optInt("ram_percent", -1).takeIf { it >= 0 }
                )
            }
        } catch (e: Exception) {
            WindowsStatus(
                configured = true,
                connected = false,
                hostUrl = host,
                statusMessage = "PC unreachable: ${e.localizedMessage ?: "network error"}"
            )
        }
    }

    suspend fun sendCommand(
        rawHostUrl: String,
        action: String,
        target: String = "",
        value: Int? = null
    ): JarvisActionResult = withContext(Dispatchers.IO) {
        val host = validateHostUrl(rawHostUrl)
            ?: return@withContext JarvisActionResult(
                status = ExecutionStatus.UNSUPPORTED,
                message = "Windows 11 Companion is not paired over HTTPS. Configure it in Settings to control your PC.",
                toolName = "windows_$action"
            )
        val token = keyStore.getSecret(SecureKeyStore.SLOT_WINDOWS_TOKEN)
        val payload = JSONObject().apply {
            put("action", action)
            put("target", target)
            if (value != null) put("value", value)
        }
        try {
            val req = Request.Builder()
                .url("$host/api/execute")
                .apply {
                    if (token.isNotBlank()) header("Authorization", "Bearer $token")
                }
                .post(payload.toString().toRequestBody(jsonType))
                .build()
            client.newCall(req).execute().use { resp ->
                val body = resp.body?.string().orEmpty()
                val msg = runCatching { JSONObject(body).optString("message", body) }.getOrDefault(body)
                if (resp.isSuccessful) {
                    JarvisActionResult(
                        ExecutionStatus.SUCCESS,
                        msg.ifBlank { "Windows command executed." },
                        "windows_$action"
                    )
                } else {
                    JarvisActionResult(
                        ExecutionStatus.FAILED,
                        "Windows host error (HTTP ${resp.code}): ${msg.take(140)}",
                        "windows_$action"
                    )
                }
            }
        } catch (e: Exception) {
            JarvisActionResult(
                ExecutionStatus.OFFLINE,
                "Could not reach Windows PC: ${e.localizedMessage ?: "connection failed"}",
                "windows_$action"
            )
        }
    }
}
