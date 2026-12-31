package com.example.data

import androidx.room.Dao
import androidx.room.Insert
import androidx.room.OnConflictStrategy
import androidx.room.Query
import androidx.room.Update
import kotlinx.coroutines.flow.Flow

@Dao
interface JarvisDao {
    // Chat Messages
    @Query("SELECT * FROM messages ORDER BY timestamp ASC")
    fun observeMessages(): Flow<List<ChatMessageEntity>>

    @Insert
    suspend fun insertMessage(message: ChatMessageEntity): Long

    @Query("DELETE FROM messages")
    suspend fun clearMessages()

    // Memories
    @Query("SELECT * FROM memories ORDER BY updatedAt DESC")
    fun observeMemories(): Flow<List<MemoryEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun insertMemory(memory: MemoryEntity): Long

    @Update
    suspend fun updateMemory(memory: MemoryEntity)

    @Query("DELETE FROM memories WHERE id = :id")
    suspend fun deleteMemoryById(id: Long)

    @Query("DELETE FROM memories")
    suspend fun clearMemories()

    // Command History
    @Query("SELECT * FROM commands ORDER BY timestamp DESC LIMIT 100")
    fun observeCommands(): Flow<List<CommandLogEntity>>

    @Insert
    suspend fun insertCommand(command: CommandLogEntity)

    @Query("DELETE FROM commands")
    suspend fun clearCommands()

    // Routines
    @Query("SELECT * FROM routines ORDER BY id ASC")
    fun observeRoutines(): Flow<List<RoutineEntity>>

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertRoutine(routine: RoutineEntity): Long

    @Query("DELETE FROM routines WHERE id = :id")
    suspend fun deleteRoutineById(id: Long)

    @Query("SELECT COUNT(*) FROM routines")
    suspend fun countRoutines(): Int

    // AI Providers
    @Query("SELECT * FROM ai_providers ORDER BY CASE providerId WHEN 'gemini' THEN 0 WHEN 'openai' THEN 1 WHEN 'claude' THEN 2 ELSE 3 END")
    fun observeProviders(): Flow<List<AiProviderConfigEntity>>

    @Query("SELECT * FROM ai_providers")
    suspend fun getProvidersOnce(): List<AiProviderConfigEntity>

    @Query("SELECT * FROM ai_providers WHERE providerId = :id LIMIT 1")
    suspend fun getProviderById(id: String): AiProviderConfigEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertProvider(provider: AiProviderConfigEntity)

    @Query("UPDATE ai_providers SET isPrimary = CASE WHEN providerId = :primaryId THEN 1 ELSE 0 END")
    suspend fun setPrimaryProvider(primaryId: String)

    @Query("UPDATE ai_providers SET isFallback = CASE WHEN providerId = :fallbackId THEN 1 ELSE 0 END")
    suspend fun setFallbackProvider(fallbackId: String?)

    @Query("SELECT COUNT(*) FROM ai_providers")
    suspend fun countProviders(): Int

    // API Usage
    @Query("SELECT * FROM api_usage ORDER BY requestCount DESC")
    fun observeApiUsage(): Flow<List<ApiUsageEntity>>

    @Query("SELECT * FROM api_usage WHERE providerId = :providerId LIMIT 1")
    suspend fun getApiUsage(providerId: String): ApiUsageEntity?

    @Insert(onConflict = OnConflictStrategy.REPLACE)
    suspend fun upsertApiUsage(usage: ApiUsageEntity)

    @Query("DELETE FROM api_usage")
    suspend fun clearApiUsage()
}
