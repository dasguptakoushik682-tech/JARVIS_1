package com.example.ui

import android.app.Application
import android.graphics.Bitmap
import android.net.Uri
import android.util.Log
import android.view.KeyEvent
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.example.core.AiEngine
import com.example.core.DeviceController
import com.example.core.MarketRepository
import com.example.core.SecureKeyStore
import com.example.core.SystemMonitor
import com.example.core.VoiceEngine
import com.example.core.WeatherRepository
import com.example.core.WindowsCompanionClient
import com.example.data.AiProviderConfigEntity
import com.example.data.AiProviderType
import com.example.data.AppearancePrefs
import com.example.data.AssistantMode
import com.example.data.AuthorizedFileItem
import com.example.data.CoreState
import com.example.data.ExecutionStatus
import com.example.data.JarvisActionResult
import com.example.data.JarvisCloudRepository
import com.example.data.JarvisDatabase
import com.example.data.JarvisDestination
import com.example.data.JarvisRepository
import com.example.data.JarvisThemeId
import com.example.data.LaunchableApp
import com.example.data.MarketUiState
import com.example.data.MemoryEntity
import com.example.data.PendingSensitiveAction
import com.example.data.ProviderTestResult
import com.example.data.RoutineEntity
import com.example.data.SystemTelemetry
import com.example.data.VoiceLanguage
import com.example.data.WeatherUiState
import com.example.data.WindowsStatus
import com.google.firebase.firestore.FirebaseFirestoreException
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharingStarted
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.stateIn
import kotlinx.coroutines.launch
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale

private const val TAG = "JarvisViewModel"

class JarvisViewModel(application: Application) : AndroidViewModel(application) {

    private val keyStore = SecureKeyStore(application)
    private val db = JarvisDatabase.getInstance(application)
    private val repository = JarvisRepository(db.dao())
    private val systemMonitor = SystemMonitor(application)
    val deviceController = DeviceController(application)
    private val weatherRepository = WeatherRepository()
    private val marketRepository = MarketRepository()
    private val voiceEngine = VoiceEngine(application)
    private val windowsClient = WindowsCompanionClient(keyStore)
    private val aiEngine = AiEngine(keyStore)
    private val cloudRepo = JarvisCloudRepository(application)

    private val _cloudSyncStatus = MutableStateFlow("Local only")
    val cloudSyncStatus: StateFlow<String> = _cloudSyncStatus.asStateFlow()

    private var boundUid: String? = null

    // Room reactive flows
    val messages = repository.messages.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val memories = repository.memories.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val commands = repository.commands.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val routines = repository.routines.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val providers = repository.providers.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())
    val apiUsage = repository.apiUsage.stateIn(viewModelScope, SharingStarted.WhileSubscribed(5000), emptyList())

    // Navigation & HUD State
    private val _currentDestination = MutableStateFlow(JarvisDestination.HOME)
    val currentDestination: StateFlow<JarvisDestination> = _currentDestination.asStateFlow()

    private val _assistantMode = MutableStateFlow(AssistantMode.ACTIVE)
    val assistantMode: StateFlow<AssistantMode> = _assistantMode.asStateFlow()

    private val _micMuted = MutableStateFlow(false)
    val micMuted: StateFlow<Boolean> = _micMuted.asStateFlow()

    private val _speakerMuted = MutableStateFlow(false)
    val speakerMuted: StateFlow<Boolean> = _speakerMuted.asStateFlow()

    private val _coreState = MutableStateFlow(CoreState.IDLE)
    val coreState: StateFlow<CoreState> = _coreState.asStateFlow()

    private val _streamingText = MutableStateFlow("")
    val streamingText: StateFlow<String> = _streamingText.asStateFlow()

    private val _lastBanner = MutableStateFlow<Pair<ExecutionStatus, String>?>(null)
    val lastBanner: StateFlow<Pair<ExecutionStatus, String>?> = _lastBanner.asStateFlow()

    private val _telemetry = MutableStateFlow(SystemTelemetry())
    val telemetry: StateFlow<SystemTelemetry> = _telemetry.asStateFlow()

    private val _windowBrightness = MutableStateFlow<Float?>(null)
    val windowBrightness: StateFlow<Float?> = _windowBrightness.asStateFlow()

    private val _weatherState = MutableStateFlow<WeatherUiState>(WeatherUiState.Loading)
    val weatherState: StateFlow<WeatherUiState> = _weatherState.asStateFlow()

    private val _marketState = MutableStateFlow<MarketUiState>(MarketUiState.Loading)
    val marketState: StateFlow<MarketUiState> = _marketState.asStateFlow()

    private val _installedApps = MutableStateFlow<List<LaunchableApp>>(emptyList())
    val installedApps: StateFlow<List<LaunchableApp>> = _installedApps.asStateFlow()

    private val _authorizedFiles = MutableStateFlow<List<AuthorizedFileItem>>(emptyList())
    val authorizedFiles: StateFlow<List<AuthorizedFileItem>> = _authorizedFiles.asStateFlow()

    private val _visionAnalysisText = MutableStateFlow("")
    val visionAnalysisText: StateFlow<String> = _visionAnalysisText.asStateFlow()

    private val _visionBusy = MutableStateFlow(false)
    val visionBusy: StateFlow<Boolean> = _visionBusy.asStateFlow()

    private val _windowsStatus = MutableStateFlow(WindowsStatus())
    val windowsStatus: StateFlow<WindowsStatus> = _windowsStatus.asStateFlow()

    private val _pendingAction = MutableStateFlow<PendingSensitiveAction?>(null)
    val pendingAction: StateFlow<PendingSensitiveAction?> = _pendingAction.asStateFlow()

    private val _providerTestResults = MutableStateFlow<Map<String, ProviderTestResult>>(emptyMap())
    val providerTestResults: StateFlow<Map<String, ProviderTestResult>> = _providerTestResults.asStateFlow()

    private val _testingProviderId = MutableStateFlow<String?>(null)
    val testingProviderId: StateFlow<String?> = _testingProviderId.asStateFlow()

    private val _prefs = MutableStateFlow(loadPrefs())
    val prefs: StateFlow<AppearancePrefs> = _prefs.asStateFlow()

    private val _showWelcomeOverlay = MutableStateFlow(false)
    val showWelcomeOverlay: StateFlow<Boolean> = _showWelcomeOverlay.asStateFlow()

    val isListening = voiceEngine.isListening
    val isSpeaking = voiceEngine.isSpeaking
    val rmsLevel = voiceEngine.rmsLevel
    val partialTranscript = voiceEngine.partialTranscript

    private val _recentUrls = MutableStateFlow(
        listOf(
            "https://www.google.com",
            "https://www.youtube.com",
            "https://news.google.com",
            "https://github.com",
            "https://www.moneycontrol.com"
        )
    )
    val recentUrls: StateFlow<List<String>> = _recentUrls.asStateFlow()

    init {
        viewModelScope.launch {
            repository.ensureSeeded()
            if (_prefs.value.welcomeAnimationEnabled) {
                _showWelcomeOverlay.value = true
                delay(1800)
                _showWelcomeOverlay.value = false
            }
            if (_prefs.value.voiceGreetingEnabled) {
                voiceEngine.speak(
                    text = buildTimeGreeting(),
                    language = _prefs.value.voiceLanguage,
                    rate = _prefs.value.speechRate,
                    speakerMuted = _speakerMuted.value
                )
            }
        }
        viewModelScope.launch(Dispatchers.IO) {
            _installedApps.value = deviceController.listLaunchableApps()
        }
        startTelemetryLoop()
        refreshWeather()
        refreshMarkets()
        checkWindowsCompanion()
        observeVoiceStates()
    }

    private fun observeVoiceStates() {
        viewModelScope.launch {
            voiceEngine.isListening.collect { listening ->
                if (listening) _coreState.value = CoreState.LISTENING
                else if (_coreState.value == CoreState.LISTENING) updateIdleCoreState()
            }
        }
        viewModelScope.launch {
            voiceEngine.isSpeaking.collect { speaking ->
                if (speaking) _coreState.value = CoreState.SPEAKING
                else if (_coreState.value == CoreState.SPEAKING) updateIdleCoreState()
            }
        }
    }

    fun bindCloudUser(uid: String, email: String?) {
        if (uid.isBlank() || boundUid == uid) return
        boundUid = uid
        _cloudSyncStatus.value = "Cloud synced • ${email ?: uid.take(8)}"

        // Start real-time Firestore listeners only for the authenticated non-blank UID.
        viewModelScope.launch {
            cloudRepo.observeMemories(uid)
                .catch { error -> handleCloudStreamError("memories", error) }
                .collect { list ->
                    _cloudSyncStatus.value = "Synced • ${list.size} memories • ${email ?: uid.take(8)}"
                }
        }
        viewModelScope.launch {
            cloudRepo.observeRoutines(uid)
                .catch { error -> handleCloudStreamError("routines", error) }
                .collect { }
        }
        viewModelScope.launch {
            cloudRepo.observeMessages(uid)
                .catch { error -> handleCloudStreamError("messages", error) }
                .collect { }
        }
        viewModelScope.launch {
            cloudRepo.observeCommands(uid)
                .catch { error -> handleCloudStreamError("commands", error) }
                .collect { }
        }
    }

    private fun handleCloudStreamError(streamName: String, error: Throwable) {
        val firestoreError = generateSequence(error) { it.cause }
            .filterIsInstance<FirebaseFirestoreException>()
            .firstOrNull()
        if (firestoreError == null && error is CancellationException) throw error
        val message = firestoreError?.localizedMessage ?: error.localizedMessage ?: "Sync error"
        Log.e(TAG, "Cloud stream '$streamName' failed: $message", error)
        _cloudSyncStatus.value = "Sync warning ($streamName): ${message.take(64)}"
    }

    private fun mirrorMessageToCloud(role: String, content: String, providerLabel: String, statusTag: String) {
        if (boundUid.isNullOrBlank()) return
        viewModelScope.launch {
            cloudRepo.appendMessage(role, content, providerLabel, statusTag)
        }
    }

    private fun mirrorCommandToCloud(raw: String, tool: String, status: ExecutionStatus, message: String) {
        if (boundUid.isNullOrBlank()) return
        viewModelScope.launch {
            cloudRepo.appendCommandLog(raw, tool, status.name, message)
        }
    }

    private fun startTelemetryLoop() {
        viewModelScope.launch(Dispatchers.IO) {
            while (true) {
                val snap = systemMonitor.captureTelemetry()
                _telemetry.value = snap
                if (_coreState.value == CoreState.IDLE || _coreState.value == CoreState.OFFLINE || _coreState.value == CoreState.MUTED) {
                    updateIdleCoreState()
                }
                delay(4000)
            }
        }
    }

    private fun updateIdleCoreState() {
        _coreState.value = when {
            !_telemetry.value.isOnline -> CoreState.OFFLINE
            _assistantMode.value == AssistantMode.PAUSED -> CoreState.MUTED
            _micMuted.value -> CoreState.MUTED
            else -> CoreState.IDLE
        }
    }

    fun navigate(destination: JarvisDestination) {
        _currentDestination.value = destination
    }

    fun dismissBanner() {
        _lastBanner.value = null
    }

    fun toggleMicMute() {
        val next = !_micMuted.value
        _micMuted.value = next
        if (next) voiceEngine.stopListening()
        _assistantMode.value = when {
            _assistantMode.value == AssistantMode.PAUSED -> AssistantMode.PAUSED
            next -> AssistantMode.MUTED
            _speakerMuted.value -> AssistantMode.SILENT
            else -> AssistantMode.ACTIVE
        }
        updateIdleCoreState()
        showBanner(ExecutionStatus.SUCCESS, if (next) "Microphone muted." else "Microphone active.")
    }

    fun toggleSpeakerMute() {
        val next = !_speakerMuted.value
        _speakerMuted.value = next
        if (next) voiceEngine.stopSpeaking()
        _assistantMode.value = when {
            _assistantMode.value == AssistantMode.PAUSED -> AssistantMode.PAUSED
            _micMuted.value -> AssistantMode.MUTED
            next -> AssistantMode.SILENT
            else -> AssistantMode.ACTIVE
        }
        showBanner(ExecutionStatus.SUCCESS, if (next) "Speaker muted (Silent mode)." else "Voice output enabled.")
    }

    fun toggleEmergencyPause() {
        val nextPaused = _assistantMode.value != AssistantMode.PAUSED
        if (nextPaused) {
            voiceEngine.stopListening()
            voiceEngine.stopSpeaking()
            _assistantMode.value = AssistantMode.PAUSED
            _coreState.value = CoreState.MUTED
            showBanner(ExecutionStatus.SUCCESS, "Emergency Pause active. Automation halted.")
        } else {
            _assistantMode.value = if (_micMuted.value) AssistantMode.MUTED else AssistantMode.ACTIVE
            updateIdleCoreState()
            showBanner(ExecutionStatus.SUCCESS, "JARVIS resumed.")
        }
    }

    fun buildTimeGreeting(): String {
        val hour = Calendar.getInstance().get(Calendar.HOUR_OF_DAY)
        val owner = _prefs.value.ownerName.ifBlank { "Koushik" }
        return when (_prefs.value.voiceLanguage) {
            VoiceLanguage.HINDI -> when (hour) {
                in 5..11 -> "सुप्रभात, $owner!"
                in 12..16 -> "नमस्ते $owner, शुभ दोपहर!"
                in 17..20 -> "शुभ संध्या, $owner!"
                else -> "शुभ रात्रि, $owner!"
            }
            VoiceLanguage.BENGALI -> when (hour) {
                in 5..11 -> "সুপ্রভাত, $owner!"
                in 12..16 -> "শুভ দুপুর, $owner!"
                in 17..20 -> "শুভ সন্ধ্যা, $owner!"
                else -> "শুভ রাত্রি, $owner!"
            }
            else -> when (hour) {
                in 5..11 -> "Good morning, $owner!"
                in 12..16 -> "Good afternoon, $owner!"
                in 17..20 -> "Good evening, $owner!"
                else -> "Good night, $owner!"
            }
        }
    }

    fun startVoiceCommand() {
        if (_assistantMode.value == AssistantMode.PAUSED) {
            showBanner(ExecutionStatus.FAILED, "JARVIS is paused. Resume to use voice.")
            return
        }
        if (_micMuted.value) {
            showBanner(ExecutionStatus.PERMISSION_REQUIRED, "Microphone is muted. Unmute first.")
            return
        }
        voiceEngine.startListening(
            language = _prefs.value.voiceLanguage,
            onFinalResult = { spoken ->
                submitCommand(spoken)
            },
            onError = { err ->
                showBanner(ExecutionStatus.FAILED, err)
            }
        )
    }

    fun stopVoiceCommand() {
        voiceEngine.stopListening()
    }

    fun submitCommand(rawInput: String) {
        val prompt = rawInput.trim()
        if (prompt.isBlank()) return
        if (_assistantMode.value == AssistantMode.PAUSED) {
            showBanner(ExecutionStatus.FAILED, "Automation is paused. Tap Resume in top bar.")
            return
        }

        viewModelScope.launch {
            repository.addMessage(role = "user", content = prompt)
            mirrorMessageToCloud("user", prompt, "", "")

            // 1. Check fast local multilingual intent parser first (works offline too!)
            val localIntent = aiEngine.parseLocalIntent(prompt)
            if (localIntent != null) {
                executeLocalIntent(prompt, localIntent.action, localIntent.target, localIntent.numericValue)
                return@launch
            }

            // 2. Otherwise call Cloud AI (Gemini default via Firebase AI Logic / OpenAI / Claude / Custom)
            if (!_telemetry.value.isOnline) {
                val msg = "Cloud AI is unavailable because the internet connection is offline. Predefined local device commands (volume, brightness, open app, routines) still work."
                repository.addMessage("assistant", msg, providerLabel = "OFFLINE", statusTag = "OFFLINE")
                repository.logCommand(prompt, "cloud_ai", ExecutionStatus.OFFLINE, msg)
                _coreState.value = CoreState.OFFLINE
                showBanner(ExecutionStatus.OFFLINE, "Offline mode — cloud AI paused.")
                return@launch
            }

            _coreState.value = CoreState.THINKING
            _streamingText.value = ""
            try {
                val providerList = repository.getProvidersOnce()
                val history = messages.value.takeLast(12).map { it.role to it.content }
                val memorySummary = if (_prefs.value.memoryEnabled) {
                    memories.value.take(15).joinToString("\n") { "- ${it.memoryKey}: ${it.memoryValue}" }
                } else {
                    "Long-term memory is disabled."
                }
                val reply = aiEngine.chatStream(
                    prompt = prompt,
                    historyPairs = history,
                    providers = providerList,
                    fallbackEnabled = _prefs.value.fallbackEnabled,
                    ownerName = _prefs.value.ownerName,
                    memorySummary = memorySummary.ifBlank { "No saved memories yet." },
                    language = _prefs.value.voiceLanguage,
                    onPartialText = { partial ->
                        _streamingText.value = partial
                    }
                )
                _streamingText.value = ""
                val badge = if (reply.usedFallback) "${reply.providerId.uppercase()} (${reply.modelName} • fallback)" else "${reply.providerId.uppercase()} • ${reply.modelName}"
                repository.addMessage("assistant", reply.text, providerLabel = badge, statusTag = "SUCCESS")
                mirrorMessageToCloud("assistant", reply.text, badge, "SUCCESS")
                repository.recordApiCall(reply.providerId, reply.modelName, reply.tokensEstimated, reply.latencyMs, failed = false)
                repository.logCommand(prompt, "ai_chat:${reply.providerId}", ExecutionStatus.SUCCESS, "Responded in ${reply.latencyMs}ms")
                mirrorCommandToCloud(prompt, "ai_chat:${reply.providerId}", ExecutionStatus.SUCCESS, "Responded in ${reply.latencyMs}ms")
                updateIdleCoreState()
                voiceEngine.speak(reply.text, _prefs.value.voiceLanguage, _prefs.value.speechRate, _speakerMuted.value)
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _streamingText.value = ""
                _coreState.value = CoreState.ERROR
                val errText = e.localizedMessage ?: "AI request failed."
                Log.e(TAG, "AI chat failed", e)
                val primary = providers.value.firstOrNull { it.isPrimary }
                if (primary != null) {
                    repository.recordApiCall(primary.providerId, primary.selectedModel, 0, 0L, failed = true)
                }
                repository.addMessage("assistant", "AI Error: $errText", providerLabel = primary?.providerId?.uppercase() ?: "AI", statusTag = "ERROR")
                repository.logCommand(prompt, "ai_chat", ExecutionStatus.FAILED, errText)
                showBanner(ExecutionStatus.FAILED, errText.take(120))
            }
        }
    }

    private suspend fun executeLocalIntent(raw: String, action: String, target: String, numeric: Int?) {
        _coreState.value = CoreState.EXECUTING
        val result: JarvisActionResult = when (action) {
            "SET_VOLUME" -> deviceController.setMediaVolumePercent(numeric ?: 50)
            "ADJUST_VOLUME" -> deviceController.adjustMediaVolume(numeric ?: 15)
            "MUTE_VOLUME" -> deviceController.setMuted(target == "on")
            "SET_BRIGHTNESS" -> {
                val pct = (numeric ?: 60).coerceIn(5, 100)
                _windowBrightness.value = pct / 100f
                deviceController.setSystemBrightnessPercent(pct)
            }
            "ADJUST_BRIGHTNESS" -> {
                val cur = deviceController.getSystemBrightnessPercent() ?: _telemetry.value.brightnessPercent ?: 60
                val next = (cur + (numeric ?: 15)).coerceIn(5, 100)
                _windowBrightness.value = next / 100f
                deviceController.setSystemBrightnessPercent(next)
            }
            "OPEN_APP" -> deviceController.openAppByQuery(target)
            "OPEN_URL" -> {
                rememberUrl(target)
                deviceController.openSafeUrl(target)
            }
            "YOUTUBE_SEARCH" -> deviceController.openYouTubeSearch(target)
            "WEB_SEARCH" -> deviceController.openWebSearch(target)
            "MEDIA_PLAY_PAUSE" -> deviceController.dispatchMediaKey(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE)
            "MEDIA_NEXT" -> deviceController.dispatchMediaKey(KeyEvent.KEYCODE_MEDIA_NEXT)
            "MEDIA_PREV" -> deviceController.dispatchMediaKey(KeyEvent.KEYCODE_MEDIA_PREVIOUS)
            "SAVE_MEMORY" -> {
                if (!_prefs.value.memoryEnabled) {
                    JarvisActionResult(ExecutionStatus.FAILED, "Long-term memory is disabled in Privacy Settings.", "save_memory")
                } else {
                    val memKey = "Note ${SimpleDateFormat("d MMM", Locale.getDefault()).format(Date())}"
                    repository.addMemory("note", memKey, target)
                    if (!boundUid.isNullOrBlank()) {
                        cloudRepo.addMemory("note", memKey, target)
                    }
                    JarvisActionResult(ExecutionStatus.SUCCESS, "Saved to memory: \"$target\".", "save_memory")
                }
            }
            "RUN_ROUTINE" -> {
                val match = routines.value.firstOrNull { it.enabled && it.voiceTrigger.equals(target, ignoreCase = true) }
                    ?: routines.value.firstOrNull { it.enabled && target in it.name.lowercase() }
                if (match != null) {
                    executeRoutineInternal(match)
                } else {
                    JarvisActionResult(ExecutionStatus.FAILED, "Routine \"$target\" not found.", "run_routine")
                }
            }
            "DAILY_BRIEFING" -> {
                val briefing = buildDailyBriefingText()
                JarvisActionResult(ExecutionStatus.SUCCESS, briefing, "daily_briefing")
            }
            "GET_WEATHER" -> {
                refreshWeather()
                val summary = formatWeatherSummary()
                navigate(JarvisDestination.WEATHER)
                JarvisActionResult(ExecutionStatus.SUCCESS, summary, "weather_report")
            }
            "GET_MARKETS" -> {
                refreshMarkets()
                val summary = formatMarketSummary()
                navigate(JarvisDestination.MARKET)
                JarvisActionResult(ExecutionStatus.SUCCESS, summary, "market_report")
            }
            "GET_SYSTEM_STATUS" -> {
                val t = systemMonitor.captureTelemetry()
                _telemetry.value = t
                val msg = "Battery ${if (t.batteryPercent >= 0) "${t.batteryPercent}%" else "Unavailable"}${if (t.isCharging) " (Charging)" else ""} • RAM ${t.ramUsedMb}/${t.ramTotalMb} MB • Storage ${"%.1f".format(t.storageUsedGb)}/${"%.1f".format(t.storageTotalGb)} GB • Network: ${t.networkLabel} • Media Vol: ${t.volumeMediaPercent}%."
                JarvisActionResult(ExecutionStatus.SUCCESS, msg, "system_status")
            }
            "POWER_SHUTDOWN", "POWER_RESTART", "POWER_SLEEP", "POWER_LOCK" -> {
                val label = action.removePrefix("POWER_").lowercase()
                _pendingAction.value = PendingSensitiveAction(
                    title = "Confirm ${label.replaceFirstChar { it.uppercase() }}",
                    promptText = "${_prefs.value.ownerName}, are you sure you want to send a $label command to your Windows 11 laptop? Android cannot silently shut down the phone.",
                    actionType = action,
                    payload = label
                )
                JarvisActionResult(
                    ExecutionStatus.PENDING_CONFIRM,
                    "Awaiting your confirmation before sending $label command.",
                    "power_$label"
                )
            }
            else -> JarvisActionResult(ExecutionStatus.UNSUPPORTED, "Action not supported yet.", action)
        }

        _telemetry.value = systemMonitor.captureTelemetry()
        repository.logCommand(raw, result.toolName, result.status, result.message)
        mirrorCommandToCloud(raw, result.toolName, result.status, result.message)
        repository.addMessage("assistant", result.message, providerLabel = "ACTION • ${result.toolName}", statusTag = result.status.label)
        mirrorMessageToCloud("assistant", result.message, "ACTION • ${result.toolName}", result.status.label)
        showBanner(result.status, result.message.take(120))
        updateIdleCoreState()
        voiceEngine.speak(result.message, _prefs.value.voiceLanguage, _prefs.value.speechRate, _speakerMuted.value)
    }

    fun confirmPendingSensitiveAction() {
        val pending = _pendingAction.value ?: return
        _pendingAction.value = null
        viewModelScope.launch {
            if (pending.actionType.startsWith("POWER_")) {
                val powerCmd = pending.payload
                val res = windowsClient.sendCommand(_prefs.value.windowsHostUrl, "power", powerCmd)
                repository.logCommand("Confirm $powerCmd", res.toolName, res.status, res.message)
                repository.addMessage("assistant", res.message, providerLabel = "WINDOWS BRIDGE", statusTag = res.status.label)
                showBanner(res.status, res.message)
            } else if (pending.actionType == "CLEAR_ALL_DATA") {
                repository.clearChat()
                repository.clearCommands()
                repository.clearMemories()
                if (!boundUid.isNullOrBlank()) {
                    cloudRepo.clearCollection("messages")
                    cloudRepo.clearCollection("commands")
                    cloudRepo.clearCollection("memories")
                }
                showBanner(ExecutionStatus.SUCCESS, "Chat, command history, and memories cleared.")
            }
        }
    }

    fun cancelPendingAction() {
        _pendingAction.value = null
        showBanner(ExecutionStatus.SUCCESS, "Action cancelled.")
    }

    fun requestClearAllData() {
        _pendingAction.value = PendingSensitiveAction(
            title = "Clear All Local Data?",
            promptText = "This will permanently delete chat history, command logs, and saved personal memories from this device.",
            actionType = "CLEAR_ALL_DATA"
        )
    }

    // Device control helpers for UI
    fun setMediaVolume(percent: Int) {
        val res = deviceController.setMediaVolumePercent(percent)
        _telemetry.value = systemMonitor.captureTelemetry()
        logDirectAction("Set Media Volume $percent%", res)
    }

    fun setNotificationVolume(percent: Int) {
        val res = deviceController.setNotificationVolumePercent(percent)
        _telemetry.value = systemMonitor.captureTelemetry()
        logDirectAction("Set Notification Volume $percent%", res)
    }

    fun toggleAudioMute() {
        val next = !_telemetry.value.isMuted
        val res = deviceController.setMuted(next)
        _telemetry.value = systemMonitor.captureTelemetry()
        logDirectAction(if (next) "Mute Media" else "Unmute Media", res)
    }

    fun setBrightness(percent: Int) {
        val clamped = percent.coerceIn(5, 100)
        _windowBrightness.value = clamped / 100f
        val res = deviceController.setSystemBrightnessPercent(clamped)
        _telemetry.value = systemMonitor.captureTelemetry()
        showBanner(res.status, res.message)
    }

    fun openWriteSettings() = deviceController.openWriteSettingsScreen()

    fun launchApp(app: LaunchableApp) {
        val res = deviceController.openPackage(app.packageName, app.label)
        logDirectAction("Open ${app.label}", res)
    }

    fun openAppQuery(query: String) {
        val res = deviceController.openAppByQuery(query)
        logDirectAction("Open $query", res)
    }

    fun openYouTubeSearch(query: String) {
        val res = deviceController.openYouTubeSearch(query)
        logDirectAction("YouTube: $query", res)
    }

    fun dispatchMedia(keyCode: Int, label: String) {
        val res = deviceController.dispatchMediaKey(keyCode)
        logDirectAction(label, res)
    }

    fun openWebUrl(url: String) {
        val res = deviceController.openSafeUrl(url)
        if (res.status == ExecutionStatus.SUCCESS) rememberUrl(url)
        logDirectAction("Open $url", res)
    }

    fun searchWeb(query: String) {
        val res = deviceController.openWebSearch(query)
        logDirectAction("Web search: $query", res)
    }

    fun addAuthorizedFile(uri: Uri) {
        val item = deviceController.readFileMetadata(uri)
        _authorizedFiles.value = (listOf(item) + _authorizedFiles.value.filterNot { it.uriString == item.uriString }).take(30)
        showBanner(ExecutionStatus.SUCCESS, "Added ${item.displayName}")
    }

    fun openFile(item: AuthorizedFileItem) {
        val res = deviceController.openAuthorizedFile(item)
        logDirectAction("Open file ${item.displayName}", res)
    }

    fun analyzeVisionBitmap(bitmap: Bitmap, question: String) {
        viewModelScope.launch {
            if (!_telemetry.value.isOnline) {
                showBanner(ExecutionStatus.OFFLINE, "Internet required for AI image/screen analysis.")
                return@launch
            }
            _visionBusy.value = true
            _coreState.value = CoreState.THINKING
            try {
                val reply = aiEngine.analyzeImage(bitmap, question, repository.getProvidersOnce())
                _visionAnalysisText.value = reply.text
                repository.recordApiCall(reply.providerId, reply.modelName, reply.tokensEstimated, reply.latencyMs, failed = false)
                repository.addMessage("assistant", "Vision Analysis:\n${reply.text}", providerLabel = "${reply.providerId.uppercase()} VISION • ${reply.modelName}", statusTag = "SUCCESS")
                showBanner(ExecutionStatus.SUCCESS, "Image analyzed in ${reply.latencyMs}ms.")
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                _visionAnalysisText.value = "Analysis error: ${e.localizedMessage ?: "unknown error"}"
                showBanner(ExecutionStatus.FAILED, "Vision analysis failed.")
            } finally {
                _visionBusy.value = false
                updateIdleCoreState()
            }
        }
    }

    // Weather & Market
    fun refreshWeather() {
        viewModelScope.launch {
            _weatherState.value = WeatherUiState.Loading
            val p = _prefs.value
            weatherRepository.fetchWeather(p.locationName, p.locationLat, p.locationLon)
                .onSuccess { _weatherState.value = WeatherUiState.Success(it) }
                .onFailure { _weatherState.value = WeatherUiState.Error(it.localizedMessage ?: "Weather unavailable.") }
        }
    }

    fun refreshMarkets() {
        viewModelScope.launch {
            _marketState.value = MarketUiState.Loading
            val (quotes, stamp) = marketRepository.fetchMarkets()
            _marketState.value = MarketUiState.Success(quotes, stamp)
        }
    }

    fun speakDailyBriefing() {
        val text = buildDailyBriefingText()
        viewModelScope.launch {
            repository.addMessage("assistant", text, providerLabel = "DAILY BRIEFING", statusTag = "SUCCESS")
        }
        voiceEngine.speak(text, _prefs.value.voiceLanguage, _prefs.value.speechRate, _speakerMuted.value)
        showBanner(ExecutionStatus.SUCCESS, "Daily briefing ready.")
    }

    fun speakText(text: String) {
        voiceEngine.speak(text, _prefs.value.voiceLanguage, _prefs.value.speechRate, _speakerMuted.value)
    }

    private fun buildDailyBriefingText(): String {
        val greeting = buildTimeGreeting()
        val nowTime = SimpleDateFormat("hh:mm a", Locale.getDefault()).format(Date())
        val nowDate = SimpleDateFormat("EEEE, d MMMM yyyy", Locale.getDefault()).format(Date())
        val weather = formatWeatherSummary()
        val markets = formatMarketSummary()
        val t = _telemetry.value
        return "$greeting It is $nowTime on $nowDate. $weather $markets Battery is ${if (t.batteryPercent >= 0) "${t.batteryPercent}%" else "unavailable"}, network: ${t.networkLabel}."
    }

    private fun formatWeatherSummary(): String {
        return when (val s = _weatherState.value) {
            is WeatherUiState.Success -> {
                val d = s.data
                "In ${d.locationName}, it is ${"%.1f".format(d.temperatureC)}°C with ${d.condition}, humidity ${d.humidityPercent}%, rain chance ${d.rainProbPercent}% (source: ${d.source}, updated ${d.updatedAt})."
            }
            is WeatherUiState.Error -> "Live weather is currently unavailable (${s.message})."
            WeatherUiState.Loading -> "Weather data is still loading."
        }
    }

    private fun formatMarketSummary(): String {
        return when (val s = _marketState.value) {
            is MarketUiState.Success -> {
                val highlights = s.quotes.filter { it.available && it.symbol in listOf("^NSEI", "^BSESN", "BTC", "GC=F") }
                if (highlights.isEmpty()) "Market quotes are currently unavailable."
                else "Markets (delayed): " + highlights.joinToString(", ") { q ->
                    val pct = q.changePercent?.let { "${if (it >= 0) "+" else ""}${"%.2f".format(it)}%" } ?: "n/a"
                    "${q.name} ${"%.1f".format(q.price ?: 0.0)} ($pct)"
                } + "."
            }
            else -> "Market summary is currently unavailable."
        }
    }

    // Memory & Routines
    fun addMemory(category: String, key: String, value: String) {
        if (key.isBlank() || value.isBlank()) return
        viewModelScope.launch {
            repository.addMemory(category, key.trim(), value.trim())
            val synced = if (!boundUid.isNullOrBlank()) {
                val res = cloudRepo.addMemory(category, key.trim(), value.trim())
                if (res.isFailure) {
                    showBanner(ExecutionStatus.FAILED, "Saved locally; cloud sync failed.")
                    return@launch
                }
                true
            } else false
            showBanner(ExecutionStatus.SUCCESS, if (synced) "Memory saved & synced." else "Memory saved locally.")
        }
    }

    fun updateMemory(memory: MemoryEntity) {
        viewModelScope.launch {
            repository.updateMemory(memory.copy(updatedAt = System.currentTimeMillis()))
            showBanner(ExecutionStatus.SUCCESS, "Memory updated.")
        }
    }

    fun deleteMemory(id: Long) {
        viewModelScope.launch {
            repository.deleteMemory(id)
        }
    }

    fun clearChatHistory() {
        viewModelScope.launch {
            repository.clearChat()
            if (!boundUid.isNullOrBlank()) cloudRepo.clearCollection("messages")
            showBanner(ExecutionStatus.SUCCESS, "Chat history cleared.")
        }
    }

    fun clearCommandHistory() {
        viewModelScope.launch {
            repository.clearCommands()
            if (!boundUid.isNullOrBlank()) cloudRepo.clearCollection("commands")
            showBanner(ExecutionStatus.SUCCESS, "Command history cleared.")
        }
    }

    fun saveRoutine(routine: RoutineEntity) {
        viewModelScope.launch {
            repository.saveRoutine(routine)
            val synced = if (!boundUid.isNullOrBlank()) {
                val res = cloudRepo.saveRoutine(
                    name = routine.name,
                    voiceTrigger = routine.voiceTrigger,
                    description = routine.description,
                    targetVolumePercent = routine.targetVolumePercent,
                    targetBrightnessPercent = routine.targetBrightnessPercent,
                    launchUrl = routine.launchUrl,
                    launchPackage = routine.launchPackage,
                    enabled = routine.enabled
                )
                if (res.isFailure) {
                    showBanner(ExecutionStatus.FAILED, "Routine \"${routine.name}\" saved locally; cloud sync failed.")
                    return@launch
                }
                true
            } else false
            showBanner(ExecutionStatus.SUCCESS, if (synced) "Routine \"${routine.name}\" saved & synced." else "Routine \"${routine.name}\" saved locally.")
        }
    }

    fun deleteRoutine(id: Long) {
        viewModelScope.launch {
            repository.deleteRoutine(id)
        }
    }

    fun runRoutine(routine: RoutineEntity) {
        viewModelScope.launch {
            val res = executeRoutineInternal(routine)
            logDirectAction("Routine: ${routine.name}", res)
        }
    }

    private fun executeRoutineInternal(routine: RoutineEntity): JarvisActionResult {
        val actions = mutableListOf<String>()
        routine.targetVolumePercent?.let {
            deviceController.setMediaVolumePercent(it)
            actions.add("volume $it%")
        }
        routine.targetBrightnessPercent?.let {
            _windowBrightness.value = it.coerceIn(5, 100) / 100f
            deviceController.setSystemBrightnessPercent(it)
            actions.add("brightness $it%")
        }
        if (routine.launchUrl.isNotBlank()) {
            deviceController.openSafeUrl(routine.launchUrl)
            actions.add("opened link")
        } else if (routine.launchPackage.isNotBlank()) {
            deviceController.openPackage(routine.launchPackage, routine.name)
            actions.add("launched app")
        }
        _telemetry.value = systemMonitor.captureTelemetry()
        val summary = if (actions.isEmpty()) "Routine ready (no actions configured)." else "${routine.name} executed: ${actions.joinToString(", ")}."
        return JarvisActionResult(ExecutionStatus.SUCCESS, summary, "run_routine")
    }

    // AI Providers & API Key Vault
    fun saveProviderConfig(
        providerId: String,
        endpointUrl: String,
        selectedModel: String,
        newApiKey: String?
    ) {
        viewModelScope.launch {
            if (!newApiKey.isNullOrBlank()) {
                val slot = slotFor(providerId)
                if (slot != null) keyStore.putSecret(slot, newApiKey.trim())
            }
            val existing = repository.getProvider(providerId) ?: return@launch
            val hasKey = slotFor(providerId)?.let { keyStore.hasSecret(it) } ?: true
            val status = when {
                providerId == AiProviderType.GEMINI.id -> "Ready"
                providerId == AiProviderType.CUSTOM.id && endpointUrl.isBlank() -> "Untested"
                !hasKey && providerId != AiProviderType.CUSTOM.id -> "Key Required"
                else -> "Untested"
            }
            repository.upsertProvider(
                existing.copy(
                    endpointUrl = endpointUrl.trim(),
                    selectedModel = selectedModel.trim(),
                    connectionStatus = status
                )
            )
            showBanner(ExecutionStatus.SUCCESS, "${existing.displayName} configuration saved.")
        }
    }

    fun removeProviderKey(providerId: String) {
        viewModelScope.launch {
            slotFor(providerId)?.let { keyStore.removeSecret(it) }
            val existing = repository.getProvider(providerId) ?: return@launch
            repository.upsertProvider(existing.copy(connectionStatus = "Key Required"))
            showBanner(ExecutionStatus.SUCCESS, "Key removed from secure Keystore.")
        }
    }

    fun maskedKeyPreview(providerId: String): String {
        val slot = slotFor(providerId) ?: return "Managed by Firebase App Check"
        val preview = keyStore.maskedPreview(slot)
        if (providerId == AiProviderType.GROQ.id && preview == "Not configured" && keyStore.hasSecret(SecureKeyStore.SLOT_CUSTOM_KEY)) {
            return "Using saved Custom key (${keyStore.maskedPreview(SecureKeyStore.SLOT_CUSTOM_KEY)})"
        }
        return preview
    }

    fun setPrimaryProvider(providerId: String) {
        viewModelScope.launch {
            repository.setPrimary(providerId)
            showBanner(ExecutionStatus.SUCCESS, "Primary AI provider updated.")
        }
    }

    fun setFallbackProvider(providerId: String?) {
        viewModelScope.launch {
            repository.setFallback(providerId)
            showBanner(ExecutionStatus.SUCCESS, if (providerId != null) "Fallback provider set." else "Fallback disabled.")
        }
    }

    fun testProviderConnection(config: AiProviderConfigEntity) {
        viewModelScope.launch {
            _testingProviderId.value = config.providerId
            val result = aiEngine.testConnection(config)
            _providerTestResults.value = _providerTestResults.value + (config.providerId to result)
            repository.upsertProvider(
                config.copy(
                    selectedModel = result.resolvedModel ?: config.selectedModel,
                    connectionStatus = result.statusLabel,
                    lastTestedAt = System.currentTimeMillis(),
                    lastError = if (result.success) "" else result.message
                )
            )
            _testingProviderId.value = null
            showBanner(if (result.success) ExecutionStatus.SUCCESS else ExecutionStatus.FAILED, result.message.take(120))
        }
    }

    fun clearApiUsage() {
        viewModelScope.launch {
            repository.clearUsage()
            showBanner(ExecutionStatus.SUCCESS, "API usage counters reset.")
        }
    }

    // Windows Companion
    fun saveWindowsCompanion(hostUrl: String, token: String?) {
        updatePrefs { it.copy(windowsHostUrl = hostUrl.trim()) }
        if (!token.isNullOrBlank()) {
            keyStore.putSecret(SecureKeyStore.SLOT_WINDOWS_TOKEN, token.trim())
        }
        checkWindowsCompanion()
    }

    fun checkWindowsCompanion() {
        viewModelScope.launch {
            _windowsStatus.value = windowsClient.ping(_prefs.value.windowsHostUrl)
        }
    }

    fun sendWindowsCommand(action: String, target: String = "") {
        if (action == "power") {
            _pendingAction.value = PendingSensitiveAction(
                title = "Confirm Windows ${target.replaceFirstChar { it.uppercase() }}",
                promptText = "Send $target command to your paired Windows 11 laptop?",
                actionType = "POWER_${target.uppercase()}",
                payload = target
            )
            return
        }
        viewModelScope.launch {
            val res = windowsClient.sendCommand(_prefs.value.windowsHostUrl, action, target)
            logDirectAction("Windows: $action $target", res)
        }
    }

    // Preferences
    fun updatePrefs(transform: (AppearancePrefs) -> AppearancePrefs) {
        val next = transform(_prefs.value)
        _prefs.value = next
        savePrefs(next)
    }

    fun updateLocation(name: String, lat: Double, lon: Double) {
        updatePrefs { it.copy(locationName = name, locationLat = lat, locationLon = lon) }
        refreshWeather()
    }

    val ttsWarning: StateFlow<String?> get() = voiceEngine.ttsWarning

    fun testVoiceOutput() {
        voiceEngine.testVoice(_prefs.value.voiceLanguage, _prefs.value.speechRate)
    }

    private fun slotFor(providerId: String): String? = when (providerId) {
        AiProviderType.GROQ.id -> SecureKeyStore.SLOT_GROQ_KEY
        AiProviderType.OPENAI.id -> SecureKeyStore.SLOT_OPENAI_KEY
        AiProviderType.CLAUDE.id -> SecureKeyStore.SLOT_CLAUDE_KEY
        AiProviderType.CUSTOM.id -> SecureKeyStore.SLOT_CUSTOM_KEY
        else -> null
    }

    private fun rememberUrl(url: String) {
        val clean = url.trim()
        if (clean.startsWith("http")) {
            _recentUrls.value = (listOf(clean) + _recentUrls.value.filterNot { it == clean }).take(10)
        }
    }

    private fun logDirectAction(raw: String, res: JarvisActionResult) {
        viewModelScope.launch {
            repository.logCommand(raw, res.toolName, res.status, res.message)
            mirrorCommandToCloud(raw, res.toolName, res.status, res.message)
        }
        showBanner(res.status, res.message)
    }

    private fun showBanner(status: ExecutionStatus, text: String) {
        _lastBanner.value = status to text
    }

    private fun loadPrefs(): AppearancePrefs {
        val themeName = keyStore.getPreference("theme_id", JarvisThemeId.STARK_BLUE.name)
        val langName = keyStore.getPreference("voice_lang", VoiceLanguage.AUTO.name)
        return AppearancePrefs(
            themeId = runCatching { JarvisThemeId.valueOf(themeName) }.getOrDefault(JarvisThemeId.STARK_BLUE),
            customPrimaryHex = keyStore.getPreference("custom_primary", 0xFF00D4FF.toString()).toLongOrNull() ?: 0xFF00D4FF,
            customSecondaryHex = keyStore.getPreference("custom_secondary", 0xFF38F6FF.toString()).toLongOrNull() ?: 0xFF38F6FF,
            customAccentHex = keyStore.getPreference("custom_accent", 0xFF7C3AED.toString()).toLongOrNull() ?: 0xFF7C3AED,
            customBgHex = keyStore.getPreference("custom_bg", 0xFF030A18.toString()).toLongOrNull() ?: 0xFF030A18,
            reducedAnimations = keyStore.getBoolean("reduced_anim", false),
            welcomeAnimationEnabled = keyStore.getBoolean("welcome_anim", true),
            voiceGreetingEnabled = keyStore.getBoolean("voice_greeting", false),
            dailyBriefingEnabled = keyStore.getBoolean("daily_briefing", true),
            memoryEnabled = keyStore.getBoolean("memory_enabled", true),
            continuousMode = keyStore.getBoolean("continuous_mode", false),
            fallbackEnabled = keyStore.getBoolean("fallback_enabled", true),
            voiceLanguage = runCatching { VoiceLanguage.valueOf(langName) }.getOrDefault(VoiceLanguage.AUTO),
            speechRate = keyStore.getFloat("speech_rate", 1.0f),
            ownerName = keyStore.getPreference("owner_name", "Koushik"),
            assistantName = keyStore.getPreference("assistant_name", "JARVIS"),
            locationName = keyStore.getPreference("location_name", "Siliguri, West Bengal, India"),
            locationLat = keyStore.getPreference("location_lat", "26.7271").toDoubleOrNull() ?: 26.7271,
            locationLon = keyStore.getPreference("location_lon", "88.3953").toDoubleOrNull() ?: 88.3953,
            windowsHostUrl = keyStore.getPreference("windows_host", "")
        )
    }

    private fun savePrefs(p: AppearancePrefs) {
        keyStore.putPreference("theme_id", p.themeId.name)
        keyStore.putPreference("custom_primary", p.customPrimaryHex.toString())
        keyStore.putPreference("custom_secondary", p.customSecondaryHex.toString())
        keyStore.putPreference("custom_accent", p.customAccentHex.toString())
        keyStore.putPreference("custom_bg", p.customBgHex.toString())
        keyStore.putBoolean("reduced_anim", p.reducedAnimations)
        keyStore.putBoolean("welcome_anim", p.welcomeAnimationEnabled)
        keyStore.putBoolean("voice_greeting", p.voiceGreetingEnabled)
        keyStore.putBoolean("daily_briefing", p.dailyBriefingEnabled)
        keyStore.putBoolean("memory_enabled", p.memoryEnabled)
        keyStore.putBoolean("continuous_mode", p.continuousMode)
        keyStore.putBoolean("fallback_enabled", p.fallbackEnabled)
        keyStore.putPreference("voice_lang", p.voiceLanguage.name)
        keyStore.putFloat("speech_rate", p.speechRate)
        keyStore.putPreference("owner_name", p.ownerName)
        keyStore.putPreference("assistant_name", p.assistantName)
        keyStore.putPreference("location_name", p.locationName)
        keyStore.putPreference("location_lat", p.locationLat.toString())
        keyStore.putPreference("location_lon", p.locationLon.toString())
        keyStore.putPreference("windows_host", p.windowsHostUrl)
    }

    override fun onCleared() {
        super.onCleared()
        voiceEngine.release()
    }
}
