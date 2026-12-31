package com.example.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Apps
import androidx.compose.material.icons.outlined.BrightnessMedium
import androidx.compose.material.icons.outlined.DesktopWindows
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.PowerSettingsNew
import androidx.compose.material.icons.outlined.RestartAlt
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.VolumeMute
import androidx.compose.material.icons.outlined.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.ui.JarvisViewModel
import com.example.ui.components.GlassPanel
import com.example.ui.components.HudSectionTitle
import com.example.ui.components.StatusPill
import com.example.ui.theme.LocalJarvisPalette
import kotlin.math.roundToInt

@Composable
fun AppsScreen(viewModel: JarvisViewModel) {
    val palette = LocalJarvisPalette.current
    val telemetry by viewModel.telemetry.collectAsStateWithLifecycle()
    val installedApps by viewModel.installedApps.collectAsStateWithLifecycle()
    val windowsStatus by viewModel.windowsStatus.collectAsStateWithLifecycle()

    var searchQuery by remember { mutableStateOf("") }
    var mediaVol by remember(telemetry.volumeMediaPercent) { mutableFloatStateOf(telemetry.volumeMediaPercent.toFloat()) }
    var notifVol by remember(telemetry.volumeNotificationPercent) { mutableFloatStateOf(telemetry.volumeNotificationPercent.toFloat()) }
    var brightVal by remember(telemetry.brightnessPercent) { mutableFloatStateOf((telemetry.brightnessPercent ?: 65).toFloat()) }

    val filteredApps = remember(installedApps, searchQuery) {
        if (searchQuery.isBlank()) installedApps
        else installedApps.filter { it.label.contains(searchQuery, ignoreCase = true) || it.packageName.contains(searchQuery, ignoreCase = true) }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            HudSectionTitle(title = "Android Volume & Brightness")
            Spacer(modifier = Modifier.height(8.dp))
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.VolumeUp, null, tint = palette.primary, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Media Volume", style = MaterialTheme.typography.titleMedium, color = palette.onBackground)
                    }
                    Text("${mediaVol.roundToInt()}%", style = MaterialTheme.typography.labelLarge, color = palette.secondary)
                }
                Slider(
                    value = mediaVol,
                    onValueChange = { mediaVol = it },
                    valueRange = 0f..100f,
                    onValueChangeFinished = { viewModel.setMediaVolume(mediaVol.roundToInt()) },
                    colors = SliderDefaults.colors(thumbColor = palette.primary, activeTrackColor = palette.primary),
                    modifier = Modifier.testTag("apps_media_volume_slider")
                )

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Text("Notification Volume", style = MaterialTheme.typography.titleMedium, color = palette.onBackground)
                    Text("${notifVol.roundToInt()}%", style = MaterialTheme.typography.labelLarge, color = palette.secondary)
                }
                Slider(
                    value = notifVol,
                    onValueChange = { notifVol = it },
                    valueRange = 0f..100f,
                    onValueChangeFinished = { viewModel.setNotificationVolume(notifVol.roundToInt()) },
                    colors = SliderDefaults.colors(thumbColor = palette.secondary, activeTrackColor = palette.secondary)
                )

                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                    modifier = Modifier.fillMaxWidth()
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.BrightnessMedium, null, tint = palette.warning, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Screen Brightness", style = MaterialTheme.typography.titleMedium, color = palette.onBackground)
                    }
                    Text("${brightVal.roundToInt()}%", style = MaterialTheme.typography.labelLarge, color = palette.warning)
                }
                Slider(
                    value = brightVal,
                    onValueChange = { brightVal = it },
                    valueRange = 5f..100f,
                    onValueChangeFinished = { viewModel.setBrightness(brightVal.roundToInt()) },
                    colors = SliderDefaults.colors(thumbColor = palette.warning, activeTrackColor = palette.warning),
                    modifier = Modifier.testTag("apps_brightness_slider")
                )

                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(
                        onClick = { viewModel.toggleAudioMute() },
                        modifier = Modifier.weight(1f).testTag("apps_mute_btn")
                    ) {
                        Icon(Icons.Outlined.VolumeMute, null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text(if (telemetry.isMuted) "Unmute" else "Mute")
                    }
                    if (!telemetry.canWriteSettings) {
                        Button(
                            onClick = { viewModel.openWriteSettings() },
                            colors = ButtonDefaults.buttonColors(containerColor = palette.primary),
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Grant Brightness", maxLines = 1, overflow = TextOverflow.Ellipsis)
                        }
                    }
                }
            }
        }

        // Windows 11 Companion Bridge
        item {
            HudSectionTitle(
                title = "Windows 11 PC Bridge",
                trailing = {
                    StatusPill(
                        label = if (windowsStatus.connected) "PAIRED" else "OFFLINE",
                        color = if (windowsStatus.connected) palette.success else palette.onSurfaceMuted
                    )
                }
            )
            Spacer(modifier = Modifier.height(8.dp))
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.DesktopWindows, null, tint = palette.primary)
                    Spacer(modifier = Modifier.width(8.dp))
                    Text(
                        text = windowsStatus.statusMessage,
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.onSurfaceMuted
                    )
                }
                Spacer(modifier = Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    OutlinedButton(
                        onClick = { viewModel.sendWindowsCommand("power", "lock") },
                        modifier = Modifier.weight(1f).testTag("win_lock_btn")
                    ) {
                        Icon(Icons.Outlined.Lock, null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Lock")
                    }
                    OutlinedButton(
                        onClick = { viewModel.sendWindowsCommand("power", "restart") },
                        modifier = Modifier.weight(1f).testTag("win_restart_btn")
                    ) {
                        Icon(Icons.Outlined.RestartAlt, null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Restart")
                    }
                    Button(
                        onClick = { viewModel.sendWindowsCommand("power", "shutdown") },
                        colors = ButtonDefaults.buttonColors(containerColor = palette.danger),
                        modifier = Modifier.weight(1f).testTag("win_shutdown_btn")
                    ) {
                        Icon(Icons.Outlined.PowerSettingsNew, null, modifier = Modifier.size(16.dp))
                        Spacer(modifier = Modifier.width(4.dp))
                        Text("Off")
                    }
                }
            }
        }

        // Quick Common Apps
        item {
            HudSectionTitle(title = "Quick Launch")
            Spacer(modifier = Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                listOf("Chrome", "YouTube", "Spotify", "Settings").forEach { name ->
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 48.dp)
                            .clip(RoundedCornerShape(12.dp))
                            .background(palette.primary.copy(alpha = 0.14f))
                            .border(1.dp, palette.primary.copy(alpha = 0.5f), RoundedCornerShape(12.dp))
                            .clickable { viewModel.openAppQuery(name) }
                            .padding(horizontal = 6.dp)
                    ) {
                        Text(name, style = MaterialTheme.typography.titleMedium, color = palette.onBackground, maxLines = 1)
                    }
                }
            }
        }

        // Installed Apps Search
        item {
            HudSectionTitle(title = "Installed Android Apps (${filteredApps.size})")
            Spacer(modifier = Modifier.height(8.dp))
            OutlinedTextField(
                value = searchQuery,
                onValueChange = { searchQuery = it },
                leadingIcon = { Icon(Icons.Outlined.Search, null, tint = palette.primary) },
                placeholder = { Text("Filter apps…") },
                singleLine = true,
                colors = OutlinedTextFieldDefaults.colors(
                    focusedBorderColor = palette.primary,
                    unfocusedBorderColor = palette.borderGlow
                ),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth().testTag("apps_search_input")
            )
        }

        if (filteredApps.isEmpty()) {
            item {
                GlassPanel(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        "No matching launchable apps visible.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.onSurfaceMuted
                    )
                }
            }
        } else {
            items(filteredApps.chunked(2)) { pair ->
                Row(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier.fillMaxWidth()
                ) {
                    pair.forEach { app ->
                        GlassPanel(
                            padding = 12.dp,
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 60.dp)
                                .clickable { viewModel.launchApp(app) }
                        ) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Outlined.Apps, null, tint = palette.primary, modifier = Modifier.size(20.dp))
                                Spacer(modifier = Modifier.width(8.dp))
                                Column {
                                    Text(
                                        app.label,
                                        style = MaterialTheme.typography.titleMedium,
                                        fontWeight = FontWeight.Bold,
                                        color = palette.onBackground,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                    Text(
                                        app.packageName.substringAfterLast("."),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = palette.onSurfaceMuted,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis
                                    )
                                }
                            }
                        }
                    }
                    if (pair.size == 1) Spacer(modifier = Modifier.weight(1f))
                }
            }
        }
    }
}
