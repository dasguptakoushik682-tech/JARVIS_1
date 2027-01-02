package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.DeleteForever
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Slider
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.platform.LocalContext
import androidx.credentials.CredentialManager
import com.google.firebase.Firebase
import com.google.firebase.auth.auth
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.data.AiProviderConfigEntity
import com.example.data.AiProviderType
import com.example.data.JarvisThemeId
import com.example.data.VoiceLanguage
import com.example.ui.JarvisViewModel
import com.example.ui.components.GlassPanel
import com.example.ui.components.HudSectionTitle
import com.example.ui.components.StatusPill
import com.example.ui.theme.LocalJarvisPalette

@Composable
fun SettingsScreen(viewModel: JarvisViewModel) {
    val palette = LocalJarvisPalette.current
    val prefs by viewModel.prefs.collectAsStateWithLifecycle()
    val providers by viewModel.providers.collectAsStateWithLifecycle()
    val usage by viewModel.apiUsage.collectAsStateWithLifecycle()
    val testResults by viewModel.providerTestResults.collectAsStateWithLifecycle()
    val testingId by viewModel.testingProviderId.collectAsStateWithLifecycle()
    val windowsStatus by viewModel.windowsStatus.collectAsStateWithLifecycle()

    var editingProvider by remember { mutableStateOf<AiProviderConfigEntity?>(null) }
    var winUrlInput by remember(prefs.windowsHostUrl) { mutableStateOf(prefs.windowsHostUrl) }
    var winTokenInput by remember { mutableStateOf("") }

    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val credentialManager = remember(context) { CredentialManager.create(context) }
    val currentUser = remember { Firebase.auth.currentUser }
    val cloudSyncStatus by viewModel.cloudSyncStatus.collectAsStateWithLifecycle()
    val ttsWarning by viewModel.ttsWarning.collectAsStateWithLifecycle()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // 0. GOOGLE ACCOUNT & CLOUD FIRESTORE SYNC
        item {
            HudSectionTitle(
                title = "Account & Cloud Sync",
                trailing = { StatusPill("FIRESTORE", palette.success) }
            )
            Spacer(modifier = Modifier.height(6.dp))
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                Text(
                    text = currentUser?.email ?: "Signed in",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                    color = palette.onBackground
                )
                Text(
                    text = cloudSyncStatus,
                    style = MaterialTheme.typography.labelSmall,
                    color = palette.secondary
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedButton(
                    onClick = { jarvisSignOut(credentialManager, scope) },
                    modifier = Modifier.fillMaxWidth().testTag("settings_sign_out_btn")
                ) {
                    Text("Sign Out", color = palette.danger)
                }
            }
        }

        // 1. AI PROVIDERS & API MANAGEMENT (CRITICAL — NO OLLAMA)
        item {
            HudSectionTitle(
                title = "AI Providers & API Management",
                trailing = { StatusPill("NO OLLAMA", palette.success) }
            )
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                "Google Gemini is active by default via Firebase AI Logic (no API key needed). Optional third-party keys are encrypted with the Android Keystore.",
                style = MaterialTheme.typography.bodyMedium,
                color = palette.onSurfaceMuted
            )
        }

        items(providers, key = { it.providerId }) { provider ->
            val testResult = testResults[provider.providerId]
            val isTesting = testingId == provider.providerId
            val isGemini = provider.providerId == AiProviderType.GEMINI.id
            val statusColor = when {
                provider.connectionStatus == "Connected" || provider.connectionStatus == "Ready" -> palette.success
                provider.connectionStatus == "Key Required" -> palette.warning
                provider.connectionStatus == "Untested" -> palette.onSurfaceMuted
                else -> palette.danger
            }
            GlassPanel(
                modifier = Modifier.fillMaxWidth(),
                borderColor = if (provider.isPrimary) palette.primary else palette.borderGlow
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(provider.displayName, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = palette.onBackground)
                        Text(
                            "Model: Automatic (managed by JARVIS)",
                            style = MaterialTheme.typography.labelSmall,
                            color = palette.secondary
                        )
                    }
                    StatusPill(provider.connectionStatus.uppercase(), statusColor)
                }
                Spacer(modifier = Modifier.height(6.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (provider.isPrimary) StatusPill("PRIMARY", palette.primary)
                    if (provider.isFallback) StatusPill("FALLBACK", palette.warning)
                }
                Spacer(modifier = Modifier.height(6.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(if (isGemini) Icons.Outlined.Shield else Icons.Outlined.Key, null, tint = palette.onSurfaceMuted, modifier = Modifier.size(14.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        viewModel.maskedKeyPreview(provider.providerId),
                        style = MaterialTheme.typography.labelSmall,
                        color = palette.onSurfaceMuted
                    )
                }
                if (testResult != null) {
                    Spacer(modifier = Modifier.height(4.dp))
                    Text(
                        testResult.message,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (testResult.success) palette.success else palette.danger
                    )
                }
                Spacer(modifier = Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(
                        onClick = { viewModel.testProviderConnection(provider) },
                        enabled = !isTesting,
                        modifier = Modifier.weight(1f).testTag("test_provider_${provider.providerId}")
                    ) {
                        if (isTesting) CircularProgressIndicator(modifier = Modifier.size(14.dp), strokeWidth = 2.dp)
                        else Text("Test")
                    }
                    OutlinedButton(
                        onClick = { editingProvider = provider },
                        modifier = Modifier.weight(1f).testTag("edit_provider_${provider.providerId}")
                    ) {
                        Icon(Icons.Outlined.Edit, null, modifier = Modifier.size(14.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Edit")
                    }
                    Button(
                        onClick = { viewModel.setPrimaryProvider(provider.providerId) },
                        enabled = !provider.isPrimary,
                        colors = ButtonDefaults.buttonColors(containerColor = palette.primary),
                        modifier = Modifier.weight(1f).testTag("primary_provider_${provider.providerId}")
                    ) {
                        Text(if (provider.isPrimary) "Active" else "Primary", maxLines = 1)
                    }
                }
                if (!provider.isPrimary) {
                    TextButton(
                        onClick = { viewModel.setFallbackProvider(if (provider.isFallback) null else provider.providerId) }
                    ) {
                        Text(if (provider.isFallback) "Remove Fallback" else "Set as Fallback Provider", color = palette.warning)
                    }
                }
            }
        }

        // API Usage Monitoring
        item {
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                Row(
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("API Usage Telemetry", style = MaterialTheme.typography.titleMedium, color = palette.primary)
                    TextButton(onClick = { viewModel.clearApiUsage() }) { Text("Reset") }
                }
                if (usage.isEmpty()) {
                    Text("No cloud API calls recorded yet.", style = MaterialTheme.typography.bodyMedium, color = palette.onSurfaceMuted)
                } else {
                    usage.forEach { u ->
                        Row(
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth().padding(vertical = 3.dp)
                        ) {
                            Text("${u.providerId.uppercase()} (${u.lastModel})", style = MaterialTheme.typography.labelLarge, color = palette.onBackground)
                            Text("${u.requestCount} req • ~${u.estimatedTokens} tok • ${u.errorCount} err", style = MaterialTheme.typography.labelSmall, color = palette.secondary)
                        }
                    }
                }
                Spacer(modifier = Modifier.height(4.dp))
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    Text("Enable automatic fallback on timeout/429", style = MaterialTheme.typography.bodyMedium, color = palette.onSurfaceMuted)
                    Switch(checked = prefs.fallbackEnabled, onCheckedChange = { enabled -> viewModel.updatePrefs { it.copy(fallbackEnabled = enabled) } })
                }
            }
        }

        // 2. APPEARANCE & THEMES
        item {
            HudSectionTitle(title = "Appearance & Themes")
            Spacer(modifier = Modifier.height(8.dp))
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    JarvisThemeId.entries.forEach { id ->
                        val selected = prefs.themeId == id
                        Box(
                            contentAlignment = Alignment.Center,
                            modifier = Modifier
                                .heightIn(min = 48.dp)
                                .clip(RoundedCornerShape(12.dp))
                                .background(if (selected) palette.primary.copy(alpha = 0.2f) else palette.surfaceElevated)
                                .border(1.dp, if (selected) palette.primary else palette.borderGlow, RoundedCornerShape(12.dp))
                                .testTag("theme_${id.name.lowercase()}")
                                .clickable { viewModel.updatePrefs { it.copy(themeId = id) } }
                                .padding(horizontal = 12.dp)
                        ) {
                            Text(id.displayName, style = MaterialTheme.typography.labelLarge, color = if (selected) palette.primary else palette.onBackground)
                        }
                    }
                }

                if (prefs.themeId == JarvisThemeId.CUSTOM) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Text("Custom Primary Accent", style = MaterialTheme.typography.labelSmall, color = palette.onSurfaceMuted)
                    Spacer(modifier = Modifier.height(6.dp))
                    val swatches = listOf(0xFF00D4FFL, 0xFFFF453AL, 0xFF00FF7FL, 0xFFC084FCL, 0xFFFFB800L, 0xFF00F0FFL)
                    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        swatches.forEach { hex ->
                            Box(
                                modifier = Modifier
                                    .size(48.dp)
                                    .clip(CircleShape)
                                    .background(Color(hex))
                                    .border(if (prefs.customPrimaryHex == hex) 3.dp else 1.dp, Color.White, CircleShape)
                                    .clickable { viewModel.updatePrefs { it.copy(customPrimaryHex = hex, customSecondaryHex = hex) } }
                            )
                        }
                    }
                }

                Spacer(modifier = Modifier.height(10.dp))
                ToggleRow("Reduced Animations", prefs.reducedAnimations) { v -> viewModel.updatePrefs { it.copy(reducedAnimations = v) } }
                ToggleRow("Welcome Startup Animation", prefs.welcomeAnimationEnabled) { v -> viewModel.updatePrefs { it.copy(welcomeAnimationEnabled = v) } }
                ToggleRow("Voice Greeting on Launch", prefs.voiceGreetingEnabled) { v -> viewModel.updatePrefs { it.copy(voiceGreetingEnabled = v) } }
            }
        }

        // 3. MULTILINGUAL VOICE SETTINGS
        item {
            HudSectionTitle(title = "Voice & Language")
            Spacer(modifier = Modifier.height(8.dp))
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    VoiceLanguage.entries.forEach { lang ->
                        val selected = prefs.voiceLanguage == lang
                        OutlinedButton(
                            onClick = { viewModel.updatePrefs { it.copy(voiceLanguage = lang) } },
                            modifier = Modifier.testTag("lang_${lang.code}")
                        ) {
                            Text(lang.label, color = if (selected) palette.primary else palette.onSurfaceMuted)
                        }
                    }
                }
                Spacer(modifier = Modifier.height(8.dp))
                Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                    Text("Speaking Speed", style = MaterialTheme.typography.bodyLarge, color = palette.onBackground)
                    Text("${"%.1f".format(prefs.speechRate)}x", style = MaterialTheme.typography.labelLarge, color = palette.secondary)
                }
                Slider(
                    value = prefs.speechRate,
                    onValueChange = { r -> viewModel.updatePrefs { it.copy(speechRate = r) } },
                    valueRange = 0.6f..1.6f
                )
                Spacer(modifier = Modifier.height(6.dp))
                OutlinedButton(
                    onClick = { viewModel.testVoiceOutput() },
                    modifier = Modifier.fillMaxWidth().testTag("settings_test_voice_btn")
                ) {
                    Text("Test Voice Output")
                }
                if (!ttsWarning.isNullOrBlank()) {
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = ttsWarning.orEmpty(),
                        style = MaterialTheme.typography.labelSmall,
                        color = palette.warning
                    )
                }
            }
        }

        // 4. WINDOWS 11 COMPANION BRIDGE
        item {
            HudSectionTitle(title = "Windows 11 Companion Pairing")
            Spacer(modifier = Modifier.height(8.dp))
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                Text(
                    "Connect securely over HTTPS to your optional Python/Electron Windows 11 JARVIS host for remote PC apps, RTX 3080 Ti GPU stats, and power commands.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = palette.onSurfaceMuted
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = winUrlInput,
                    onValueChange = { winUrlInput = it },
                    label = { Text("Companion HTTPS URL") },
                    placeholder = { Text("https://192.168.1.10:8765") },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(6.dp))
                OutlinedTextField(
                    value = winTokenInput,
                    onValueChange = { winTokenInput = it },
                    label = { Text("Pairing Bearer Token (encrypted)") },
                    visualTransformation = PasswordVisualTransformation(),
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(8.dp))
                Text(windowsStatus.statusMessage, style = MaterialTheme.typography.labelSmall, color = if (windowsStatus.connected) palette.success else palette.onSurfaceMuted)
                Spacer(modifier = Modifier.height(8.dp))
                Button(
                    onClick = {
                        viewModel.saveWindowsCompanion(winUrlInput, winTokenInput.ifBlank { null })
                        winTokenInput = ""
                    },
                    colors = ButtonDefaults.buttonColors(containerColor = palette.primary),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Save & Test Windows Pairing")
                }
            }
        }

        // 5. PRIVACY & ENVIRONMENT TRANSPARENCY
        item {
            HudSectionTitle(title = "Privacy & Capabilities")
            Spacer(modifier = Modifier.height(8.dp))
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                Text(
                    "Working natively on Android: Google Gemini streaming AI + Vision, OpenAI/Claude/Custom HTTPS APIs, English/Hindi/Bengali STT & TTS, Volume & Brightness, App Launcher, YouTube & Media Keys, Zero-Permission Files/Photo Picker, Live Siliguri Weather, Live/Delayed Markets, Room SQLite Memory & Routines, 7 Themes.\n\nRequires Windows 11 Companion Host: PC RTX 3080 Ti telemetry, desktop window/mouse/keyboard control, auto-launch on Windows sign-in, system tray daemon, and confirmed laptop Shutdown/Restart.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = palette.onSurfaceMuted
                )
                Spacer(modifier = Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(onClick = { viewModel.clearCommandHistory() }, modifier = Modifier.weight(1f)) {
                        Text("Clear Logs")
                    }
                    Button(
                        onClick = { viewModel.requestClearAllData() },
                        colors = ButtonDefaults.buttonColors(containerColor = palette.danger),
                        modifier = Modifier.weight(1f).testTag("settings_clear_all_btn")
                    ) {
                        Icon(Icons.Outlined.DeleteForever, null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Clear All")
                    }
                }
            }
        }
    }

    editingProvider?.let { p ->
        var endpoint by remember(p) { mutableStateOf(p.endpointUrl) }
        var key by remember(p) { mutableStateOf("") }
        val isGemini = p.providerId == AiProviderType.GEMINI.id
        AlertDialog(
            onDismissRequest = { editingProvider = null },
            containerColor = palette.surfaceElevated,
            title = { Text("Configure ${p.displayName}", color = palette.primary) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (isGemini) {
                        Text(
                            "Managed securely through Firebase AI Logic + App Check. Model selection is handled automatically with failover.",
                            style = MaterialTheme.typography.bodyMedium,
                            color = palette.success
                        )
                    } else {
                        Text(
                            "Model selection is automatic: JARVIS detects and verifies the best active model from this provider.",
                            style = MaterialTheme.typography.labelSmall,
                            color = palette.secondary
                        )
                        OutlinedTextField(
                            value = endpoint,
                            onValueChange = { endpoint = it },
                            label = { Text("HTTPS Base URL") },
                            singleLine = true
                        )
                        OutlinedTextField(
                            value = key,
                            onValueChange = { key = it },
                            label = { Text("New API Key (leave blank to keep)") },
                            visualTransformation = PasswordVisualTransformation(),
                            singleLine = true
                        )
                        TextButton(onClick = { viewModel.removeProviderKey(p.providerId) }) {
                            Text("Remove Saved Key", color = palette.danger)
                        }
                    }
                }
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.saveProviderConfig(p.providerId, endpoint, p.selectedModel, key.ifBlank { null })
                    editingProvider = null
                }) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { editingProvider = null }) { Text("Cancel") }
            }
        )
    }
}

@Composable
private fun ToggleRow(label: String, checked: Boolean, onCheckedChange: (Boolean) -> Unit) {
    val palette = LocalJarvisPalette.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
        modifier = Modifier.fillMaxWidth().padding(vertical = 2.dp)
    ) {
        Text(label, style = MaterialTheme.typography.bodyLarge, color = palette.onBackground)
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
