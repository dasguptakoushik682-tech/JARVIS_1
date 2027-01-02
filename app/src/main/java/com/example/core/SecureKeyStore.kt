package com.example.core

import android.content.Context
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import android.util.Base64
import android.util.Log
import java.security.KeyStore
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Hardware-backed Android Keystore vault (AES-256-GCM) for storing optional third-party
 * AI API keys (OpenAI, Claude, Custom API) and Windows companion pairing tokens securely.
 * Never logs secrets and never stores plaintext keys on disk.
 */
class SecureKeyStore(context: Context) {

    private val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    private fun getOrCreateKey(): SecretKey {
        val keyStore = KeyStore.getInstance(ANDROID_KEYSTORE).apply { load(null) }
        val existing = keyStore.getEntry(KEY_ALIAS, null) as? KeyStore.SecretKeyEntry
        if (existing != null) return existing.secretKey

        val keyGenerator = KeyGenerator.getInstance(
            KeyProperties.KEY_ALGORITHM_AES,
            ANDROID_KEYSTORE
        )
        val spec = KeyGenParameterSpec.Builder(
            KEY_ALIAS,
            KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT
        )
            .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
            .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
            .setKeySize(256)
            .build()
        keyGenerator.init(spec)
        return keyGenerator.generateKey()
    }

    fun putSecret(id: String, plainValue: String): Boolean {
        if (plainValue.isBlank()) {
            removeSecret(id)
            return true
        }
        return try {
            val cipher = Cipher.getInstance(TRANSFORMATION)
            cipher.init(Cipher.ENCRYPT_MODE, getOrCreateKey())
            val iv = cipher.iv
            val encrypted = cipher.doFinal(plainValue.toByteArray(Charsets.UTF_8))
            val combined = ByteArray(iv.size + encrypted.size)
            System.arraycopy(iv, 0, combined, 0, iv.size)
            System.arraycopy(encrypted, 0, combined, iv.size, encrypted.size)
            val encoded = Base64.encodeToString(combined, Base64.NO_WRAP)
            prefs.edit().putString(keyFor(id), encoded).commit()
            true
        } catch (e: Exception) {
            Log.e(TAG, "Failed to encrypt secret for slot=$id", e)
            false
        }
    }

    fun getSecret(id: String): String {
        val encoded = prefs.getString(keyFor(id), null) ?: return ""
        return try {
            val combined = Base64.decode(encoded, Base64.NO_WRAP)
            if (combined.size <= GCM_IV_LENGTH) return ""
            val iv = combined.copyOfRange(0, GCM_IV_LENGTH)
            val ciphertext = combined.copyOfRange(GCM_IV_LENGTH, combined.size)
            val cipher = Cipher.getInstance(TRANSFORMATION)
            val spec = GCMParameterSpec(GCM_TAG_LENGTH_BITS, iv)
            cipher.init(Cipher.DECRYPT_MODE, getOrCreateKey(), spec)
            String(cipher.doFinal(ciphertext), Charsets.UTF_8)
        } catch (e: Exception) {
            Log.e(TAG, "Failed to decrypt secret for slot=$id", e)
            ""
        }
    }

    fun hasSecret(id: String): Boolean = prefs.contains(keyFor(id))

    fun removeSecret(id: String) {
        prefs.edit().remove(keyFor(id)).commit()
    }

    fun maskedPreview(id: String): String {
        val secret = getSecret(id)
        if (secret.isBlank()) return "Not configured"
        return if (secret.length <= 8) "••••••••"
        else "${secret.take(4)}••••${secret.takeLast(4)}"
    }

    fun putPreference(key: String, value: String) {
        prefs.edit().putString("pref_$key", value).apply()
    }

    fun getPreference(key: String, default: String = ""): String =
        prefs.getString("pref_$key", default) ?: default

    fun putBoolean(key: String, value: Boolean) {
        prefs.edit().putBoolean("bool_$key", value).apply()
    }

    fun getBoolean(key: String, default: Boolean): Boolean =
        prefs.getBoolean("bool_$key", default)

    fun putFloat(key: String, value: Float) {
        prefs.edit().putFloat("float_$key", value).apply()
    }

    fun getFloat(key: String, default: Float): Float =
        prefs.getFloat("float_$key", default)

    private fun keyFor(id: String) = "enc_$id"

    companion object {
        private const val TAG = "SecureKeyStore"
        private const val PREFS_NAME = "jarvis_secure_vault"
        private const val ANDROID_KEYSTORE = "AndroidKeyStore"
        private const val KEY_ALIAS = "jarvis_master_aes_key_v1"
        private const val TRANSFORMATION = "AES/GCM/NoPadding"
        private const val GCM_IV_LENGTH = 12
        private const val GCM_TAG_LENGTH_BITS = 128

        const val SLOT_GROQ_KEY = "groq_api_key"
        const val SLOT_OPENAI_KEY = "openai_api_key"
        const val SLOT_CLAUDE_KEY = "claude_api_key"
        const val SLOT_CUSTOM_KEY = "custom_api_key"
        const val SLOT_WINDOWS_TOKEN = "windows_companion_token"
    }
}
