package com.example.data

import androidx.room.Entity
import androidx.room.PrimaryKey

@Entity(tableName = "messages")
data class ChatMessageEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val role: String, // "user" | "assistant" | "system"
    val content: String,
    val providerLabel: String = "",
    val statusTag: String = "",
    val timestamp: Long = System.currentTimeMillis()
)

@Entity(tableName = "memories")
data class MemoryEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val category: String, // "preference", "app", "website", "note", "profile"
    val memoryKey: String,
    val memoryValue: String,
    val updatedAt: Long = System.currentTimeMillis()
)

@Entity(tableName = "commands")
data class CommandLogEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val rawCommand: String,
    val toolName: String,
    val status: String, // ExecutionStatus.name
    val resultMessage: String,
    val timestamp: Long = System.currentTimeMillis()
)

@Entity(tableName = "routines")
data class RoutineEntity(
    @PrimaryKey(autoGenerate = true) val id: Long = 0,
    val name: String,
    val voiceTrigger: String,
    val description: String,
    val targetVolumePercent: Int? = null,
    val targetBrightnessPercent: Int? = null,
    val launchUrl: String = "",
    val launchPackage: String = "",
    val enabled: Boolean = true
)

@Entity(tableName = "ai_providers")
data class AiProviderConfigEntity(
    @PrimaryKey val providerId: String, // "gemini", "openai", "claude", "custom"
    val displayName: String,
    val endpointUrl: String,
    val selectedModel: String,
    val isPrimary: Boolean,
    val isFallback: Boolean,
    val connectionStatus: String, // "Ready", "Connected", "Key Required", "Error", "Untested"
    val lastTestedAt: Long = 0L,
    val lastError: String = ""
)

@Entity(tableName = "api_usage")
data class ApiUsageEntity(
    @PrimaryKey val providerId: String,
    val requestCount: Int = 0,
    val estimatedTokens: Long = 0L,
    val errorCount: Int = 0,
    val lastModel: String = "",
    val lastLatencyMs: Long = 0L,
    val lastUpdatedAt: Long = System.currentTimeMillis()
)
