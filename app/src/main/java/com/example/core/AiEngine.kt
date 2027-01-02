package com.example.core

import android.graphics.Bitmap
import android.util.Base64
import android.util.Log
import com.example.data.AiProviderConfigEntity
import com.example.data.AiProviderType
import com.example.data.AiReply
import com.example.data.ParsedIntent
import com.example.data.ProviderTestResult
import com.example.data.VoiceLanguage
import com.google.firebase.Firebase
import com.google.firebase.ai.GenerativeModel
import com.google.firebase.ai.ai
import com.google.firebase.ai.type.QuotaExceededException
import com.google.firebase.ai.type.RequestTimeoutException
import com.google.firebase.ai.type.ServerException
import com.google.firebase.ai.type.ThinkingLevel
import com.google.firebase.ai.type.content
import com.google.firebase.ai.type.generationConfig
import com.google.firebase.ai.type.thinkingConfig
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONArray
import org.json.JSONObject
import java.io.ByteArrayOutputStream
import java.util.concurrent.TimeUnit

private const val TAG = "JarvisAiEngine"
private const val PRIMARY_TIMEOUT_MS = 25_000L
private const val FALLBACK_TIMEOUT_MS = 35_000L

private val TRANSIENT_HTTP_REGEX = Regex("\\b(?:429|503|504)\\b")
private val NON_TRANSIENT_HTTP_REGEX = Regex("\\b(?:400|401|403)\\b")
private val TRANSIENT_PHRASES = listOf(
    "unavailable", "overloaded", "high demand", "resource exhausted",
    "resource_exhausted", "quota", "rate limit", "too many requests", "deadline exceeded"
)

/**
 * Multi-provider Cloud AI engine. Default: Google Gemini via Firebase AI Logic (zero API key needed).
 * Optional providers: OpenAI, Anthropic Claude, and custom OpenAI-compatible HTTPS endpoints.
 * ZERO Ollama dependencies or references.
 */
class AiEngine(private val keyStore: SecureKeyStore) {

    private val httpClient = OkHttpClient.Builder()
        .connectTimeout(15, TimeUnit.SECONDS)
        .readTimeout(45, TimeUnit.SECONDS)
        .build()

    private val jsonType = "application/json; charset=utf-8".toMediaType()

    private fun buildSystemPrompt(ownerName: String, memorySummary: String, lang: VoiceLanguage): String {
        val langHint = when (lang) {
            VoiceLanguage.ENGLISH -> "Respond clearly in English."
            VoiceLanguage.HINDI -> "Respond naturally in Hindi using Devanagari script (unless the user explicitly writes in Roman Hindi)."
            VoiceLanguage.BENGALI -> "Respond naturally in Bengali using Bangla script (unless the user explicitly writes in Roman Bengali)."
            VoiceLanguage.AUTO -> "Detect the user's language (English, Hindi, Bengali, or mixed speech) and respond in the SAME language using proper Unicode script (Devanagari for Hindi, Bangla for Bengali)."
        }
        return """
            You are JARVIS, a helpful, concise, friendly personal AI assistant built for $ownerName (located in Siliguri, West Bengal, India).
            Target ecosystem: Android companion app with optional Windows 11 PC bridge.
            $langHint
            Never claim you executed a system action (like shutting down, opening an app, or changing volume) unless the app confirms it.
            Keep answers crisp, practical, and easy to read on a futuristic HUD screen (under 180 words unless asked for detail).
            Known user memory:
            $memorySummary
        """.trimIndent()
    }

    private fun createGeminiModel(
        modelName: String,
        level: ThinkingLevel,
        systemPrompt: String
    ): GenerativeModel = Firebase.ai.generativeModel(
        modelName = modelName,
        systemInstruction = content { text(systemPrompt) },
        generationConfig = generationConfig {
            thinkingConfig = thinkingConfig {
                thinkingLevel = level
            }
        }
    )

    private fun isTransientGeminiError(e: Exception): Boolean {
        if (e is RequestTimeoutException || e is QuotaExceededException) return true
        if (e is ServerException) {
            val msg = e.message.orEmpty().lowercase()
            if ("app check" in msg || NON_TRANSIENT_HTTP_REGEX.containsMatchIn(msg)) return false
            return TRANSIENT_HTTP_REGEX.containsMatchIn(msg) ||
                TRANSIENT_PHRASES.any { it in msg }
        }
        return false
    }

    suspend fun chatStream(
        prompt: String,
        historyPairs: List<Pair<String, String>>,
        providers: List<AiProviderConfigEntity>,
        fallbackEnabled: Boolean,
        ownerName: String,
        memorySummary: String,
        language: VoiceLanguage,
        onPartialText: (String) -> Unit
    ): AiReply {
        val primary = providers.firstOrNull { it.isPrimary }
            ?: providers.firstOrNull { it.providerId == AiProviderType.GEMINI.id }
            ?: error("No AI provider configured.")
        val fallback = if (fallbackEnabled) providers.firstOrNull { it.isFallback && it.providerId != primary.providerId } else null

        val sysPrompt = buildSystemPrompt(ownerName, memorySummary, language)
        val startMs = System.currentTimeMillis()
        return try {
            val reply = invokeProviderStream(primary, sysPrompt, prompt, historyPairs, onPartialText)
            reply.copy(latencyMs = System.currentTimeMillis() - startMs)
        } catch (e: CancellationException) {
            throw e
        } catch (primaryErr: Exception) {
            if (fallback != null && isEligibleForProviderFallback(primaryErr)) {
                Log.w(TAG, "Primary provider ${primary.providerId} failed; trying fallback ${fallback.providerId}", primaryErr)
                val fbReply = invokeProviderStream(fallback, sysPrompt, prompt, historyPairs, onPartialText)
                fbReply.copy(latencyMs = System.currentTimeMillis() - startMs, usedFallback = true)
            } else {
                throw primaryErr
            }
        }
    }

    private fun isEligibleForProviderFallback(e: Exception): Boolean {
        val msg = e.message.orEmpty().lowercase()
        return "app check" !in msg && !NON_TRANSIENT_HTTP_REGEX.containsMatchIn(msg)
    }

    private suspend fun invokeProviderStream(
        provider: AiProviderConfigEntity,
        sysPrompt: String,
        prompt: String,
        historyPairs: List<Pair<String, String>>,
        onPartialText: (String) -> Unit
    ): AiReply {
        return when (provider.providerId) {
            AiProviderType.GEMINI.id -> invokeGeminiStream(
                modelId = provider.selectedModel.ifBlank { "gemini-4-hydrogen" },
                sysPrompt = sysPrompt,
                prompt = prompt,
                historyPairs = historyPairs,
                onPartialText = onPartialText
            )
            AiProviderType.GROQ.id -> {
                val customLegacyKey = keyStore.getSecret(SecureKeyStore.SLOT_CUSTOM_KEY)
                val groqKey = keyStore.getSecret(SecureKeyStore.SLOT_GROQ_KEY).ifBlank { customLegacyKey }
                invokeOpenAiCompatibleWithAutoModel(
                    providerId = AiProviderType.GROQ.id,
                    baseUrl = provider.endpointUrl.ifBlank { GROQ_BASE_URL },
                    apiKey = groqKey,
                    preferredModel = provider.selectedModel,
                    sysPrompt = sysPrompt,
                    prompt = prompt,
                    historyPairs = historyPairs,
                    onPartialText = onPartialText
                )
            }
            AiProviderType.OPENAI.id -> invokeOpenAiCompatibleWithAutoModel(
                providerId = provider.providerId,
                baseUrl = provider.endpointUrl.ifBlank { "https://api.openai.com/v1" },
                apiKey = keyStore.getSecret(SecureKeyStore.SLOT_OPENAI_KEY),
                preferredModel = provider.selectedModel,
                sysPrompt = sysPrompt,
                prompt = prompt,
                historyPairs = historyPairs,
                onPartialText = onPartialText
            )
            AiProviderType.CLAUDE.id -> invokeClaude(
                apiKey = keyStore.getSecret(SecureKeyStore.SLOT_CLAUDE_KEY),
                model = provider.selectedModel.ifBlank { "claude-3-5-sonnet-latest" },
                sysPrompt = sysPrompt,
                prompt = prompt,
                historyPairs = historyPairs,
                onPartialText = onPartialText
            )
            AiProviderType.CUSTOM.id -> invokeOpenAiCompatibleWithAutoModel(
                providerId = provider.providerId,
                baseUrl = provider.endpointUrl,
                apiKey = keyStore.getSecret(SecureKeyStore.SLOT_CUSTOM_KEY),
                preferredModel = provider.selectedModel,
                sysPrompt = sysPrompt,
                prompt = prompt,
                historyPairs = historyPairs,
                onPartialText = onPartialText
            )
            else -> throw IllegalArgumentException("Unsupported provider: ${provider.providerId}")
        }
    }

    private suspend fun invokeGeminiStream(
        modelId: String,
        sysPrompt: String,
        prompt: String,
        historyPairs: List<Pair<String, String>>,
        onPartialText: (String) -> Unit
    ): AiReply {
        val level = if (modelId == "gemini-3.5-flash-lite") ThinkingLevel.MINIMAL else ThinkingLevel.LOW
        val primaryModel = createGeminiModel(modelId, level, sysPrompt)
        val fallbackModel = createGeminiModel("gemini-3.5-flash-lite", ThinkingLevel.MINIMAL, sysPrompt)

        val sdkHistory = historyPairs.takeLast(12).map { (role, text) ->
            content(if (role == "assistant") "model" else "user") { text(text) }
        }

        var activeModelName = modelId
        var usedFallback = false
        val text = try {
            withTimeout(PRIMARY_TIMEOUT_MS) {
                streamGeminiChat(primaryModel, sdkHistory, prompt, onPartialText)
            }
        } catch (e: TimeoutCancellationException) {
            currentCoroutineContext().ensureActive()
            Log.w(TAG, "Primary Gemini model timed out; failing over to gemini-3.5-flash-lite", e)
            activeModelName = "gemini-3.5-flash-lite"
            usedFallback = true
            withTimeout(FALLBACK_TIMEOUT_MS) {
                streamGeminiChat(fallbackModel, sdkHistory, prompt, onPartialText)
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (!isTransientGeminiError(e)) throw e
            Log.w(TAG, "Primary Gemini transient error; failing over to gemini-3.5-flash-lite", e)
            activeModelName = "gemini-3.5-flash-lite"
            usedFallback = true
            withTimeout(FALLBACK_TIMEOUT_MS) {
                streamGeminiChat(fallbackModel, sdkHistory, prompt, onPartialText)
            }
        }

        if (text.isBlank()) throw IllegalStateException("Gemini returned an empty response.")
        val approxTokens = ((sysPrompt.length + prompt.length + text.length) / 4).coerceAtLeast(1)
        return AiReply(
            text = text,
            providerId = AiProviderType.GEMINI.id,
            modelName = activeModelName,
            tokensEstimated = approxTokens,
            latencyMs = 0L,
            usedFallback = usedFallback
        )
    }

    private suspend fun streamGeminiChat(
        model: GenerativeModel,
        history: List<com.google.firebase.ai.type.Content>,
        prompt: String,
        onPartialText: (String) -> Unit
    ): String {
        val chat = model.startChat(history = history)
        val buffer = StringBuilder()
        chat.sendMessageStream(prompt).collect { chunk ->
            val delta = chunk.text
            if (!delta.isNullOrEmpty()) {
                buffer.append(delta)
                onPartialText(buffer.toString())
            }
        }
        return buffer.toString()
    }

    suspend fun analyzeImage(
        bitmap: Bitmap,
        question: String,
        providers: List<AiProviderConfigEntity>
    ): AiReply {
        val startMs = System.currentTimeMillis()
        val prompt = question.ifBlank {
            "Explain clearly what is visible in this screen or image. Highlight any errors, text, or actionable steps."
        }
        val active = providers.firstOrNull { it.isPrimary }
        return if (active?.providerId == AiProviderType.OPENAI.id && keyStore.hasSecret(SecureKeyStore.SLOT_OPENAI_KEY)) {
            analyzeImageOpenAi(bitmap, prompt, active, startMs)
        } else {
            analyzeImageGemini(bitmap, prompt, startMs)
        }
    }

    private suspend fun analyzeImageGemini(bitmap: Bitmap, prompt: String, startMs: Long): AiReply {
        val primaryModel = createGeminiModel(
            "gemini-4-hydrogen",
            ThinkingLevel.LOW,
            "You are JARVIS Vision Analyst. Extract key visible text, identify UI/errors, and explain clearly."
        )
        val fallbackModel = createGeminiModel(
            "gemini-3.5-flash-lite",
            ThinkingLevel.MINIMAL,
            "You are JARVIS Vision Analyst. Extract key visible text, identify UI/errors, and explain clearly."
        )
        val scaled = scaleBitmapSafely(bitmap, 1280)
        val payload = content {
            image(scaled)
            text(prompt)
        }
        var modelUsed = "gemini-4-hydrogen"
        var usedFb = false
        val responseText = try {
            withTimeout(PRIMARY_TIMEOUT_MS) {
                primaryModel.generateContent(payload).text.orEmpty()
            }
        } catch (e: TimeoutCancellationException) {
            currentCoroutineContext().ensureActive()
            modelUsed = "gemini-3.5-flash-lite"
            usedFb = true
            withTimeout(FALLBACK_TIMEOUT_MS) {
                fallbackModel.generateContent(payload).text.orEmpty()
            }
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            if (!isTransientGeminiError(e)) throw e
            modelUsed = "gemini-3.5-flash-lite"
            usedFb = true
            withTimeout(FALLBACK_TIMEOUT_MS) {
                fallbackModel.generateContent(payload).text.orEmpty()
            }
        }
        if (responseText.isBlank()) throw IllegalStateException("Vision model returned an empty explanation.")
        return AiReply(
            text = responseText,
            providerId = AiProviderType.GEMINI.id,
            modelName = modelUsed,
            tokensEstimated = (prompt.length + responseText.length) / 4 + 260,
            latencyMs = System.currentTimeMillis() - startMs,
            usedFallback = usedFb
        )
    }

    private suspend fun analyzeImageOpenAi(
        bitmap: Bitmap,
        prompt: String,
        config: AiProviderConfigEntity,
        startMs: Long
    ): AiReply = withContext(Dispatchers.IO) {
        val key = keyStore.getSecret(SecureKeyStore.SLOT_OPENAI_KEY)
        val scaled = scaleBitmapSafely(bitmap, 1024)
        val bos = ByteArrayOutputStream()
        scaled.compress(Bitmap.CompressFormat.JPEG, 82, bos)
        val b64 = Base64.encodeToString(bos.toByteArray(), Base64.NO_WRAP)
        val url = "${config.endpointUrl.trimEnd('/')}/chat/completions"
        val body = JSONObject().apply {
            put("model", config.selectedModel.ifBlank { "gpt-4o-mini" })
            put("messages", JSONArray().apply {
                put(JSONObject().apply {
                    put("role", "user")
                    put("content", JSONArray().apply {
                        put(JSONObject().put("type", "text").put("text", prompt))
                        put(
                            JSONObject().put("type", "image_url")
                                .put("image_url", JSONObject().put("url", "data:image/jpeg;base64,$b64"))
                        )
                    })
                })
            })
        }
        val req = Request.Builder()
            .url(url)
            .header("Authorization", "Bearer $key")
            .post(body.toString().toRequestBody(jsonType))
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) throw IllegalStateException("OpenAI Vision HTTP ${resp.code}: ${extractErrorMessage(raw)}")
            val root = JSONObject(raw)
            val reply = root.getJSONArray("choices").getJSONObject(0).getJSONObject("message").getString("content")
            val tokens = root.optJSONObject("usage")?.optInt("total_tokens", 0) ?: 0
            AiReply(reply, config.providerId, config.selectedModel, tokens, System.currentTimeMillis() - startMs)
        }
    }

    private fun isExcludedChatModel(modelId: String): Boolean {
        val id = modelId.lowercase()
        val blocked = listOf(
            "whisper", "tts", "transcribe", "embed", "rerank", "guard",
            "moderation", "image", "dall-e", "audio", "realtime", "sora", "babbage", "davinci"
        )
        return blocked.any { it in id }
    }

    private fun scoreModel(modelId: String, providerId: String, preferredModel: String): Int {
        val id = modelId.lowercase()
        if (preferredModel.isNotBlank() && id == preferredModel.lowercase()) return 10_000
        var score = 0
        if (providerId == AiProviderType.GROQ.id) {
            if ("openai/gpt-oss-20b" in id) score += 900
            if ("llama-3.3" in id) score += 850
            if ("llama-3.1-8b" in id) score += 780
            if ("gpt-oss" in id) score += 760
            if ("qwen" in id) score += 620
            if ("70b" in id) score += 500
        } else {
            if ("gpt-4o-mini" in id) score += 900
            if ("gpt-4.1-mini" in id) score += 880
            if ("gpt-4o" in id) score += 750
            if ("mini" in id || "flash" in id) score += 400
        }
        return score
    }

    private fun discoverOpenAiCompatibleModels(
        cleanBase: String,
        apiKey: String,
        providerId: String,
        preferredModel: String
    ): List<String> {
        val req = Request.Builder()
            .url("$cleanBase/models")
            .apply { if (apiKey.isNotBlank()) header("Authorization", "Bearer $apiKey") }
            .get()
            .build()
        return runCatching {
            httpClient.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) return@use emptyList()
                val arr = JSONObject(resp.body?.string().orEmpty()).optJSONArray("data") ?: return@use emptyList()
                val models = mutableListOf<String>()
                for (i in 0 until arr.length()) {
                    val id = arr.optJSONObject(i)?.optString("id").orEmpty().trim()
                    if (id.isNotBlank() && !isExcludedChatModel(id)) {
                        models.add(id)
                    }
                }
                models.distinct().sortedByDescending { scoreModel(it, providerId, preferredModel) }.take(5)
            }
        }.getOrDefault(emptyList())
    }

    private fun isModelFailure(httpCode: Int, errMsg: String): Boolean {
        val low = errMsg.lowercase()
        return httpCode == 404 ||
            "model_not_found" in low ||
            "does not exist" in low ||
            "decommissioned" in low ||
            "deprecated" in low ||
            "not found" in low && "model" in low
    }

    private suspend fun invokeOpenAiCompatibleWithAutoModel(
        providerId: String,
        baseUrl: String,
        apiKey: String,
        preferredModel: String,
        sysPrompt: String,
        prompt: String,
        historyPairs: List<Pair<String, String>>,
        onPartialText: (String) -> Unit
    ): AiReply = withContext(Dispatchers.IO) {
        val cleanBase = validateSecureEndpoint(baseUrl)
            ?: throw IllegalArgumentException("Please enter a valid HTTPS API base URL.")
        if (providerId in setOf(AiProviderType.OPENAI.id, AiProviderType.GROQ.id) && apiKey.isBlank()) {
            val label = if (providerId == AiProviderType.GROQ.id) "Groq" else "OpenAI"
            throw IllegalStateException("$label API key is missing. Add it in Settings → AI Providers.")
        }

        val candidates = LinkedHashSet<String>()
        if (preferredModel.isNotBlank()) candidates.add(preferredModel.trim())
        val discovered = discoverOpenAiCompatibleModels(cleanBase, apiKey, providerId, preferredModel)
        candidates.addAll(discovered)
        if (candidates.isEmpty()) {
            if (providerId == AiProviderType.GROQ.id) candidates.add("openai/gpt-oss-20b")
            else if (providerId == AiProviderType.OPENAI.id) candidates.add("gpt-4o-mini")
        }
        if (candidates.isEmpty()) {
            throw IllegalStateException("Could not discover an active model from $cleanBase.")
        }

        var lastError: Exception? = null
        for (model in candidates.take(5)) {
            val msgs = JSONArray().apply {
                put(JSONObject().put("role", "system").put("content", sysPrompt))
                historyPairs.takeLast(10).forEach { (role, text) ->
                    put(JSONObject().put("role", if (role == "assistant") "assistant" else "user").put("content", text))
                }
                put(JSONObject().put("role", "user").put("content", prompt))
            }
            val payload = JSONObject().apply {
                put("model", model)
                put("messages", msgs)
            }
            val req = Request.Builder()
                .url("$cleanBase/chat/completions")
                .apply {
                    if (apiKey.isNotBlank()) header("Authorization", "Bearer $apiKey")
                }
                .post(payload.toString().toRequestBody(jsonType))
                .build()
            httpClient.newCall(req).execute().use { resp ->
                val raw = resp.body?.string().orEmpty()
                if (resp.isSuccessful) {
                    val root = JSONObject(raw)
                    val text = root.getJSONArray("choices").getJSONObject(0).getJSONObject("message").getString("content")
                    val tokens = root.optJSONObject("usage")?.optInt("total_tokens", 0)
                        ?: ((prompt.length + text.length) / 4)
                    onPartialText(text)
                    return@withContext AiReply(text, providerId, model, tokens, 0L)
                }
                val errMsg = extractErrorMessage(raw)
                lastError = IllegalStateException("Provider error (HTTP ${resp.code}): $errMsg")
                if (resp.code == 401 || resp.code == 403 || !isModelFailure(resp.code, errMsg)) {
                    throw lastError!!
                }
            }
        }
        throw lastError ?: IllegalStateException("No compatible active model succeeded.")
    }

    private suspend fun invokeClaude(
        apiKey: String,
        model: String,
        sysPrompt: String,
        prompt: String,
        historyPairs: List<Pair<String, String>>,
        onPartialText: (String) -> Unit
    ): AiReply = withContext(Dispatchers.IO) {
        if (apiKey.isBlank()) {
            throw IllegalStateException("Anthropic Claude API key is missing. Add it in Settings → AI Providers.")
        }
        val msgs = JSONArray().apply {
            historyPairs.takeLast(10).forEach { (role, text) ->
                put(JSONObject().put("role", if (role == "assistant") "assistant" else "user").put("content", text))
            }
            put(JSONObject().put("role", "user").put("content", prompt))
        }
        val payload = JSONObject().apply {
            put("model", model)
            put("max_tokens", 1024)
            put("system", sysPrompt)
            put("messages", msgs)
        }
        val req = Request.Builder()
            .url("https://api.anthropic.com/v1/messages")
            .header("x-api-key", apiKey)
            .header("anthropic-version", "2023-06-01")
            .post(payload.toString().toRequestBody(jsonType))
            .build()
        httpClient.newCall(req).execute().use { resp ->
            val raw = resp.body?.string().orEmpty()
            if (!resp.isSuccessful) {
                throw IllegalStateException("Claude error (HTTP ${resp.code}): ${extractErrorMessage(raw)}")
            }
            val root = JSONObject(raw)
            val text = root.getJSONArray("content").getJSONObject(0).optString("text", "")
            val usage = root.optJSONObject("usage")
            val tokens = (usage?.optInt("input_tokens", 0) ?: 0) + (usage?.optInt("output_tokens", 0) ?: 0)
            onPartialText(text)
            AiReply(text, AiProviderType.CLAUDE.id, model, tokens, 0L)
        }
    }

    suspend fun testConnection(config: AiProviderConfigEntity): ProviderTestResult {
        val startMs = System.currentTimeMillis()
        return try {
            when (config.providerId) {
                AiProviderType.GEMINI.id -> {
                    val modelName = config.selectedModel.ifBlank { "gemini-4-hydrogen" }
                    val level = if (modelName == "gemini-3.5-flash-lite") ThinkingLevel.MINIMAL else ThinkingLevel.LOW
                    val model = createGeminiModel(modelName, level, "Reply with OK.")
                    val text = withTimeout(18_000L) { model.generateContent("Ping").text.orEmpty() }
                    val elapsed = System.currentTimeMillis() - startMs
                    if (text.isNotBlank()) {
                        ProviderTestResult(true, "Connected", "Connected via Firebase AI Logic ($modelName) in ${elapsed}ms.", elapsed)
                    } else {
                        ProviderTestResult(false, "Error", "Model returned empty response.", elapsed)
                    }
                }
                AiProviderType.GROQ.id -> {
                    val key = keyStore.getSecret(SecureKeyStore.SLOT_GROQ_KEY)
                        .ifBlank { keyStore.getSecret(SecureKeyStore.SLOT_CUSTOM_KEY) }
                    testOpenAiCompatible(
                        providerId = AiProviderType.GROQ.id,
                        rawBase = config.endpointUrl.ifBlank { GROQ_BASE_URL },
                        apiKey = key,
                        preferredModel = config.selectedModel,
                        startMs = startMs
                    )
                }
                AiProviderType.OPENAI.id -> testOpenAiCompatible(
                    providerId = AiProviderType.OPENAI.id,
                    rawBase = config.endpointUrl.ifBlank { "https://api.openai.com/v1" },
                    apiKey = keyStore.getSecret(SecureKeyStore.SLOT_OPENAI_KEY),
                    preferredModel = config.selectedModel,
                    startMs = startMs
                )
                AiProviderType.CLAUDE.id -> testClaude(
                    keyStore.getSecret(SecureKeyStore.SLOT_CLAUDE_KEY),
                    config.selectedModel.ifBlank { "claude-3-5-sonnet-latest" },
                    startMs
                )
                AiProviderType.CUSTOM.id -> testOpenAiCompatible(
                    providerId = AiProviderType.CUSTOM.id,
                    rawBase = config.endpointUrl,
                    apiKey = keyStore.getSecret(SecureKeyStore.SLOT_CUSTOM_KEY),
                    preferredModel = config.selectedModel,
                    startMs = startMs
                )
                else -> ProviderTestResult(false, "Error", "Unknown provider.", 0L)
            }
        } catch (e: TimeoutCancellationException) {
            ProviderTestResult(false, "Timeout", "Network request timed out.", System.currentTimeMillis() - startMs)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            val msg = e.localizedMessage ?: "Connection failed"
            val label = when {
                "401" in msg || "invalid" in msg.lowercase() -> "Invalid Key"
                "403" in msg || "app check" in msg.lowercase() -> "Auth/App Check"
                "429" in msg || "quota" in msg.lowercase() -> "Quota Exceeded"
                else -> "Error"
            }
            ProviderTestResult(false, label, msg.take(180), System.currentTimeMillis() - startMs)
        }
    }

    private suspend fun testOpenAiCompatible(
        providerId: String,
        rawBase: String,
        apiKey: String,
        preferredModel: String,
        startMs: Long
    ): ProviderTestResult = withContext(Dispatchers.IO) {
        val base = validateSecureEndpoint(rawBase)
            ?: return@withContext ProviderTestResult(false, "Invalid URL", "Enter a valid HTTPS endpoint URL.", 0L)
        if (providerId in setOf(AiProviderType.GROQ.id, AiProviderType.OPENAI.id) && apiKey.isBlank()) {
            return@withContext ProviderTestResult(false, "Key Required", "Add an API key first.", 0L)
        }
        val reply = invokeOpenAiCompatibleWithAutoModel(
            providerId = providerId,
            baseUrl = base,
            apiKey = apiKey,
            preferredModel = preferredModel,
            sysPrompt = "Reply with OK.",
            prompt = "Ping",
            historyPairs = emptyList(),
            onPartialText = {}
        )
        val elapsed = System.currentTimeMillis() - startMs
        ProviderTestResult(
            success = true,
            statusLabel = "Connected",
            message = "Connected automatically (${reply.modelName}) in ${elapsed}ms.",
            latencyMs = elapsed,
            resolvedModel = reply.modelName
        )
    }

    private suspend fun testClaude(apiKey: String, model: String, startMs: Long): ProviderTestResult =
        withContext(Dispatchers.IO) {
            if (apiKey.isBlank()) {
                return@withContext ProviderTestResult(false, "Key Required", "Enter your Anthropic API key first.", 0L)
            }
            val payload = JSONObject().apply {
                put("model", model)
                put("max_tokens", 16)
                put("messages", JSONArray().put(JSONObject().put("role", "user").put("content", "ping")))
            }
            val req = Request.Builder()
                .url("https://api.anthropic.com/v1/messages")
                .header("x-api-key", apiKey)
                .header("anthropic-version", "2023-06-01")
                .post(payload.toString().toRequestBody(jsonType))
                .build()
            httpClient.newCall(req).execute().use { resp ->
                val elapsed = System.currentTimeMillis() - startMs
                if (resp.isSuccessful) {
                    ProviderTestResult(true, "Connected", "Connected to Anthropic ($model) in ${elapsed}ms.", elapsed)
                } else {
                    val label = when (resp.code) {
                        401 -> "Invalid Key"
                        404 -> "Model Unavailable"
                        429 -> "Quota Exceeded"
                        else -> "HTTP ${resp.code}"
                    }
                    ProviderTestResult(false, label, extractErrorMessage(resp.body?.string().orEmpty()), elapsed)
                }
            }
        }

    /**
     * Fast multilingual local command parser supporting English, Hindi (Roman/Devanagari),
     * and Bengali (Roman/Bangla) so instant local commands work even when offline!
     */
    fun parseLocalIntent(input: String): ParsedIntent? {
        val raw = input.trim()
        val lower = raw.lowercase()
            .replace(Regex("^(hey\\s+|ok\\s+)?jarvis[,\\s]*"), "")
            .trim()
        if (lower.isBlank()) return null

        // Sensitive Windows/Power confirmations
        if (Regex("\\b(shut\\s*down|shutdown|power\\s*off|turn\\s*off\\s*(my\\s*)?(laptop|pc|computer))\\b").containsMatchIn(lower)) {
            return ParsedIntent("POWER_SHUTDOWN", "laptop")
        }
        if (Regex("\\b(restart|reboot)\\b").containsMatchIn(lower)) {
            return ParsedIntent("POWER_RESTART", "laptop")
        }
        if (Regex("\\b(sleep|lock)\\s*(my\\s*)?(laptop|pc|computer)?\\b").containsMatchIn(lower)) {
            val target = if ("lock" in lower) "lock" else "sleep"
            return ParsedIntent("POWER_$target".uppercase(), target)
        }

        // Volume controls (EN / HI / BN)
        if ("volume" in lower || "awaz" in lower || "sound" in lower || "ভলিউম" in lower || "আওয়াজ" in lower || "वॉल्यूम" in lower) {
            if ("unmute" in lower) return ParsedIntent("MUTE_VOLUME", "off")
            if ("mute" in lower) return ParsedIntent("MUTE_VOLUME", "on")
            val num = Regex("(\\d{1,3})").find(lower)?.groupValues?.get(1)?.toIntOrNull()
            if (num != null && num in 0..100) {
                return ParsedIntent("SET_VOLUME", numericValue = num)
            }
            if ("up" in lower || "increase" in lower || "badhao" in lower || "barao" in lower || "বাড়াও" in lower || "बढ़ाओ" in lower) {
                return ParsedIntent("ADJUST_VOLUME", numericValue = 15)
            }
            if ("down" in lower || "decrease" in lower || "kam" in lower || "komao" in lower || "কমাও" in lower || "कम" in lower) {
                return ParsedIntent("ADJUST_VOLUME", numericValue = -15)
            }
        }
        if (lower == "mute" || lower == "mute audio") return ParsedIntent("MUTE_VOLUME", "on")
        if (lower == "unmute" || lower == "unmute audio") return ParsedIntent("MUTE_VOLUME", "off")

        // Brightness controls
        if ("brightness" in lower || "light" in lower || "ব্রাইটনেস" in lower || "ब्राइटनेस" in lower) {
            val num = Regex("(\\d{1,3})").find(lower)?.groupValues?.get(1)?.toIntOrNull()
            if (num != null && num in 1..100) return ParsedIntent("SET_BRIGHTNESS", numericValue = num)
            if ("up" in lower || "increase" in lower || "barao" in lower || "badhao" in lower) return ParsedIntent("ADJUST_BRIGHTNESS", numericValue = 20)
            if ("down" in lower || "decrease" in lower || "komao" in lower || "kam" in lower) return ParsedIntent("ADJUST_BRIGHTNESS", numericValue = -20)
        }

        // YouTube playback & search
        if (lower.startsWith("play ") && !lower.contains("pause")) {
            val q = raw.replaceFirst(Regex("^(hey\\s+|ok\\s+)?jarvis[,\\s]*", RegexOption.IGNORE_CASE), "")
                .replaceFirst(Regex("^play\\s+", RegexOption.IGNORE_CASE), "")
                .replace(Regex("\\s*(on|in)\\s+youtube$", RegexOption.IGNORE_CASE), "")
                .trim()
            if (q.isNotBlank()) return ParsedIntent("YOUTUBE_SEARCH", target = q)
        }
        if ("youtube" in lower && ("pe " in lower || "search " in lower || "chalao" in lower || "play" in lower)) {
            val q = lower.substringAfter("youtube").replace(Regex("^(pe|par|search|play|on|chalao|e)\\s+"), "").trim()
            if (q.length > 2) return ParsedIntent("YOUTUBE_SEARCH", target = q)
        }
        if (lower in listOf("pause", "pause video", "pause music", "resume", "play pause", "stop music")) {
            return ParsedIntent("MEDIA_PLAY_PAUSE")
        }
        if (lower in listOf("next", "next song", "next video", "skip")) return ParsedIntent("MEDIA_NEXT")
        if (lower in listOf("previous", "prev", "last song")) return ParsedIntent("MEDIA_PREV")

        // Multilingual app open (English: "open X", Hindi: "X kholo", Bengali: "X ta kholo / khul")
        val openEn = Regex("^(open|launch|start)\\s+(.+)$").find(lower)
        if (openEn != null) {
            val target = openEn.groupValues[2].trim()
            if (target.startsWith("http") || target.contains(".com") || target.contains(".in") || target.contains(".org")) {
                return ParsedIntent("OPEN_URL", target = target)
            }
            return ParsedIntent("OPEN_APP", target = target)
        }
        val openHiBn = Regex("^(.+?)\\s+(ta\\s+|ti\\s+|ko\\s+)?(kholo|khol|khul|chalao|খোলো|খুল|खोलो)$").find(lower)
        if (openHiBn != null) {
            return ParsedIntent("OPEN_APP", target = openHiBn.groupValues[1].trim())
        }

        // Web search
        val searchMatch = Regex("^(search|google|find online)\\s+(for\\s+)?(.+)$").find(lower)
        if (searchMatch != null) {
            return ParsedIntent("WEB_SEARCH", target = searchMatch.groupValues[3].trim())
        }

        // Routines
        if ("study mode" in lower) return ParsedIntent("RUN_ROUTINE", target = "study mode")
        if ("entertainment mode" in lower) return ParsedIntent("RUN_ROUTINE", target = "entertainment mode")
        if ("night mode" in lower) return ParsedIntent("RUN_ROUTINE", target = "night mode")

        // Weather / Market / Status shortcuts
        if ("daily briefing" in lower || "briefing" in lower) return ParsedIntent("DAILY_BRIEFING")
        if (Regex("\\b(weather|temperature|forecast|mausam|abohawa|আবহাওয়া|मौसम)\\b").containsMatchIn(lower)) {
            return ParsedIntent("GET_WEATHER")
        }
        if (Regex("\\b(market|nifty|sensex|stock|bitcoin|btc|eth|gold)\\b").containsMatchIn(lower) && lower.split(" ").size <= 5) {
            return ParsedIntent("GET_MARKETS")
        }
        if (Regex("\\b(battery|ram|storage|system status)\\b").containsMatchIn(lower) && lower.split(" ").size <= 4) {
            return ParsedIntent("GET_SYSTEM_STATUS")
        }

        // Memory save
        val rememberMatch = Regex("^remember\\s+(that\\s+)?(.+)$").find(lower)
        if (rememberMatch != null) {
            return ParsedIntent("SAVE_MEMORY", target = rememberMatch.groupValues[2].trim())
        }

        return null
    }

    private fun validateSecureEndpoint(raw: String): String? {
        val clean = raw.trim().trimEnd('/')
        if (clean.isBlank()) return null
        if (!clean.startsWith("https://", ignoreCase = true)) return null
        return clean
    }

    private fun extractErrorMessage(rawBody: String): String {
        return runCatching {
            val obj = JSONObject(rawBody)
            obj.optJSONObject("error")?.optString("message")
                ?: obj.optString("message", rawBody)
        }.getOrDefault(rawBody).take(160)
    }

    private fun scaleBitmapSafely(bitmap: Bitmap, maxDim: Int): Bitmap {
        val maxSide = maxOf(bitmap.width, bitmap.height)
        if (maxSide <= maxDim) return bitmap
        val ratio = maxDim.toFloat() / maxSide.toFloat()
        return Bitmap.createScaledBitmap(
            bitmap,
            (bitmap.width * ratio).toInt().coerceAtLeast(1),
            (bitmap.height * ratio).toInt().coerceAtLeast(1),
            true
        )
    }

    companion object {
        const val GROQ_BASE_URL = "https://api.groq.com/openai/v1"
    }
}
