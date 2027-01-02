package com.example.data

import android.content.Context
import androidx.room.Database
import androidx.room.Room
import androidx.room.RoomDatabase

@Database(
    entities = [
        ChatMessageEntity::class,
        MemoryEntity::class,
        CommandLogEntity::class,
        RoutineEntity::class,
        AiProviderConfigEntity::class,
        ApiUsageEntity::class
    ],
    version = 1,
    exportSchema = false
)
abstract class JarvisDatabase : RoomDatabase() {
    abstract fun dao(): JarvisDao

    companion object {
        @Volatile
        private var INSTANCE: JarvisDatabase? = null

        fun getInstance(context: Context): JarvisDatabase {
            return INSTANCE ?: synchronized(this) {
                INSTANCE ?: Room.databaseBuilder(
                    context.applicationContext,
                    JarvisDatabase::class.java,
                    "jarvis_assistant.db"
                ).build().also { INSTANCE = it }
            }
        }
    }
}

class JarvisRepository(private val dao: JarvisDao) {
    val messages = dao.observeMessages()
    val memories = dao.observeMemories()
    val commands = dao.observeCommands()
    val routines = dao.observeRoutines()
    val providers = dao.observeProviders()
    val apiUsage = dao.observeApiUsage()

    suspend fun ensureSeeded() {
        if (dao.countProviders() == 0) {
            dao.upsertProvider(
                AiProviderConfigEntity(
                    providerId = AiProviderType.GEMINI.id,
                    displayName = "Google Gemini",
                    endpointUrl = "Firebase AI Logic (App Check)",
                    selectedModel = "gemini-4-hydrogen",
                    isPrimary = true,
                    isFallback = false,
                    connectionStatus = "Ready"
                )
            )
            dao.upsertProvider(
                AiProviderConfigEntity(
                    providerId = AiProviderType.OPENAI.id,
                    displayName = "OpenAI",
                    endpointUrl = "https://api.openai.com/v1",
                    selectedModel = "gpt-4o-mini",
                    isPrimary = false,
                    isFallback = false,
                    connectionStatus = "Key Required"
                )
            )
            dao.upsertProvider(
                AiProviderConfigEntity(
                    providerId = AiProviderType.CLAUDE.id,
                    displayName = "Anthropic Claude",
                    endpointUrl = "https://api.anthropic.com/v1",
                    selectedModel = "claude-3-5-sonnet-latest",
                    isPrimary = false,
                    isFallback = false,
                    connectionStatus = "Key Required"
                )
            )
            dao.upsertProvider(
                AiProviderConfigEntity(
                    providerId = AiProviderType.CUSTOM.id,
                    displayName = "Custom Compatible API",
                    endpointUrl = "",
                    selectedModel = "",
                    isPrimary = false,
                    isFallback = false,
                    connectionStatus = "Untested"
                )
            )
        }

        // Idempotently add Groq for existing upgraded installs without wiping saved records.
        if (dao.getProviderById(AiProviderType.GROQ.id) == null) {
            dao.upsertProvider(
                AiProviderConfigEntity(
                    providerId = AiProviderType.GROQ.id,
                    displayName = "Groq",
                    endpointUrl = "https://api.groq.com/openai/v1",
                    selectedModel = "openai/gpt-oss-20b",
                    isPrimary = false,
                    isFallback = false,
                    connectionStatus = "Key Required"
                )
            )
        }

        if (dao.countRoutines() == 0) {
            dao.upsertRoutine(
                RoutineEntity(
                    name = "Study Mode",
                    voiceTrigger = "study mode",
                    description = "Comfortable brightness, lower volume, and opens focus workspace.",
                    targetVolumePercent = 25,
                    targetBrightnessPercent = 55,
                    launchUrl = "https://scholar.google.com",
                    enabled = true
                )
            )
            dao.upsertRoutine(
                RoutineEntity(
                    name = "Entertainment Mode",
                    voiceTrigger = "entertainment mode",
                    description = "Media volume 70%, bright screen, and opens YouTube.",
                    targetVolumePercent = 70,
                    targetBrightnessPercent = 80,
                    launchUrl = "https://www.youtube.com",
                    enabled = true
                )
            )
            dao.upsertRoutine(
                RoutineEntity(
                    name = "Night Mode",
                    voiceTrigger = "night mode",
                    description = "Soft low brightness and quiet volume for late sessions.",
                    targetVolumePercent = 18,
                    targetBrightnessPercent = 20,
                    launchUrl = "",
                    enabled = true
                )
            )
            dao.insertMemory(
                MemoryEntity(
                    category = "profile",
                    memoryKey = "Owner",
                    memoryValue = "Koushik (Siliguri, West Bengal, India)"
                )
            )
            dao.insertMemory(
                MemoryEntity(
                    category = "preference",
                    memoryKey = "Languages",
                    memoryValue = "English, Hindi, and Bengali"
                )
            )
            dao.insertMemory(
                MemoryEntity(
                    category = "preference",
                    memoryKey = "Target PC",
                    memoryValue = "Windows 11 • AMD Ryzen 7 • 16 GB RAM • RTX 3080 Ti"
                )
            )
        }
    }

    suspend fun addMessage(
        role: String,
        content: String,
        providerLabel: String = "",
        statusTag: String = ""
    ) = dao.insertMessage(
        ChatMessageEntity(
            role = role,
            content = content,
            providerLabel = providerLabel,
            statusTag = statusTag
        )
    )

    suspend fun clearChat() = dao.clearMessages()

    suspend fun addMemory(category: String, key: String, value: String) =
        dao.insertMemory(MemoryEntity(category = category, memoryKey = key, memoryValue = value))

    suspend fun updateMemory(memory: MemoryEntity) = dao.updateMemory(memory)

    suspend fun deleteMemory(id: Long) = dao.deleteMemoryById(id)

    suspend fun clearMemories() = dao.clearMemories()

    suspend fun logCommand(raw: String, tool: String, status: ExecutionStatus, message: String) =
        dao.insertCommand(
            CommandLogEntity(
                rawCommand = raw,
                toolName = tool,
                status = status.name,
                resultMessage = message
            )
        )

    suspend fun clearCommands() = dao.clearCommands()

    suspend fun saveRoutine(routine: RoutineEntity) = dao.upsertRoutine(routine)

    suspend fun deleteRoutine(id: Long) = dao.deleteRoutineById(id)

    suspend fun getProvidersOnce() = dao.getProvidersOnce()

    suspend fun getProvider(id: String) = dao.getProviderById(id)

    suspend fun upsertProvider(config: AiProviderConfigEntity) = dao.upsertProvider(config)

    suspend fun setPrimary(id: String) = dao.setPrimaryProvider(id)

    suspend fun setFallback(id: String?) = dao.setFallbackProvider(id)

    suspend fun recordApiCall(
        providerId: String,
        model: String,
        tokens: Int,
        latencyMs: Long,
        failed: Boolean
    ) {
        val current = dao.getApiUsage(providerId) ?: ApiUsageEntity(providerId = providerId)
        dao.upsertApiUsage(
            current.copy(
                requestCount = current.requestCount + 1,
                estimatedTokens = current.estimatedTokens + tokens.toLong(),
                errorCount = current.errorCount + if (failed) 1 else 0,
                lastModel = model,
                lastLatencyMs = latencyMs,
                lastUpdatedAt = System.currentTimeMillis()
            )
        )
    }

    suspend fun clearUsage() = dao.clearApiUsage()
}
