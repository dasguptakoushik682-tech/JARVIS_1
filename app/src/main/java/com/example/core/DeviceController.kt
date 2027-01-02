package com.example.core

import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.AudioManager
import android.net.Uri
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.view.KeyEvent
import com.example.data.AuthorizedFileItem
import com.example.data.ExecutionStatus
import com.example.data.JarvisActionResult
import com.example.data.LaunchableApp
import java.net.URLEncoder
import kotlin.math.roundToInt

class DeviceController(private val context: Context) {

    private val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager

    fun setMediaVolumePercent(percent: Int): JarvisActionResult {
        val clamped = percent.coerceIn(0, 100)
        return try {
            val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            val targetIndex = ((clamped / 100f) * max).roundToInt().coerceIn(0, max)
            audioManager.setStreamVolume(AudioManager.STREAM_MUSIC, targetIndex, AudioManager.FLAG_SHOW_UI)
            val actual = audioManager.getStreamVolume(AudioManager.STREAM_MUSIC)
            val actualPct = ((actual * 100f) / max).roundToInt()
            JarvisActionResult(
                status = ExecutionStatus.SUCCESS,
                message = "Media volume set to $actualPct%.",
                toolName = "set_volume"
            )
        } catch (e: SecurityException) {
            JarvisActionResult(
                status = ExecutionStatus.PERMISSION_REQUIRED,
                message = "Android blocked volume change (Do Not Disturb policy active).",
                toolName = "set_volume"
            )
        } catch (e: Exception) {
            JarvisActionResult(
                status = ExecutionStatus.FAILED,
                message = "Failed to adjust volume: ${e.localizedMessage ?: "unknown error"}",
                toolName = "set_volume"
            )
        }
    }

    fun adjustMediaVolume(deltaPercent: Int): JarvisActionResult {
        val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
        val curPct = ((audioManager.getStreamVolume(AudioManager.STREAM_MUSIC) * 100f) / max).roundToInt()
        return setMediaVolumePercent(curPct + deltaPercent)
    }

    fun setNotificationVolumePercent(percent: Int): JarvisActionResult {
        val clamped = percent.coerceIn(0, 100)
        return try {
            val max = audioManager.getStreamMaxVolume(AudioManager.STREAM_NOTIFICATION).coerceAtLeast(1)
            val idx = ((clamped / 100f) * max).roundToInt().coerceIn(0, max)
            audioManager.setStreamVolume(AudioManager.STREAM_NOTIFICATION, idx, 0)
            val actual = ((audioManager.getStreamVolume(AudioManager.STREAM_NOTIFICATION) * 100f) / max).roundToInt()
            JarvisActionResult(
                status = ExecutionStatus.SUCCESS,
                message = "Notification volume set to $actual%.",
                toolName = "set_notification_volume"
            )
        } catch (_: SecurityException) {
            JarvisActionResult(
                status = ExecutionStatus.PERMISSION_REQUIRED,
                message = "Do Not Disturb permission required to change notification volume.",
                toolName = "set_notification_volume"
            )
        }
    }

    fun setMuted(muted: Boolean): JarvisActionResult {
        return try {
            val dir = if (muted) AudioManager.ADJUST_MUTE else AudioManager.ADJUST_UNMUTE
            audioManager.adjustStreamVolume(AudioManager.STREAM_MUSIC, dir, AudioManager.FLAG_SHOW_UI)
            JarvisActionResult(
                status = ExecutionStatus.SUCCESS,
                message = if (muted) "Media audio muted." else "Media audio unmuted.",
                toolName = "mute_volume"
            )
        } catch (e: Exception) {
            JarvisActionResult(
                status = ExecutionStatus.FAILED,
                message = "Unable to change mute state: ${e.localizedMessage ?: "error"}",
                toolName = "mute_volume"
            )
        }
    }

    fun setSystemBrightnessPercent(percent: Int): JarvisActionResult {
        val clamped = percent.coerceIn(5, 100)
        if (!Settings.System.canWrite(context)) {
            return JarvisActionResult(
                status = ExecutionStatus.PERMISSION_REQUIRED,
                message = "System write permission needed for global brightness. Applied inside JARVIS window only.",
                toolName = "set_brightness"
            )
        }
        return try {
            val raw = ((clamped / 100f) * 255f).roundToInt().coerceIn(1, 255)
            Settings.System.putInt(
                context.contentResolver,
                Settings.System.SCREEN_BRIGHTNESS_MODE,
                Settings.System.SCREEN_BRIGHTNESS_MODE_MANUAL
            )
            Settings.System.putInt(
                context.contentResolver,
                Settings.System.SCREEN_BRIGHTNESS,
                raw
            )
            JarvisActionResult(
                status = ExecutionStatus.SUCCESS,
                message = "Screen brightness set to $clamped%.",
                toolName = "set_brightness"
            )
        } catch (e: Exception) {
            JarvisActionResult(
                status = ExecutionStatus.FAILED,
                message = "Could not set system brightness: ${e.localizedMessage ?: "error"}",
                toolName = "set_brightness"
            )
        }
    }

    fun getSystemBrightnessPercent(): Int? {
        return runCatching {
            val raw = Settings.System.getInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS)
            ((raw * 100f) / 255f).roundToInt().coerceIn(0, 100)
        }.getOrNull()
    }

    fun adjustSystemBrightness(deltaPercent: Int): JarvisActionResult {
        val current = getSystemBrightnessPercent() ?: 50
        return setSystemBrightnessPercent(current + deltaPercent)
    }

    fun openWriteSettingsScreen() {
        val intent = Intent(Settings.ACTION_MANAGE_WRITE_SETTINGS).apply {
            data = Uri.parse("package:${context.packageName}")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        runCatching { context.startActivity(intent) }
    }

    fun openNotificationAccessSettings() {
        runCatching {
            context.startActivity(
                Intent(Settings.ACTION_NOTIFICATION_LISTENER_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        }
    }

    fun openAccessibilitySettings() {
        runCatching {
            context.startActivity(
                Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS).addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
            )
        }
    }

    fun openApkWithSystemChooser(apkUri: Uri): JarvisActionResult {
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(apkUri, "application/vnd.android.package-archive")
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return startSafeIntent(intent, "Opened Android system package installer prompt.", "open_apk")
    }

    fun dispatchMediaKey(keyCode: Int): JarvisActionResult {
        return try {
            audioManager.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_DOWN, keyCode))
            audioManager.dispatchMediaKeyEvent(KeyEvent(KeyEvent.ACTION_UP, keyCode))
            val label = when (keyCode) {
                KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE -> "Play/Pause signal sent."
                KeyEvent.KEYCODE_MEDIA_NEXT -> "Next track signal sent."
                KeyEvent.KEYCODE_MEDIA_PREVIOUS -> "Previous track signal sent."
                KeyEvent.KEYCODE_MEDIA_STOP -> "Stop playback signal sent."
                else -> "Media key sent."
            }
            JarvisActionResult(ExecutionStatus.SUCCESS, label, "media_control")
        } catch (e: Exception) {
            JarvisActionResult(
                ExecutionStatus.FAILED,
                "Media control failed: ${e.localizedMessage ?: "error"}",
                "media_control"
            )
        }
    }

    fun listLaunchableApps(): List<LaunchableApp> {
        val pm = context.packageManager
        val intent = Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER)
        val activities = pm.queryIntentActivities(intent, PackageManager.MATCH_DEFAULT_ONLY)
        return activities
            .mapNotNull { info ->
                val pkg = info.activityInfo?.packageName ?: return@mapNotNull null
                if (pkg == context.packageName) return@mapNotNull null
                val label = info.loadLabel(pm)?.toString().orEmpty().ifBlank { pkg }
                LaunchableApp(pkg, label)
            }
            .distinctBy { it.packageName }
            .sortedBy { it.label.lowercase() }
    }

    fun openAppByQuery(query: String): JarvisActionResult {
        val clean = query.trim().lowercase()
        if (clean.isBlank()) {
            return JarvisActionResult(ExecutionStatus.FAILED, "Please specify an app name.", "open_app")
        }

        // Handle built-in Android system destinations first
        when {
            "setting" in clean -> return startSafeIntent(
                Intent(Settings.ACTION_SETTINGS),
                "Android Settings opened.",
                "open_app"
            )
            "camera" in clean -> return startSafeIntent(
                Intent(MediaStore.INTENT_ACTION_STILL_IMAGE_CAMERA),
                "Camera opened.",
                "open_app"
            )
            "file" in clean || "explorer" in clean -> return launchPackageOrFallback(
                listOf("com.google.android.apps.nbu.files", "com.android.documentsui"),
                "Files"
            )
            "youtube" in clean -> return launchPackageOrUrl(
                "com.google.android.youtube",
                "https://www.youtube.com",
                "YouTube"
            )
            "chrome" in clean || "browser" in clean -> return launchPackageOrUrl(
                "com.android.chrome",
                "https://www.google.com",
                "Chrome"
            )
            "spotify" in clean -> return launchPackageOrUrl(
                "com.spotify.music",
                "https://open.spotify.com",
                "Spotify"
            )
            "whatsapp" in clean -> return launchPackageOrFallback(
                listOf("com.whatsapp"),
                "WhatsApp"
            )
        }

        // Match against installed visible launcher apps
        val apps = listLaunchableApps()
        val match = apps.firstOrNull { it.label.lowercase() == clean }
            ?: apps.firstOrNull { clean in it.label.lowercase() || it.label.lowercase() in clean }
        if (match != null) {
            val launch = context.packageManager.getLaunchIntentForPackage(match.packageName)
            if (launch != null) {
                return startSafeIntent(launch, "${match.label} opened successfully.", "open_app")
            }
        }
        return JarvisActionResult(
            status = ExecutionStatus.FAILED,
            message = "$query could not be found on this device.",
            toolName = "open_app"
        )
    }

    fun openPackage(packageName: String, label: String): JarvisActionResult {
        val intent = context.packageManager.getLaunchIntentForPackage(packageName)
            ?: return JarvisActionResult(
                ExecutionStatus.FAILED,
                "$label could not be launched on this device.",
                "open_app"
            )
        return startSafeIntent(intent, "$label opened successfully.", "open_app")
    }

    fun openYouTubeSearch(query: String): JarvisActionResult {
        val encoded = URLEncoder.encode(query.trim(), "UTF-8")
        val url = "https://www.youtube.com/results?search_query=$encoded"
        val ytIntent = Intent(Intent.ACTION_VIEW, Uri.parse(url)).apply {
            setPackage("com.google.android.youtube")
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return if (ytIntent.resolveActivity(context.packageManager) != null) {
            startSafeIntent(ytIntent, "Searching YouTube for \"$query\".", "youtube_search")
        } else {
            openSafeUrl(url, "Searching YouTube in browser for \"$query\".")
        }
    }

    fun openWebSearch(query: String): JarvisActionResult {
        val encoded = URLEncoder.encode(query.trim(), "UTF-8")
        return openSafeUrl("https://www.google.com/search?q=$encoded", "Searching the web for \"$query\".")
    }

    fun openSafeUrl(rawUrl: String, successMessage: String? = null): JarvisActionResult {
        val normalized = normalizeHttpsUrl(rawUrl)
            ?: return JarvisActionResult(
                status = ExecutionStatus.FAILED,
                message = "Only valid http/https links are permitted.",
                toolName = "open_url"
            )
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(normalized)).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return startSafeIntent(intent, successMessage ?: "Opened $normalized.", "open_url")
    }

    fun readFileMetadata(uri: Uri): AuthorizedFileItem {
        var name = "Selected File"
        var size = 0L
        runCatching {
            context.contentResolver.query(uri, null, null, null, null)?.use { cursor ->
                val nameIndex = cursor.getColumnIndex(OpenableColumns.DISPLAY_NAME)
                val sizeIndex = cursor.getColumnIndex(OpenableColumns.SIZE)
                if (cursor.moveToFirst()) {
                    if (nameIndex >= 0) name = cursor.getString(nameIndex) ?: name
                    if (sizeIndex >= 0) size = cursor.getLong(sizeIndex)
                }
            }
        }
        val mime = context.contentResolver.getType(uri) ?: "application/octet-stream"
        return AuthorizedFileItem(
            uriString = uri.toString(),
            displayName = name,
            mimeType = mime,
            sizeBytes = size
        )
    }

    fun openAuthorizedFile(item: AuthorizedFileItem): JarvisActionResult {
        val uri = Uri.parse(item.uriString)
        val intent = Intent(Intent.ACTION_VIEW).apply {
            setDataAndType(uri, item.mimeType)
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
        }
        return startSafeIntent(intent, "Opened ${item.displayName}.", "open_file")
    }

    private fun launchPackageOrFallback(packages: List<String>, label: String): JarvisActionResult {
        for (pkg in packages) {
            val intent = context.packageManager.getLaunchIntentForPackage(pkg)
            if (intent != null) {
                return startSafeIntent(intent, "$label opened successfully.", "open_app")
            }
        }
        return JarvisActionResult(ExecutionStatus.FAILED, "$label is not installed on this device.", "open_app")
    }

    private fun launchPackageOrUrl(pkg: String, fallbackUrl: String, label: String): JarvisActionResult {
        val intent = context.packageManager.getLaunchIntentForPackage(pkg)
        if (intent != null) {
            return startSafeIntent(intent, "$label opened successfully.", "open_app")
        }
        return openSafeUrl(fallbackUrl, "$label app not installed; opened in browser.")
    }

    private fun startSafeIntent(intent: Intent, successMessage: String, toolName: String): JarvisActionResult {
        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        return try {
            context.startActivity(intent)
            JarvisActionResult(ExecutionStatus.SUCCESS, successMessage, toolName)
        } catch (e: Exception) {
            JarvisActionResult(
                status = ExecutionStatus.FAILED,
                message = "Unable to launch target: ${e.localizedMessage ?: "no compatible app"}",
                toolName = toolName
            )
        }
    }

    private fun normalizeHttpsUrl(input: String): String? {
        val trimmed = input.trim()
        if (trimmed.isBlank()) return null
        val withScheme = when {
            trimmed.startsWith("https://", ignoreCase = true) ||
                trimmed.startsWith("http://", ignoreCase = true) -> trimmed
            trimmed.contains("://") -> return null // block javascript:, file:, content:, data:
            trimmed.contains(".") && !trimmed.contains(" ") -> "https://$trimmed"
            else -> return null
        }
        val uri = runCatching { Uri.parse(withScheme) }.getOrNull() ?: return null
        val scheme = uri.scheme?.lowercase() ?: return null
        if (scheme != "http" && scheme != "https") return null
        if (uri.host.isNullOrBlank()) return null
        return withScheme
    }
}
