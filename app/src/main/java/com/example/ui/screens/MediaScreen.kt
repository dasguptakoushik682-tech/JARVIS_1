package com.example.ui.screens

import android.view.KeyEvent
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.MusicNote
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.SkipNext
import androidx.compose.material.icons.outlined.SkipPrevious
import androidx.compose.material.icons.outlined.VolumeDown
import androidx.compose.material.icons.outlined.VolumeMute
import androidx.compose.material.icons.outlined.VolumeUp
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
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
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.ui.JarvisViewModel
import com.example.ui.components.GlassPanel
import com.example.ui.components.HudSectionTitle
import com.example.ui.theme.LocalJarvisPalette

@Composable
fun MediaScreen(viewModel: JarvisViewModel) {
    val palette = LocalJarvisPalette.current
    val telemetry by viewModel.telemetry.collectAsStateWithLifecycle()
    var ytQuery by remember { mutableStateOf("") }

    val presets = listOf(
        "Arijit Singh hits" to "Hindi • Romance",
        "Bengali Rabindra Sangeet" to "Bengali • Classics",
        "Lo-fi coding beats" to "Focus • Instrumental",
        "Tech news India today" to "News • Live",
        "Cinematic synthwave" to "Ambient • Study"
    )

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            HudSectionTitle(title = "YouTube Automation")
            Spacer(modifier = Modifier.height(8.dp))
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                OutlinedTextField(
                    value = ytQuery,
                    onValueChange = { ytQuery = it },
                    placeholder = { Text("Search YouTube songs or videos…") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = palette.primary,
                        unfocusedBorderColor = palette.borderGlow
                    ),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth().testTag("media_youtube_input")
                )
                Spacer(modifier = Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        onClick = {
                            if (ytQuery.isNotBlank()) viewModel.openYouTubeSearch(ytQuery)
                            else viewModel.openAppQuery("YouTube")
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = palette.primary),
                        modifier = Modifier.weight(1f).testTag("media_youtube_search_btn")
                    ) {
                        Icon(Icons.Outlined.PlayArrow, null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text(if (ytQuery.isNotBlank()) "Search & Open" else "Open YouTube")
                    }
                    OutlinedButton(
                        onClick = { viewModel.submitCommand("activate entertainment mode") },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Cinema Mode")
                    }
                }
            }
        }

        item {
            HudSectionTitle(title = "Live Playback Deck")
            Spacer(modifier = Modifier.height(8.dp))
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                Text(
                    "Dispatches hardware Android media keys to your active YouTube, Spotify, or music player.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = palette.onSurfaceMuted
                )
                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    IconButton(
                        onClick = { viewModel.dispatchMedia(KeyEvent.KEYCODE_MEDIA_PREVIOUS, "Previous track") },
                        modifier = Modifier.clip(CircleShape).background(palette.surfaceElevated).testTag("media_prev_btn")
                    ) {
                        Icon(Icons.Outlined.SkipPrevious, "Previous", tint = palette.onBackground)
                    }
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .size(64.dp)
                            .clip(CircleShape)
                            .background(palette.primary.copy(alpha = 0.22f))
                            .border(2.dp, palette.primary, CircleShape)
                            .testTag("media_play_pause_btn")
                            .clickable { viewModel.dispatchMedia(KeyEvent.KEYCODE_MEDIA_PLAY_PAUSE, "Play / Pause") }
                    ) {
                        Icon(Icons.Outlined.PlayArrow, "Play or Pause", tint = palette.primary, modifier = Modifier.size(32.dp))
                    }
                    IconButton(
                        onClick = { viewModel.dispatchMedia(KeyEvent.KEYCODE_MEDIA_NEXT, "Next track") },
                        modifier = Modifier.clip(CircleShape).background(palette.surfaceElevated).testTag("media_next_btn")
                    ) {
                        Icon(Icons.Outlined.SkipNext, "Next", tint = palette.onBackground)
                    }
                }
                Spacer(modifier = Modifier.height(12.dp))
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically
                ) {
                    OutlinedButton(
                        onClick = { viewModel.setMediaVolume((telemetry.volumeMediaPercent - 15).coerceAtLeast(0)) },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Outlined.VolumeDown, null, modifier = Modifier.size(18.dp))
                        Text("-15%")
                    }
                    OutlinedButton(
                        onClick = { viewModel.toggleAudioMute() },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Outlined.VolumeMute, null, modifier = Modifier.size(18.dp))
                        Text(if (telemetry.isMuted) "Unmute" else "Mute")
                    }
                    OutlinedButton(
                        onClick = { viewModel.setMediaVolume((telemetry.volumeMediaPercent + 15).coerceAtMost(100)) },
                        modifier = Modifier.weight(1f)
                    ) {
                        Icon(Icons.Outlined.VolumeUp, null, modifier = Modifier.size(18.dp))
                        Text("+15%")
                    }
                }
            }
        }

        item {
            HudSectionTitle(title = "Quick Playlists")
        }
        presets.forEach { (query, subtitle) ->
            item {
                GlassPanel(
                    padding = 12.dp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .heightIn(min = 56.dp)
                        .clickable { viewModel.openYouTubeSearch(query) }
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.MusicNote, null, tint = palette.secondary, modifier = Modifier.size(22.dp))
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(query, style = MaterialTheme.typography.titleMedium, color = palette.onBackground)
                            Text(subtitle, style = MaterialTheme.typography.labelSmall, color = palette.onSurfaceMuted)
                        }
                        Icon(Icons.Outlined.PlayArrow, "Open on YouTube", tint = palette.primary)
                    }
                }
            }
        }
    }
}
