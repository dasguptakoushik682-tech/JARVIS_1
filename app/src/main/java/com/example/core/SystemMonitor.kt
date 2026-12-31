package com.example.core

import android.app.ActivityManager
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.media.AudioManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.BatteryManager
import android.os.Build
import android.os.Environment
import android.os.StatFs
import android.provider.Settings
import com.example.data.SystemTelemetry
import java.io.RandomAccessFile
import kotlin.math.roundToInt

class SystemMonitor(private val context: Context) {

    fun captureTelemetry(): SystemTelemetry {
        // Battery
        val batteryIntent = context.registerReceiver(null, IntentFilter(Intent.ACTION_BATTERY_CHANGED))
        val level = batteryIntent?.getIntExtra(BatteryManager.EXTRA_LEVEL, -1) ?: -1
        val scale = batteryIntent?.getIntExtra(BatteryManager.EXTRA_SCALE, 100) ?: 100
        val batteryPct = if (level >= 0 && scale > 0) ((level * 100f) / scale).roundToInt() else -1
        val status = batteryIntent?.getIntExtra(BatteryManager.EXTRA_STATUS, -1) ?: -1
        val isCharging = status == BatteryManager.BATTERY_STATUS_CHARGING ||
            status == BatteryManager.BATTERY_STATUS_FULL
        val rawTemp = batteryIntent?.getIntExtra(BatteryManager.EXTRA_TEMPERATURE, Int.MIN_VALUE)
        val tempC = if (rawTemp != null && rawTemp != Int.MIN_VALUE) rawTemp / 10f else null

        // RAM
        val activityManager = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
        val memInfo = ActivityManager.MemoryInfo()
        activityManager?.getMemoryInfo(memInfo)
        val totalMb = memInfo.totalMem / (1024L * 1024L)
        val availMb = memInfo.availMem / (1024L * 1024L)
        val usedMb = (totalMb - availMb).coerceAtLeast(0L)

        // Storage
        val statFs = StatFs(Environment.getDataDirectory().path)
        val totalBytes = statFs.totalBytes.toDouble()
        val availBytes = statFs.availableBytes.toDouble()
        val gb = 1024.0 * 1024.0 * 1024.0
        val storageTotalGb = (totalBytes / gb).toFloat()
        val storageUsedGb = ((totalBytes - availBytes) / gb).toFloat().coerceAtLeast(0f)

        // CPU Cores & optional load reading (modern Android restricts /proc/stat)
        val cores = Runtime.getRuntime().availableProcessors()
        val cpuLoad = readProcStatSafely()

        // Network
        val (online, netLabel) = readNetworkStatus()

        // Volume
        val audio = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        val mediaPct = if (audio != null) {
            val max = audio.getStreamMaxVolume(AudioManager.STREAM_MUSIC).coerceAtLeast(1)
            val cur = audio.getStreamVolume(AudioManager.STREAM_MUSIC)
            ((cur * 100f) / max).roundToInt()
        } else 0
        val notifPct = if (audio != null) {
            val max = audio.getStreamMaxVolume(AudioManager.STREAM_NOTIFICATION).coerceAtLeast(1)
            val cur = audio.getStreamVolume(AudioManager.STREAM_NOTIFICATION)
            ((cur * 100f) / max).roundToInt()
        } else 0
        val isMuted = audio?.let {
            it.getStreamVolume(AudioManager.STREAM_MUSIC) == 0
        } ?: false

        // Brightness
        val rawBrightness = runCatching {
            Settings.System.getInt(context.contentResolver, Settings.System.SCREEN_BRIGHTNESS)
        }.getOrNull()
        val brightnessPct = rawBrightness?.let { ((it.coerceIn(0, 255) * 100f) / 255f).roundToInt() }
        val canWriteSettings = Settings.System.canWrite(context)

        return SystemTelemetry(
            batteryPercent = batteryPct,
            isCharging = isCharging,
            batteryTempC = tempC,
            ramUsedMb = usedMb,
            ramTotalMb = totalMb,
            storageUsedGb = storageUsedGb,
            storageTotalGb = storageTotalGb,
            cpuCores = cores,
            cpuLoadPercent = cpuLoad,
            networkLabel = netLabel,
            isOnline = online,
            volumeMediaPercent = mediaPct,
            volumeNotificationPercent = notifPct,
            isMuted = isMuted,
            brightnessPercent = brightnessPct,
            canWriteSettings = canWriteSettings,
            deviceModel = "${Build.MANUFACTURER} ${Build.MODEL}"
        )
    }

    private fun readNetworkStatus(): Pair<Boolean, String> {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager
            ?: return false to "Unavailable"
        val network = cm.activeNetwork ?: return false to "Offline"
        val caps = cm.getNetworkCapabilities(network) ?: return false to "Offline"
        val hasInternet = caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        if (!hasInternet) return false to "No Internet"
        return when {
            caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) -> true to "Wi-Fi"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_CELLULAR) -> true to "Cellular"
            caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) -> true to "Ethernet"
            else -> true to "Online"
        }
    }

    private fun readProcStatSafely(): Int? {
        return try {
            RandomAccessFile("/proc/stat", "r").use { raf ->
                val line1 = raf.readLine()?.split(Regex("\\s+")) ?: return null
                if (line1.size < 5 || line1[0] != "cpu") return null
                val idle1 = line1[4].toLong()
                val total1 = line1.drop(1).take(7).sumOf { it.toLongOrNull() ?: 0L }
                Thread.sleep(60)
                raf.seek(0)
                val line2 = raf.readLine()?.split(Regex("\\s+")) ?: return null
                val idle2 = line2[4].toLong()
                val total2 = line2.drop(1).take(7).sumOf { it.toLongOrNull() ?: 0L }
                val deltaTotal = (total2 - total1).coerceAtLeast(1L)
                val deltaIdle = (idle2 - idle1).coerceAtLeast(0L)
                (((deltaTotal - deltaIdle) * 100f) / deltaTotal).roundToInt().coerceIn(0, 100)
            }
        } catch (_: Exception) {
            null
        }
    }
}
