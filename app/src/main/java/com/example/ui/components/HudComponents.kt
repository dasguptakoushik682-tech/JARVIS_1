package com.example.ui.components

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBars
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBars
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Apps
import androidx.compose.material.icons.outlined.Cloud
import androidx.compose.material.icons.outlined.Folder
import androidx.compose.material.icons.outlined.Home
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.Memory
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.MicOff
import androidx.compose.material.icons.outlined.PauseCircle
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.PlayCircle
import androidx.compose.material.icons.outlined.Settings
import androidx.compose.material.icons.outlined.ShowChart
import androidx.compose.material.icons.outlined.VolumeOff
import androidx.compose.material.icons.outlined.VolumeUp
import androidx.compose.material.icons.filled.Apps
import androidx.compose.material.icons.filled.Cloud
import androidx.compose.material.icons.filled.Folder
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.Language
import androidx.compose.material.icons.filled.Memory
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material.icons.filled.ShowChart
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.NavigationRail
import androidx.compose.material3.NavigationRailItem
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.AssistantMode
import com.example.data.ExecutionStatus
import com.example.data.JarvisDestination
import com.example.data.PendingSensitiveAction
import com.example.ui.theme.LocalJarvisPalette

@Composable
fun GlassPanel(
    modifier: Modifier = Modifier,
    padding: Dp = 14.dp,
    borderColor: Color? = null,
    content: @Composable ColumnScope.() -> Unit
) {
    val palette = LocalJarvisPalette.current
    val stroke = borderColor ?: palette.borderGlow
    val shape = RoundedCornerShape(16.dp)
    Column(
        modifier = modifier
            .clip(shape)
            .background(
                Brush.linearGradient(
                    colors = listOf(
                        palette.surfaceGlass,
                        palette.surfaceElevated.copy(alpha = if (palette.isDark) 0.58f else 0.90f)
                    )
                )
            )
            .border(width = 1.dp, color = stroke, shape = shape)
            .padding(padding),
        content = content
    )
}

@Composable
fun HudSectionTitle(
    title: String,
    modifier: Modifier = Modifier,
    trailing: (@Composable () -> Unit)? = null
) {
    val palette = LocalJarvisPalette.current
    Row(
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.SpaceBetween,
        modifier = modifier.fillMaxWidth()
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                modifier = Modifier
                    .width(3.dp)
                    .height(14.dp)
                    .background(palette.primary, RoundedCornerShape(2.dp))
            )
            Spacer(modifier = Modifier.width(8.dp))
            Text(
                text = title.uppercase(),
                style = MaterialTheme.typography.titleLarge,
                color = palette.primary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis
            )
        }
        trailing?.invoke()
    }
}

@Composable
fun StatusPill(
    label: String,
    color: Color,
    modifier: Modifier = Modifier
) {
    Row(
        verticalAlignment = Alignment.CenterVertically,
        modifier = modifier
            .clip(RoundedCornerShape(50))
            .background(color.copy(alpha = 0.14f))
            .border(1.dp, color.copy(alpha = 0.55f), RoundedCornerShape(50))
            .padding(horizontal = 8.dp, vertical = 3.dp)
    ) {
        Box(
            modifier = Modifier
                .size(6.dp)
                .clip(CircleShape)
                .background(color)
        )
        Spacer(modifier = Modifier.width(5.dp))
        Text(
            text = label,
            style = MaterialTheme.typography.labelSmall,
            color = color,
            maxLines = 1
        )
    }
}

@Composable
fun StatusColor(status: ExecutionStatus): Color {
    val palette = LocalJarvisPalette.current
    return when (status) {
        ExecutionStatus.SUCCESS -> palette.success
        ExecutionStatus.FAILED -> palette.danger
        ExecutionStatus.PERMISSION_REQUIRED, ExecutionStatus.PENDING_CONFIRM -> palette.warning
        ExecutionStatus.UNSUPPORTED, ExecutionStatus.OFFLINE -> palette.onSurfaceMuted
    }
}

@Composable
fun JarvisTopBar(
    assistantName: String,
    mode: AssistantMode,
    isOnline: Boolean,
    micMuted: Boolean,
    speakerMuted: Boolean,
    onMicToggle: () -> Unit,
    onSpeakerToggle: () -> Unit,
    onPauseToggle: () -> Unit
) {
    val palette = LocalJarvisPalette.current
    val modeColor = when {
        !isOnline -> palette.warning
        mode == AssistantMode.PAUSED -> palette.danger
        mode == AssistantMode.MUTED || mode == AssistantMode.SILENT -> palette.warning
        else -> palette.success
    }

    Surface(
        color = palette.surfaceGlass,
        tonalElevation = 0.dp,
        modifier = Modifier
            .fillMaxWidth()
            .windowInsetsPadding(WindowInsets.statusBars)
            .border(width = 0.5.dp, color = palette.borderGlow.copy(alpha = 0.4f))
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 12.dp, vertical = 6.dp)
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                modifier = Modifier.weight(1f)
            ) {
                Box(
                    modifier = Modifier
                        .size(10.dp)
                        .clip(CircleShape)
                        .background(modeColor)
                )
                Spacer(modifier = Modifier.width(8.dp))
                Column {
                    Text(
                        text = assistantName.ifBlank { "JARVIS" },
                        style = MaterialTheme.typography.headlineMedium,
                        color = palette.primary,
                        maxLines = 1
                    )
                    Text(
                        text = if (isOnline) mode.displayLabel else "OFFLINE",
                        style = MaterialTheme.typography.labelSmall,
                        color = modeColor,
                        maxLines = 1
                    )
                }
            }

            Row(verticalAlignment = Alignment.CenterVertically) {
                IconButton(
                    onClick = onMicToggle,
                    modifier = Modifier.testTag("topbar_mic_toggle")
                ) {
                    Icon(
                        imageVector = if (micMuted) Icons.Outlined.MicOff else Icons.Outlined.Mic,
                        contentDescription = stringResource(R.string.cd_mic_toggle),
                        tint = if (micMuted) palette.danger else palette.primary,
                        modifier = Modifier.size(22.dp)
                    )
                }
                IconButton(
                    onClick = onSpeakerToggle,
                    modifier = Modifier.testTag("topbar_speaker_toggle")
                ) {
                    Icon(
                        imageVector = if (speakerMuted) Icons.Outlined.VolumeOff else Icons.Outlined.VolumeUp,
                        contentDescription = stringResource(R.string.cd_speaker_toggle),
                        tint = if (speakerMuted) palette.warning else palette.primary,
                        modifier = Modifier.size(22.dp)
                    )
                }
                IconButton(
                    onClick = onPauseToggle,
                    modifier = Modifier.testTag("topbar_pause_toggle")
                ) {
                    Icon(
                        imageVector = if (mode == AssistantMode.PAUSED) Icons.Outlined.PlayCircle else Icons.Outlined.PauseCircle,
                        contentDescription = stringResource(R.string.cd_pause_toggle),
                        tint = if (mode == AssistantMode.PAUSED) palette.success else palette.warning,
                        modifier = Modifier.size(22.dp)
                    )
                }
            }
        }
    }
}

private fun destinationIcon(dest: JarvisDestination, selected: Boolean): ImageVector = when (dest) {
    JarvisDestination.HOME -> if (selected) Icons.Filled.Home else Icons.Outlined.Home
    JarvisDestination.APPS -> if (selected) Icons.Filled.Apps else Icons.Outlined.Apps
    JarvisDestination.MEDIA -> if (selected) Icons.Filled.PlayArrow else Icons.Outlined.PlayArrow
    JarvisDestination.BROWSER -> if (selected) Icons.Filled.Language else Icons.Outlined.Language
    JarvisDestination.FILES -> if (selected) Icons.Filled.Folder else Icons.Outlined.Folder
    JarvisDestination.MARKET -> if (selected) Icons.Filled.ShowChart else Icons.Outlined.ShowChart
    JarvisDestination.WEATHER -> if (selected) Icons.Filled.Cloud else Icons.Outlined.Cloud
    JarvisDestination.MEMORY -> if (selected) Icons.Filled.Memory else Icons.Outlined.Memory
    JarvisDestination.SETTINGS -> if (selected) Icons.Filled.Settings else Icons.Outlined.Settings
}

@Composable
fun JarvisBottomDock(
    current: JarvisDestination,
    onNavigate: (JarvisDestination) -> Unit
) {
    val palette = LocalJarvisPalette.current
    val scroll = rememberScrollState()
    Surface(
        color = palette.surfaceGlass,
        tonalElevation = 0.dp,
        modifier = Modifier
            .fillMaxWidth()
            .border(width = 0.5.dp, color = palette.borderGlow.copy(alpha = 0.5f))
            .windowInsetsPadding(WindowInsets.navigationBars)
    ) {
        Row(
            verticalAlignment = Alignment.CenterVertically,
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(scroll)
                .padding(horizontal = 8.dp, vertical = 6.dp)
        ) {
            JarvisDestination.entries.forEach { dest ->
                val selected = dest == current
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                    modifier = Modifier
                        .widthIn(min = 66.dp)
                        .heightIn(min = 52.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(
                            if (selected) palette.primary.copy(alpha = 0.16f) else Color.Transparent
                        )
                        .border(
                            width = if (selected) 1.dp else 0.dp,
                            color = if (selected) palette.primary.copy(alpha = 0.7f) else Color.Transparent,
                            shape = RoundedCornerShape(14.dp)
                        )
                        .testTag("nav_${dest.route}")
                        .clickable { onNavigate(dest) }
                        .padding(horizontal = 10.dp, vertical = 6.dp)
                ) {
                    Icon(
                        imageVector = destinationIcon(dest, selected),
                        contentDescription = dest.label,
                        tint = if (selected) palette.primary else palette.onSurfaceMuted,
                        modifier = Modifier.size(20.dp)
                    )
                    Spacer(modifier = Modifier.height(2.dp))
                    Text(
                        text = dest.label,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Normal,
                        color = if (selected) palette.primary else palette.onSurfaceMuted,
                        maxLines = 1
                    )
                }
                Spacer(modifier = Modifier.width(4.dp))
            }
        }
    }
}

@Composable
fun JarvisNavRail(
    current: JarvisDestination,
    onNavigate: (JarvisDestination) -> Unit
) {
    val palette = LocalJarvisPalette.current
    NavigationRail(
        containerColor = palette.surfaceGlass,
        contentColor = palette.onBackground,
        modifier = Modifier
            .windowInsetsPadding(WindowInsets.statusBars)
            .windowInsetsPadding(WindowInsets.navigationBars)
    ) {
        JarvisDestination.entries.forEach { dest ->
            val selected = dest == current
            NavigationRailItem(
                selected = selected,
                onClick = { onNavigate(dest) },
                icon = {
                    Icon(
                        imageVector = destinationIcon(dest, selected),
                        contentDescription = dest.label,
                        tint = if (selected) palette.primary else palette.onSurfaceMuted
                    )
                },
                label = {
                    Text(
                        text = dest.label,
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1
                    )
                }
            )
        }
    }
}

@Composable
fun ConfirmationModal(
    pending: PendingSensitiveAction,
    onConfirm: () -> Unit,
    onDismiss: () -> Unit
) {
    val palette = LocalJarvisPalette.current
    AlertDialog(
        onDismissRequest = onDismiss,
        containerColor = palette.surfaceElevated,
        titleContentColor = palette.danger,
        textContentColor = palette.onBackground,
        title = {
            Text(
                text = pending.title,
                style = MaterialTheme.typography.titleLarge
            )
        },
        text = {
            Text(
                text = pending.promptText,
                style = MaterialTheme.typography.bodyLarge
            )
        },
        confirmButton = {
            Button(
                onClick = onConfirm,
                colors = ButtonDefaults.buttonColors(containerColor = palette.danger),
                modifier = Modifier.testTag("confirm_sensitive_action_btn")
            ) {
                Text(stringResource(R.string.action_confirm), color = Color.White)
            }
        },
        dismissButton = {
            TextButton(
                onClick = onDismiss,
                modifier = Modifier.testTag("cancel_sensitive_action_btn")
            ) {
                Text(stringResource(R.string.action_cancel), color = palette.primary)
            }
        }
    )
}
