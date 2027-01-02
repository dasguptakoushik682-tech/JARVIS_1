package com.example.data

enum class JarvisDestination(val route: String, val label: String) {
    HOME("home", "Home"),
    APPS("apps", "Apps"),
    MEDIA("media", "Media"),
    BROWSER("browser", "Browser"),
    FILES("files", "Files"),
    MARKET("market", "Market"),
    WEATHER("weather", "Weather"),
    MEMORY("memory", "Memory"),
    SETTINGS("settings", "Settings")
}

enum class CoreState(val displayLabel: String) {
    IDLE("IDLE"),
    LISTENING("LISTENING"),
    THINKING("THINKING"),
    SPEAKING("SPEAKING"),
    EXECUTING("EXECUTING"),
    ERROR("ERROR"),
    MUTED("MUTED"),
    OFFLINE("OFFLINE")
}

enum class AssistantMode(val displayLabel: String) {
    ACTIVE("ACTIVE"),
    BACKGROUND("BACKGROUND"),
    MUTED("MUTED"),
    SILENT("SILENT"),
    PAUSED("PAUSED")
}

enum class JarvisThemeId(val displayName: String) {
    STARK_BLUE("Stark Blue"),
    IRON_RED("Iron Red"),
    MATRIX_GREEN("Matrix Green"),
    CYBERPUNK_PURPLE("Cyberpunk Purple"),
    MINIMAL_WHITE("Minimal White"),
    DARK_BLACK("Dark Black"),
    CUSTOM("Custom Theme")
}

enum class VoiceLanguage(val code: String, val bcp47: String, val label: String) {
    AUTO("auto", "en-IN", "Auto (EN/HI/BN)"),
    ENGLISH("en", "en-IN", "English"),
    HINDI("hi", "hi-IN", "हिन्दी (Hindi)"),
    BENGALI("bn", "bn-IN", "বাংলা (Bengali)")
}

enum class AiProviderType(val id: String, val displayName: String, val requiresKey: Boolean) {
    GEMINI("gemini", "Google Gemini", false),
    GROQ("groq", "Groq", true),
    OPENAI("openai", "OpenAI", true),
    CLAUDE("claude", "Anthropic Claude", true),
    CUSTOM("custom", "Custom API", false)
}

enum class ExecutionStatus(val label: String) {
    SUCCESS("SUCCESS"),
    FAILED("FAILED"),
    PERMISSION_REQUIRED("PERMISSION REQUIRED"),
    UNSUPPORTED("UNSUPPORTED"),
    OFFLINE("OFFLINE"),
    PENDING_CONFIRM("AWAITING CONFIRM")
}

data class SystemTelemetry(
    val batteryPercent: Int = -1,
    val isCharging: Boolean = false,
    val batteryTempC: Float? = null,
    val ramUsedMb: Long = 0,
    val ramTotalMb: Long = 0,
    val storageUsedGb: Float = 0f,
    val storageTotalGb: Float = 0f,
    val cpuCores: Int = 0,
    val cpuLoadPercent: Int? = null,
    val networkLabel: String = "Checking…",
    val isOnline: Boolean = true,
    val volumeMediaPercent: Int = 0,
    val volumeNotificationPercent: Int = 0,
    val isMuted: Boolean = false,
    val brightnessPercent: Int? = null,
    val canWriteSettings: Boolean = false,
    val deviceModel: String = ""
)

data class WeatherDay(
    val dateLabel: String,
    val condition: String,
    val code: Int,
    val tempMaxC: Double,
    val tempMinC: Double,
    val rainProbPercent: Int
)

data class WeatherData(
    val locationName: String,
    val temperatureC: Double,
    val feelsLikeC: Double,
    val condition: String,
    val weatherCode: Int,
    val humidityPercent: Int,
    val windKmh: Double,
    val rainProbPercent: Int,
    val isDay: Boolean,
    val daily: List<WeatherDay>,
    val source: String = "Open-Meteo",
    val updatedAt: String = ""
)

sealed interface WeatherUiState {
    data object Loading : WeatherUiState
    data class Success(val data: WeatherData) : WeatherUiState
    data class Error(val message: String) : WeatherUiState
}

data class MarketQuote(
    val symbol: String,
    val name: String,
    val category: String,
    val price: Double?,
    val change: Double?,
    val changePercent: Double?,
    val currency: String,
    val delayedLabel: String,
    val available: Boolean,
    val updatedAt: String
)

sealed interface MarketUiState {
    data object Loading : MarketUiState
    data class Success(val quotes: List<MarketQuote>, val updatedAt: String) : MarketUiState
    data class Error(val message: String) : MarketUiState
}

data class LaunchableApp(
    val packageName: String,
    val label: String
)

data class AuthorizedFileItem(
    val uriString: String,
    val displayName: String,
    val mimeType: String,
    val sizeBytes: Long,
    val addedAt: Long = System.currentTimeMillis()
)

data class PendingSensitiveAction(
    val title: String,
    val promptText: String,
    val actionType: String,
    val payload: String = ""
)

data class AppearancePrefs(
    val themeId: JarvisThemeId = JarvisThemeId.STARK_BLUE,
    val customPrimaryHex: Long = 0xFF00D4FF,
    val customSecondaryHex: Long = 0xFF38F6FF,
    val customAccentHex: Long = 0xFF7C3AED,
    val customBgHex: Long = 0xFF030A18,
    val reducedAnimations: Boolean = false,
    val welcomeAnimationEnabled: Boolean = true,
    val voiceGreetingEnabled: Boolean = false,
    val dailyBriefingEnabled: Boolean = true,
    val memoryEnabled: Boolean = true,
    val continuousMode: Boolean = false,
    val fallbackEnabled: Boolean = true,
    val voiceLanguage: VoiceLanguage = VoiceLanguage.AUTO,
    val speechRate: Float = 1.0f,
    val ownerName: String = "Koushik",
    val assistantName: String = "JARVIS",
    val locationName: String = "Siliguri, West Bengal, India",
    val locationLat: Double = 26.7271,
    val locationLon: Double = 88.3953,
    val windowsHostUrl: String = ""
)

data class JarvisActionResult(
    val status: ExecutionStatus,
    val message: String,
    val toolName: String
)

data class AiReply(
    val text: String,
    val providerId: String,
    val modelName: String,
    val tokensEstimated: Int,
    val latencyMs: Long,
    val usedFallback: Boolean = false,
    val commandIntent: ParsedIntent? = null
)

data class ParsedIntent(
    val action: String,
    val target: String = "",
    val numericValue: Int? = null,
    val spokenReply: String = ""
)

data class ProviderTestResult(
    val success: Boolean,
    val statusLabel: String,
    val message: String,
    val latencyMs: Long,
    val resolvedModel: String? = null
)

data class WindowsStatus(
    val configured: Boolean = false,
    val connected: Boolean = false,
    val hostUrl: String = "",
    val statusMessage: String = "Not paired — configure Windows Companion URL in Settings.",
    val pcCpuPercent: Int? = null,
    val pcGpuPercent: Int? = null,
    val pcRamPercent: Int? = null
)
