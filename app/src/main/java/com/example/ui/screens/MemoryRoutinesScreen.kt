package com.example.ui.screens

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.data.RoutineEntity
import com.example.ui.JarvisViewModel
import com.example.ui.components.GlassPanel
import com.example.ui.components.HudSectionTitle
import com.example.ui.components.StatusPill
import com.example.ui.theme.LocalJarvisPalette

@Composable
fun MemoryRoutinesScreen(viewModel: JarvisViewModel) {
    val palette = LocalJarvisPalette.current
    val memories by viewModel.memories.collectAsStateWithLifecycle()
    val routines by viewModel.routines.collectAsStateWithLifecycle()
    val prefs by viewModel.prefs.collectAsStateWithLifecycle()

    var selectedTab by remember { mutableIntStateOf(0) } // 0 = Memory, 1 = Routines
    var search by remember { mutableStateOf("") }
    var showAddMemory by remember { mutableStateOf(false) }
    var showAddRoutine by remember { mutableStateOf(false) }

    val filteredMemories = remember(memories, search) {
        if (search.isBlank()) memories
        else memories.filter {
            it.memoryKey.contains(search, ignoreCase = true) || it.memoryValue.contains(search, ignoreCase = true)
        }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Button(
                    onClick = { selectedTab = 0 },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (selectedTab == 0) palette.primary else palette.surfaceElevated,
                        contentColor = if (selectedTab == 0) palette.background else palette.onBackground
                    ),
                    modifier = Modifier.weight(1f).testTag("memory_tab_btn")
                ) {
                    Text("Memory (${memories.size})")
                }
                Button(
                    onClick = { selectedTab = 1 },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = if (selectedTab == 1) palette.primary else palette.surfaceElevated,
                        contentColor = if (selectedTab == 1) palette.background else palette.onBackground
                    ),
                    modifier = Modifier.weight(1f).testTag("routines_tab_btn")
                ) {
                    Text("Routines (${routines.size})")
                }
            }
        }

        if (selectedTab == 0) {
            item {
                GlassPanel(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text("Long-Term Memory", style = MaterialTheme.typography.titleMedium, color = palette.onBackground)
                            Text("Stored strictly locally in SQLite (Room).", style = MaterialTheme.typography.labelSmall, color = palette.onSurfaceMuted)
                        }
                        Switch(
                            checked = prefs.memoryEnabled,
                            onCheckedChange = { enabled -> viewModel.updatePrefs { it.copy(memoryEnabled = enabled) } }
                        )
                    }
                    Spacer(modifier = Modifier.height(8.dp))
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                        Button(
                            onClick = { showAddMemory = true },
                            colors = ButtonDefaults.buttonColors(containerColor = palette.primary),
                            modifier = Modifier.weight(1f).testTag("add_memory_btn")
                        ) {
                            Icon(Icons.Outlined.Add, null, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("Add Memory")
                        }
                        OutlinedButton(
                            onClick = { viewModel.clearChatHistory() },
                            modifier = Modifier.weight(1f)
                        ) {
                            Text("Clear Chat")
                        }
                    }
                }
            }

            item {
                OutlinedTextField(
                    value = search,
                    onValueChange = { search = it },
                    leadingIcon = { Icon(Icons.Outlined.Search, null, tint = palette.primary) },
                    placeholder = { Text("Search memory…") },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
            }

            items(filteredMemories, key = { it.id }) { mem ->
                GlassPanel(modifier = Modifier.fillMaxWidth(), padding = 12.dp) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(modifier = Modifier.weight(1f)) {
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Text(mem.memoryKey, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = palette.primary)
                                Spacer(modifier = Modifier.width(8.dp))
                                StatusPill(mem.category.uppercase(), palette.secondary)
                            }
                            Spacer(modifier = Modifier.height(4.dp))
                            Text(mem.memoryValue, style = MaterialTheme.typography.bodyLarge, color = palette.onBackground)
                        }
                        IconButton(onClick = { viewModel.deleteMemory(mem.id) }) {
                            Icon(Icons.Outlined.Delete, "Delete memory", tint = palette.danger)
                        }
                    }
                }
            }
        } else {
            item {
                HudSectionTitle(
                    title = "Automation Routines",
                    trailing = {
                        Button(
                            onClick = { showAddRoutine = true },
                            colors = ButtonDefaults.buttonColors(containerColor = palette.primary),
                            modifier = Modifier.testTag("add_routine_btn")
                        ) {
                            Icon(Icons.Outlined.Add, null, modifier = Modifier.size(16.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text("New")
                        }
                    }
                )
            }
            items(routines, key = { it.id }) { routine ->
                GlassPanel(modifier = Modifier.fillMaxWidth()) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                        modifier = Modifier.fillMaxWidth()
                    ) {
                        Column(modifier = Modifier.weight(1f)) {
                            Text(routine.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = palette.primary)
                            Text("Voice: “${routine.voiceTrigger}”", style = MaterialTheme.typography.labelSmall, color = palette.secondary)
                        }
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            IconButton(
                                onClick = { viewModel.runRoutine(routine) },
                                modifier = Modifier.testTag("run_routine_${routine.id}")
                            ) {
                                Icon(Icons.Outlined.PlayArrow, "Run routine", tint = palette.success)
                            }
                            IconButton(onClick = { viewModel.deleteRoutine(routine.id) }) {
                                Icon(Icons.Outlined.Delete, "Delete routine", tint = palette.danger)
                            }
                        }
                    }
                    if (routine.description.isNotBlank()) {
                        Text(routine.description, style = MaterialTheme.typography.bodyMedium, color = palette.onSurfaceMuted)
                    }
                    Spacer(modifier = Modifier.height(6.dp))
                    val chips = buildList {
                        routine.targetVolumePercent?.let { add("VOL $it%") }
                        routine.targetBrightnessPercent?.let { add("BRIGHT $it%") }
                        if (routine.launchUrl.isNotBlank()) add("OPEN LINK")
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        chips.forEach { StatusPill(it, palette.primary) }
                    }
                }
            }
        }
    }

    if (showAddMemory) {
        var keyText by remember { mutableStateOf("") }
        var valText by remember { mutableStateOf("") }
        var catText by remember { mutableStateOf("preference") }
        AlertDialog(
            onDismissRequest = { showAddMemory = false },
            containerColor = palette.surfaceElevated,
            title = { Text("Add Personal Memory", color = palette.primary) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(value = keyText, onValueChange = { keyText = it }, label = { Text("Title / Key") }, singleLine = true)
                    OutlinedTextField(value = valText, onValueChange = { valText = it }, label = { Text("Value") })
                    OutlinedTextField(value = catText, onValueChange = { catText = it }, label = { Text("Category (preference/note/app)") }, singleLine = true)
                }
            },
            confirmButton = {
                Button(onClick = {
                    viewModel.addMemory(catText.ifBlank { "note" }, keyText, valText)
                    showAddMemory = false
                }) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { showAddMemory = false }) { Text("Cancel") }
            }
        )
    }

    if (showAddRoutine) {
        var name by remember { mutableStateOf("") }
        var trigger by remember { mutableStateOf("") }
        var desc by remember { mutableStateOf("") }
        var vol by remember { mutableStateOf("50") }
        var bright by remember { mutableStateOf("65") }
        var url by remember { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { showAddRoutine = false },
            containerColor = palette.surfaceElevated,
            title = { Text("Create Routine", color = palette.primary) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    OutlinedTextField(value = name, onValueChange = { name = it }, label = { Text("Routine Name") }, singleLine = true)
                    OutlinedTextField(value = trigger, onValueChange = { trigger = it }, label = { Text("Voice Trigger") }, singleLine = true)
                    OutlinedTextField(value = desc, onValueChange = { desc = it }, label = { Text("Description") }, singleLine = true)
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedTextField(value = vol, onValueChange = { vol = it }, label = { Text("Vol %") }, singleLine = true, modifier = Modifier.weight(1f))
                        OutlinedTextField(value = bright, onValueChange = { bright = it }, label = { Text("Bright %") }, singleLine = true, modifier = Modifier.weight(1f))
                    }
                    OutlinedTextField(value = url, onValueChange = { url = it }, label = { Text("Launch URL (optional)") }, singleLine = true)
                }
            },
            confirmButton = {
                Button(onClick = {
                    if (name.isNotBlank()) {
                        viewModel.saveRoutine(
                            RoutineEntity(
                                name = name.trim(),
                                voiceTrigger = trigger.trim().ifBlank { name.trim().lowercase() },
                                description = desc.trim(),
                                targetVolumePercent = vol.toIntOrNull()?.coerceIn(0, 100),
                                targetBrightnessPercent = bright.toIntOrNull()?.coerceIn(5, 100),
                                launchUrl = url.trim()
                            )
                        )
                    }
                    showAddRoutine = false
                }) { Text("Save") }
            },
            dismissButton = {
                TextButton(onClick = { showAddRoutine = false }) { Text("Cancel") }
            }
        )
    }
}
