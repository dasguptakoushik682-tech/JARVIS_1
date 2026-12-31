package com.example.ui.screens

import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.os.Build
import android.provider.MediaStore
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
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
import androidx.compose.material.icons.automirrored.filled.Send
import androidx.compose.material.icons.outlined.BatteryChargingFull
import androidx.compose.material.icons.outlined.BatteryStd
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.Cloud
import androidx.compose.material.icons.outlined.ImageSearch
import androidx.compose.material.icons.outlined.Memory
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.PlayCircle
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.outlined.ShowChart
import androidx.compose.material.icons.outlined.Storage
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material.icons.outlined.Wifi
import androidx.compose.material.icons.outlined.WifiOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.R
import com.example.data.ChatMessageEntity
import com.example.data.ExecutionStatus
import com.example.data.JarvisDestination
import com.example.data.WeatherUiState
import com.example.ui.JarvisViewModel
import com.example.ui.components.GlassPanel
import com.example.ui.components.HudSectionTitle
import com.example.ui.components.JarvisAiCore
import com.example.ui.components.StatusColor
import com.example.ui.components.StatusPill
import com.example.ui.theme.LocalJarvisPalette
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun HomeScreen(
    viewModel: JarvisViewModel,
    onRequestMicAndSpeak: () -> Unit
) {
    val palette = LocalJarvisPalette.current
    val context = LocalContext.current
    val prefs by viewModel.prefs.collectAsStateWithLifecycle()
    val coreState by viewModel.coreState.collectAsStateWithLifecycle()
    val rmsLevel by viewModel.rmsLevel.collectAsStateWithLifecycle()
    val partialTranscript by viewModel.partialTranscript.collectAsStateWithLifecycle()
    val isListening by viewModel.isListening.collectAsStateWithLifecycle()
    val telemetry by viewModel.telemetry.collectAsStateWithLifecycle()
    val weatherState by viewModel.weatherState.collectAsStateWithLifecycle()
    val messages by viewModel.messages.collectAsStateWithLifecycle()
    val streamingText by viewModel.streamingText.collectAsStateWithLifecycle()
    val commands by viewModel.commands.collectAsStateWithLifecycle()
    val providers by viewModel.providers.collectAsStateWithLifecycle()

    var inputText by remember { mutableStateOf("") }
    val primaryProvider = providers.firstOrNull { it.isPrimary }
    val dateLabel = remember { SimpleDateFormat("EEE, d MMM yyyy • hh:mm a", Locale.getDefault()).format(Date()) }

    val imagePicker = rememberLauncherForActivityResult(
        ActivityResultContracts.PickVisualMedia()
    ) { uri ->
        if (uri != null) {
            runCatching {
                val bmp: Bitmap = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
                    ImageDecoder.decodeBitmap(ImageDecoder.createSource(context.contentResolver, uri)) { decoder, _, _ ->
                        decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
                    }
                } else {
                    @Suppress("DEPRECATION")
                    MediaStore.Images.Media.getBitmap(context.contentResolver, uri)
                }
                viewModel.analyzeVisionBitmap(bmp, inputText.trim())
                viewModel.navigate(JarvisDestination.FILES)
            }
        }
    }

    Column(modifier = Modifier.fillMaxSize()) {
        LazyColumn(
            modifier = Modifier
                .weight(1f)
                .fillMaxWidth(),
            contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)
        ) {
            // Personalized Greeting Header
            item {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.Top
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = viewModel.buildTimeGreeting(),
                            style = MaterialTheme.typography.titleLarge,
                            color = palette.onBackground,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                        Text(
                            text = "$dateLabel • ${prefs.locationName.substringBefore(",")}",
                            style = MaterialTheme.typography.labelSmall,
                            color = palette.onSurfaceMuted,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                    Spacer(modifier = Modifier.width(8.dp))
                    StatusPill(
                        label = primaryProvider?.displayName?.substringBefore(" ")?.uppercase() ?: "GEMINI",
                        color = palette.primary
                    )
                }
            }

            // Live Compact Telemetry Strip
            item {
                val tempText = when (val w = weatherState) {
                    is WeatherUiState.Success -> "${"%.0f".format(w.data.temperatureC)}°C"
                    WeatherUiState.Loading -> "…"
                    is WeatherUiState.Error -> "N/A"
                }
                val ramPct = if (telemetry.ramTotalMb > 0) ((telemetry.ramUsedMb * 100) / telemetry.ramTotalMb).toInt() else 0
                val storagePct = if (telemetry.storageTotalGb > 0f) ((telemetry.storageUsedGb * 100f) / telemetry.storageTotalGb).toInt() else 0

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    TelemetryMiniCard(
                        icon = if (telemetry.isCharging) Icons.Outlined.BatteryChargingFull else Icons.Outlined.BatteryStd,
                        label = "BATTERY",
                        value = if (telemetry.batteryPercent >= 0) "${telemetry.batteryPercent}%" else "N/A",
                        accent = if (telemetry.batteryPercent in 0..20) palette.danger else palette.success
                    )
                    TelemetryMiniCard(
                        icon = Icons.Outlined.Memory,
                        label = "RAM",
                        value = "$ramPct%",
                        accent = palette.primary
                    )
                    TelemetryMiniCard(
                        icon = Icons.Outlined.Storage,
                        label = "STORAGE",
                        value = "$storagePct%",
                        accent = palette.secondary
                    )
                    TelemetryMiniCard(
                        icon = if (telemetry.isOnline) Icons.Outlined.Wifi else Icons.Outlined.WifiOff,
                        label = "NETWORK",
                        value = telemetry.networkLabel,
                        accent = if (telemetry.isOnline) palette.success else palette.warning
                    )
                    TelemetryMiniCard(
                        icon = Icons.Outlined.Cloud,
                        label = "SILIGURI",
                        value = tempText,
                        accent = palette.primary,
                        onClick = { viewModel.navigate(JarvisDestination.WEATHER) }
                    )
                }
            }

            // Center Holographic AI Core
            item {
                GlassPanel(
                    modifier = Modifier.fillMaxWidth(),
                    padding = 12.dp
                ) {
                    Box(
                        modifier = Modifier.fillMaxWidth(),
                        contentAlignment = Alignment.Center
                    ) {
                        JarvisAiCore(
                            coreState = coreState,
                            rmsLevel = rmsLevel,
                            reducedAnimations = prefs.reducedAnimations,
                            size = 192.dp,
                            onClick = {
                                if (isListening) viewModel.stopVoiceCommand()
                                else onRequestMicAndSpeak()
                            }
                        )
                    }
                    if (partialTranscript.isNotBlank()) {
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = "“$partialTranscript”",
                            style = MaterialTheme.typography.bodyMedium,
                            color = palette.secondary,
                            modifier = Modifier.align(Alignment.CenterHorizontally)
                        )
                    }
                }
            }

            // Quick Actions Row
            item {
                HudSectionTitle(title = "Quick Actions")
                Spacer(modifier = Modifier.height(8.dp))
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp)
                ) {
                    QuickActionChip("Daily Briefing", Icons.Outlined.Bolt) { viewModel.speakDailyBriefing() }
                    QuickActionChip("Study Mode", Icons.Outlined.School) { viewModel.submitCommand("activate study mode") }
                    QuickActionChip("YouTube", Icons.Outlined.PlayCircle) { viewModel.navigate(JarvisDestination.MEDIA) }
                    QuickActionChip("Weather", Icons.Outlined.Cloud) { viewModel.navigate(JarvisDestination.WEATHER) }
                    QuickActionChip("Markets", Icons.Outlined.ShowChart) { viewModel.navigate(JarvisDestination.MARKET) }
                }
            }

            // Conversation Feed
            item {
                HudSectionTitle(
                    title = "Command Console",
                    trailing = {
                        Text(
                            text = "EN • HI • BN",
                            style = MaterialTheme.typography.labelSmall,
                            color = palette.onSurfaceMuted
                        )
                    }
                )
            }

            if (messages.isEmpty() && streamingText.isBlank()) {
                item {
                    GlassPanel(modifier = Modifier.fillMaxWidth()) {
                        Text(
                            text = "Try saying or typing:",
                            style = MaterialTheme.typography.titleMedium,
                            color = palette.primary
                        )
                        Spacer(modifier = Modifier.height(6.dp))
                        Text(
                            text = "• “Jarvis, volume 60”\n• “Chrome kholo” / “Chrome ta kholo”\n• “Play Arijit Singh songs”\n• “What is the weather in Siliguri?”\n• “Explain quantum computing in Bengali”",
                            style = MaterialTheme.typography.bodyMedium,
                            color = palette.onSurfaceMuted
                        )
                    }
                }
            } else {
                items(messages.takeLast(16), key = { it.id }) { msg ->
                    ChatBubble(msg = msg)
                }
            }

            if (streamingText.isNotBlank()) {
                item {
                    ChatBubble(
                        msg = ChatMessageEntity(
                            role = "assistant",
                            content = streamingText,
                            providerLabel = "STREAMING…",
                            statusTag = "LIVE"
                        )
                    )
                }
            }

            // Recent Verified Commands
            if (commands.isNotEmpty()) {
                item {
                    Spacer(modifier = Modifier.height(4.dp))
                    HudSectionTitle(title = "Recent Executions")
                }
                items(commands.take(4), key = { "cmd_${it.id}" }) { cmd ->
                    val status = runCatching { ExecutionStatus.valueOf(cmd.status) }.getOrDefault(ExecutionStatus.FAILED)
                    GlassPanel(
                        modifier = Modifier.fillMaxWidth(),
                        padding = 10.dp
                    ) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Text(
                                text = cmd.rawCommand,
                                style = MaterialTheme.typography.titleMedium,
                                color = palette.onBackground,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f)
                            )
                            Spacer(modifier = Modifier.width(8.dp))
                            StatusPill(label = status.label, color = StatusColor(status))
                        }
                        Spacer(modifier = Modifier.height(2.dp))
                        Text(
                            text = cmd.resultMessage,
                            style = MaterialTheme.typography.bodyMedium,
                            color = palette.onSurfaceMuted,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis
                        )
                    }
                }
            }
        }

        // Command Input Dock
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .background(palette.surfaceGlass)
                .border(width = 0.5.dp, color = palette.borderGlow.copy(alpha = 0.4f))
                .padding(horizontal = 10.dp, vertical = 8.dp)
        ) {
            IconButton(
                onClick = {
                    imagePicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                },
                modifier = Modifier.testTag("home_vision_btn")
            ) {
                Icon(
                    imageVector = Icons.Outlined.ImageSearch,
                    contentDescription = stringResource(R.string.cd_vision_picker),
                    tint = palette.primary
                )
            }
            OutlinedTextField(
                value = inputText,
                onValueChange = { inputText = it },
                placeholder = {
                    Text(
                        stringResource(R.string.command_placeholder),
                        style = MaterialTheme.typography.bodyMedium,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis
                    )
                },
                singleLine = true,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = palette.primary,
                    unfocusedBorderColor = palette.borderGlow,
                    focusedTextColor = palette.onBackground,
                    unfocusedTextColor = palette.onBackground,
                    cursorColor = palette.primary
                ),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier
                    .weight(1f)
                    .testTag("home_command_input")
            )
            Spacer(modifier = Modifier.width(4.dp))
            IconButton(
                onClick = {
                    if (isListening) viewModel.stopVoiceCommand() else onRequestMicAndSpeak()
                },
                modifier = Modifier
                    .clip(CircleShape)
                    .background(if (isListening) palette.danger.copy(alpha = 0.25f) else palette.primary.copy(alpha = 0.14f))
                    .testTag("home_voice_btn")
            ) {
                Icon(
                    imageVector = if (isListening) Icons.Outlined.Stop else Icons.Outlined.Mic,
                    contentDescription = stringResource(R.string.cd_voice_input),
                    tint = if (isListening) palette.danger else palette.primary
                )
            }
            IconButton(
                onClick = {
                    if (inputText.isNotBlank()) {
                        viewModel.submitCommand(inputText)
                        inputText = ""
                    }
                },
                enabled = inputText.isNotBlank(),
                modifier = Modifier.testTag("home_send_btn")
            ) {
                Icon(
                    imageVector = Icons.AutoMirrored.Filled.Send,
                    contentDescription = stringResource(R.string.cd_send_command),
                    tint = if (inputText.isNotBlank()) palette.secondary else palette.onSurfaceMuted.copy(alpha = 0.4f)
                )
            }
        }
    }
}

@Composable
private fun TelemetryMiniCard(
    icon: ImageVector,
    label: String,
    value: String,
    accent: Color,
    onClick: (() -> Unit)? = null
) {
    val palette = LocalJarvisPalette.current
    val shape = RoundedCornerShape(12.dp)
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .heightIn(min = 48.dp)
            .clip(shape)
            .background(palette.surfaceGlass)
            .border(1.dp, accent.copy(alpha = 0.4f), shape)
            .then(if (onClick != null) Modifier.clickable(onClick = onClick) else Modifier)
            .padding(horizontal = 10.dp, vertical = 6.dp)
    ) {
        Icon(imageVector = icon, contentDescription = label, tint = accent, modifier = Modifier.size(18.dp))
        Spacer(modifier = Modifier.width(6.dp))
        Column {
            Text(text = label, style = MaterialTheme.typography.labelSmall, color = palette.onSurfaceMuted)
            Text(text = value, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, color = palette.onBackground)
        }
    }
}

@Composable
private fun QuickActionChip(
    label: String,
    icon: ImageVector,
    onClick: () -> Unit
) {
    val palette = LocalJarvisPalette.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier
            .heightIn(min = 48.dp)
            .clip(RoundedCornerShape(14.dp))
            .background(palette.primary.copy(alpha = 0.12f))
            .border(1.dp, palette.primary.copy(alpha = 0.45f), RoundedCornerShape(14.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 12.dp, vertical = 8.dp)
    ) {
        Icon(imageVector = icon, contentDescription = null, tint = palette.primary, modifier = Modifier.size(18.dp))
        Spacer(modifier = Modifier.width(6.dp))
        Text(text = label, style = MaterialTheme.typography.titleMedium, color = palette.onBackground, maxLines = 1)
    }
}

@Composable
private fun ChatBubble(msg: ChatMessageEntity) {
    val palette = LocalJarvisPalette.current
    val isUser = msg.role == "user"
    Row(
        modifier = Modifier.fillMaxWidth(),
        horizontalArrangement = if (isUser) Arrangement.End else Arrangement.Start
    ) {
        GlassPanel(
            modifier = Modifier.fillMaxWidth(if (isUser) 0.85f else 0.96f),
            padding = 12.dp,
            borderColor = if (isUser) palette.secondary.copy(alpha = 0.55f) else palette.borderGlow
        ) {
            Row(
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.fillMaxWidth()
            ) {
                Text(
                    text = if (isUser) "YOU" else msg.providerLabel.ifBlank { "JARVIS" },
                    style = MaterialTheme.typography.labelSmall,
                    color = if (isUser) palette.secondary else palette.primary,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f)
                )
                if (msg.statusTag.isNotBlank() && !isUser) {
                    Spacer(modifier = Modifier.width(6.dp))
                    Text(
                        text = msg.statusTag,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (msg.statusTag == "ERROR") palette.danger else palette.success
                    )
                }
            }
            Spacer(modifier = Modifier.height(4.dp))
            Text(
                text = msg.content,
                style = MaterialTheme.typography.bodyLarge,
                color = palette.onBackground
            )
        }
    }
}
