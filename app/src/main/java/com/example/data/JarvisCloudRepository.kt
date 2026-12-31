package com.example.data

import android.content.Context
import androidx.annotation.Keep
import com.example.R
import com.example.core.OperationType
import com.example.core.handleFirestoreError
import com.google.firebase.Firebase
import com.google.firebase.Timestamp
import com.google.firebase.auth.auth
import com.google.firebase.firestore.DocumentId
import com.google.firebase.firestore.DocumentSnapshot
import com.google.firebase.firestore.FieldValue
import com.google.firebase.firestore.FirebaseFirestore
import com.google.firebase.firestore.FirebaseFirestoreException
import com.google.firebase.firestore.IgnoreExtraProperties
import com.google.firebase.firestore.Query
import com.google.firebase.firestore.ServerTimestamp
import com.google.firebase.firestore.snapshots
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.emitAll
import kotlinx.coroutines.flow.flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.tasks.await

@Keep
@IgnoreExtraProperties
data class CloudMemory(
    @DocumentId val id: String = "",
    val userId: String = "",
    val category: String = "note",
    val memoryKey: String = "",
    val memoryValue: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class CloudRoutine(
    @DocumentId val id: String = "",
    val userId: String = "",
    val name: String = "",
    val voiceTrigger: String = "",
    val description: String = "",
    val targetVolumePercent: Long? = null,
    val targetBrightnessPercent: Long? = null,
    val launchUrl: String = "",
    val launchPackage: String = "",
    val enabled: Boolean = true,
    @ServerTimestamp val createdAt: Timestamp? = null,
    @ServerTimestamp val updatedAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class CloudMessage(
    @DocumentId val id: String = "",
    val userId: String = "",
    val role: String = "user",
    val content: String = "",
    val providerLabel: String = "",
    val statusTag: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null
)

@Keep
@IgnoreExtraProperties
data class CloudCommandLog(
    @DocumentId val id: String = "",
    val userId: String = "",
    val rawCommand: String = "",
    val toolName: String = "",
    val status: String = "SUCCESS",
    val resultMessage: String = "",
    @ServerTimestamp val createdAt: Timestamp? = null
)

class JarvisCloudRepository(private val db: FirebaseFirestore) {

    // Always resolve the provisioned named database ID (never parameterless getInstance()).
    constructor(context: Context) : this(
        FirebaseFirestore.getInstance(
            context.applicationContext.getString(R.string.firestore_database_id)
        )
    )

    private val auth = Firebase.auth

    private fun requireUserId(): String {
        val uid = auth.currentUser?.uid
        if (uid.isNullOrBlank()) {
            throw IllegalStateException("User must be signed in with Google before accessing Firestore.")
        }
        return uid
    }

    fun observeMemories(uid: String): Flow<List<CloudMemory>> = flow {
        require(uid.isNotBlank()) { "UID must not be blank" }
        val path = "users/$uid/memories"
        emitAll(
            db.collection("users").document(uid).collection("memories")
                .orderBy("updatedAt", Query.Direction.DESCENDING)
                .snapshots()
                .map { snap -> snap.toObjects(CloudMemory::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
                .catch { error ->
                    rethrowOrLog(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    fun observeRoutines(uid: String): Flow<List<CloudRoutine>> = flow {
        require(uid.isNotBlank()) { "UID must not be blank" }
        val path = "users/$uid/routines"
        emitAll(
            db.collection("users").document(uid).collection("routines")
                .orderBy("createdAt", Query.Direction.ASCENDING)
                .snapshots()
                .map { snap -> snap.toObjects(CloudRoutine::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
                .catch { error ->
                    rethrowOrLog(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    fun observeMessages(uid: String): Flow<List<CloudMessage>> = flow {
        require(uid.isNotBlank()) { "UID must not be blank" }
        val path = "users/$uid/messages"
        emitAll(
            db.collection("users").document(uid).collection("messages")
                .orderBy("createdAt", Query.Direction.ASCENDING)
                .limitToLast(120)
                .snapshots()
                .map { snap -> snap.toObjects(CloudMessage::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
                .catch { error ->
                    rethrowOrLog(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    fun observeCommands(uid: String): Flow<List<CloudCommandLog>> = flow {
        require(uid.isNotBlank()) { "UID must not be blank" }
        val path = "users/$uid/commands"
        emitAll(
            db.collection("users").document(uid).collection("commands")
                .orderBy("createdAt", Query.Direction.DESCENDING)
                .limit(100)
                .snapshots()
                .map { snap -> snap.toObjects(CloudCommandLog::class.java, DocumentSnapshot.ServerTimestampBehavior.ESTIMATE) }
                .catch { error ->
                    rethrowOrLog(error, OperationType.LIST, path, uid)
                    throw error
                }
        )
    }

    suspend fun addMemory(category: String, key: String, value: String): Result<Unit> {
        var docPath = "users/${auth.currentUser?.uid ?: "unauthenticated"}/memories"
        return try {
            val uid = requireUserId()
            val cleanCat = category.trim().ifBlank { "note" }.take(40)
            val cleanKey = key.trim().take(120)
            val cleanVal = value.trim().take(2000)
            require(cleanKey.isNotEmpty() && cleanVal.isNotEmpty()) { "Memory key and value are required." }
            val ref = db.collection("users").document(uid).collection("memories").document()
            docPath = ref.path
            val payload = mapOf(
                "userId" to uid,
                "category" to cleanCat,
                "memoryKey" to cleanKey,
                "memoryValue" to cleanVal,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            )
            ref.set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deleteMemory(memoryId: String): Result<Unit> {
        var docPath = "users/${auth.currentUser?.uid ?: "unauthenticated"}/memories/$memoryId"
        return try {
            val uid = requireUserId()
            val ref = db.collection("users").document(uid).collection("memories").document(memoryId)
            docPath = ref.path
            ref.delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    suspend fun saveRoutine(
        name: String,
        voiceTrigger: String,
        description: String,
        targetVolumePercent: Int?,
        targetBrightnessPercent: Int?,
        launchUrl: String,
        launchPackage: String,
        enabled: Boolean = true
    ): Result<Unit> {
        var docPath = "users/${auth.currentUser?.uid ?: "unauthenticated"}/routines"
        return try {
            val uid = requireUserId()
            val cleanName = name.trim().take(100)
            val cleanTrigger = voiceTrigger.trim().ifBlank { cleanName.lowercase() }.take(120)
            require(cleanName.isNotEmpty()) { "Routine name is required." }
            val ref = db.collection("users").document(uid).collection("routines").document()
            docPath = ref.path
            val payload = mapOf(
                "userId" to uid,
                "name" to cleanName,
                "voiceTrigger" to cleanTrigger,
                "description" to description.trim().take(500),
                "targetVolumePercent" to targetVolumePercent?.coerceIn(0, 100),
                "targetBrightnessPercent" to targetBrightnessPercent?.coerceIn(5, 100),
                "launchUrl" to launchUrl.trim().take(500),
                "launchPackage" to launchPackage.trim().take(200),
                "enabled" to enabled,
                "createdAt" to FieldValue.serverTimestamp(),
                "updatedAt" to FieldValue.serverTimestamp()
            ).filterValues { it != null }
            ref.set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun deleteRoutine(routineId: String): Result<Unit> {
        var docPath = "users/${auth.currentUser?.uid ?: "unauthenticated"}/routines/$routineId"
        return try {
            val uid = requireUserId()
            val ref = db.collection("users").document(uid).collection("routines").document(routineId)
            docPath = ref.path
            ref.delete().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, docPath)
            Result.failure(e)
        }
    }

    suspend fun appendMessage(
        role: String,
        content: String,
        providerLabel: String,
        statusTag: String
    ): Result<Unit> {
        var docPath = "users/${auth.currentUser?.uid ?: "unauthenticated"}/messages"
        return try {
            val uid = requireUserId()
            val safeRole = if (role in listOf("user", "assistant", "system")) role else "assistant"
            val cleanContent = content.trim().take(12000)
            if (cleanContent.isEmpty()) return Result.success(Unit)
            val ref = db.collection("users").document(uid).collection("messages").document()
            docPath = ref.path
            val payload = mapOf(
                "userId" to uid,
                "role" to safeRole,
                "content" to cleanContent,
                "providerLabel" to providerLabel.take(120),
                "statusTag" to statusTag.take(60),
                "createdAt" to FieldValue.serverTimestamp()
            )
            ref.set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun appendCommandLog(
        rawCommand: String,
        toolName: String,
        status: String,
        resultMessage: String
    ): Result<Unit> {
        var docPath = "users/${auth.currentUser?.uid ?: "unauthenticated"}/commands"
        return try {
            val uid = requireUserId()
            val ref = db.collection("users").document(uid).collection("commands").document()
            docPath = ref.path
            val payload = mapOf(
                "userId" to uid,
                "rawCommand" to rawCommand.trim().ifBlank { "(empty)" }.take(1000),
                "toolName" to toolName.trim().ifBlank { "action" }.take(120),
                "status" to status.trim().ifBlank { "UNKNOWN" }.take(60),
                "resultMessage" to resultMessage.trim().take(2000),
                "createdAt" to FieldValue.serverTimestamp()
            )
            ref.set(payload).await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.CREATE, docPath)
            Result.failure(e)
        }
    }

    suspend fun clearCollection(collectionName: String): Result<Unit> {
        var path = "users/${auth.currentUser?.uid ?: "unauthenticated"}/$collectionName"
        return try {
            val uid = requireUserId()
            path = "users/$uid/$collectionName"
            val snap = db.collection("users").document(uid).collection(collectionName).limit(200).get().await()
            if (snap.isEmpty) return Result.success(Unit)
            val batch = db.batch()
            snap.documents.forEach { batch.delete(it.reference) }
            batch.commit().await()
            Result.success(Unit)
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            handleFirestoreError(e, OperationType.DELETE, path)
            Result.failure(e)
        }
    }

    private fun rethrowOrLog(error: Throwable, op: OperationType, path: String, expectedUid: String) {
        val firestoreError = generateSequence(error) { it.cause }
            .filterIsInstance<FirebaseFirestoreException>()
            .firstOrNull()
        if (firestoreError == null && error is CancellationException) throw error
        val exceptionToLog = firestoreError ?: (error as? Exception)
        if (exceptionToLog != null && auth.currentUser?.uid == expectedUid) {
            handleFirestoreError(exceptionToLog, op, path)
        }
    }
}
