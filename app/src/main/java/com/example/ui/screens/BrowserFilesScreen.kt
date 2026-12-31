package com.example.ui.screens

import android.graphics.Bitmap
import android.graphics.ImageDecoder
import android.os.Build
import android.provider.MediaStore
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.material.icons.outlined.Description
import androidx.compose.material.icons.outlined.FolderOpen
import androidx.compose.material.icons.outlined.ImageSearch
import androidx.compose.material.icons.outlined.Language
import androidx.compose.material.icons.outlined.OpenInNew
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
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
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.ui.JarvisViewModel
import com.example.ui.components.GlassPanel
import com.example.ui.components.HudSectionTitle
import com.example.ui.components.StatusPill
import com.example.ui.theme.LocalJarvisPalette

@Composable
fun BrowserScreen(viewModel: JarvisViewModel) {
    val palette = LocalJarvisPalette.current
    val recentUrls by viewModel.recentUrls.collectAsStateWithLifecycle()
    var addressInput by remember { mutableStateOf("") }

    val bookmarks = listOf(
        "Google" to "https://www.google.com",
        "YouTube" to "https://www.youtube.com",
        "Wikipedia" to "https://en.wikipedia.org",
        "GitHub" to "https://github.com",
        "NSE India" to "https://www.nseindia.com",
        "Moneycontrol" to "https://www.moneycontrol.com"
    )

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            HudSectionTitle(title = "Browser & Web Search")
            Spacer(modifier = Modifier.height(8.dp))
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                OutlinedTextField(
                    value = addressInput,
                    onValueChange = { addressInput = it },
                    placeholder = { Text("Enter URL or search query…") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = palette.primary,
                        unfocusedBorderColor = palette.borderGlow
                    ),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth().testTag("browser_omnibox_input")
                )
                Spacer(modifier = Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                    Button(
                        onClick = {
                            val q = addressInput.trim()
                            if (q.isNotBlank()) {
                                if (q.startsWith("http") || (q.contains(".") && !q.contains(" "))) {
                                    viewModel.openWebUrl(q)
                                } else {
                                    viewModel.searchWeb(q)
                                }
                            }
                        },
                        colors = ButtonDefaults.buttonColors(containerColor = palette.primary),
                        modifier = Modifier.weight(1f).testTag("browser_go_btn")
                    ) {
                        Icon(Icons.Outlined.Search, null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(6.dp))
                        Text("Go / Search")
                    }
                    OutlinedButton(
                        onClick = {
                            if (addressInput.isNotBlank()) {
                                viewModel.submitCommand("Explain or summarize this topic clearly: ${addressInput.trim()}")
                            }
                        },
                        modifier = Modifier.weight(1f)
                    ) {
                        Text("Ask AI")
                    }
                }
            }
        }

        item {
            HudSectionTitle(title = "Bookmarks")
        }
        items(bookmarks.chunked(2)) { row ->
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                row.forEach { (title, url) ->
                    GlassPanel(
                        padding = 12.dp,
                        modifier = Modifier
                            .weight(1f)
                            .heightIn(min = 54.dp)
                            .clickable { viewModel.openWebUrl(url) }
                    ) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.Language, null, tint = palette.primary, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(8.dp))
                            Text(title, style = MaterialTheme.typography.titleMedium, color = palette.onBackground)
                        }
                    }
                }
            }
        }

        item { HudSectionTitle(title = "Recent Links") }
        items(recentUrls) { url ->
            GlassPanel(
                padding = 10.dp,
                modifier = Modifier
                    .fillMaxWidth()
                    .clickable { viewModel.openWebUrl(url) }
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        url,
                        style = MaterialTheme.typography.labelLarge,
                        color = palette.secondary,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f)
                    )
                    Icon(Icons.Outlined.OpenInNew, "Open link", tint = palette.primary, modifier = Modifier.size(18.dp))
                }
            }
        }
    }
}

@Composable
fun FilesScreen(viewModel: JarvisViewModel) {
    val palette = LocalJarvisPalette.current
    val context = LocalContext.current
    val files by viewModel.authorizedFiles.collectAsStateWithLifecycle()
    val visionText by viewModel.visionAnalysisText.collectAsStateWithLifecycle()
    val visionBusy by viewModel.visionBusy.collectAsStateWithLifecycle()

    var filterText by remember { mutableStateOf("") }
    var visionPrompt by remember { mutableStateOf("") }

    val openDocumentLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) viewModel.addAuthorizedFile(uri)
    }

    val visionPicker = rememberLauncherForActivityResult(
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
                viewModel.analyzeVisionBitmap(bmp, visionPrompt.trim())
            }
        }
    }

    val filtered = remember(files, filterText) {
        if (filterText.isBlank()) files
        else files.filter { it.displayName.contains(filterText, ignoreCase = true) || it.mimeType.contains(filterText, ignoreCase = true) }
    }

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        // Screen & Image Vision Module
        item {
            HudSectionTitle(
                title = "Screen & Image Vision",
                trailing = { StatusPill("OPT-IN", palette.primary) }
            )
            Spacer(modifier = Modifier.height(8.dp))
            GlassPanel(modifier = Modifier.fillMaxWidth()) {
                Text(
                    "Pick any screenshot or photo to analyze text, UI errors, charts, or documents using Gemini multimodal Vision. Zero broad storage permissions needed.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = palette.onSurfaceMuted
                )
                Spacer(modifier = Modifier.height(8.dp))
                OutlinedTextField(
                    value = visionPrompt,
                    onValueChange = { visionPrompt = it },
                    placeholder = { Text("Optional question (e.g., explain this error)") },
                    singleLine = true,
                    colors = OutlinedTextFieldDefaults.colors(
                        focusedBorderColor = palette.primary,
                        unfocusedBorderColor = palette.borderGlow
                    ),
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
                Spacer(modifier = Modifier.height(8.dp))
                Button(
                    onClick = {
                        visionPicker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                    },
                    enabled = !visionBusy,
                    colors = ButtonDefaults.buttonColors(containerColor = palette.primary),
                    modifier = Modifier.fillMaxWidth().testTag("files_vision_pick_btn")
                ) {
                    if (visionBusy) {
                        CircularProgressIndicator(modifier = Modifier.size(18.dp), strokeWidth = 2.dp, color = palette.background)
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Analyzing…")
                    } else {
                        Icon(Icons.Outlined.ImageSearch, null, modifier = Modifier.size(18.dp))
                        Spacer(modifier = Modifier.width(8.dp))
                        Text("Pick Screenshot / Photo to Analyze")
                    }
                }
                if (visionText.isNotBlank()) {
                    Spacer(modifier = Modifier.height(10.dp))
                    Text(
                        visionText,
                        style = MaterialTheme.typography.bodyLarge,
                        color = palette.onBackground
                    )
                }
            }
        }

        // Authorized File Manager
        item {
            HudSectionTitle(title = "Authorized Files")
            Spacer(modifier = Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                Button(
                    onClick = { openDocumentLauncher.launch(arrayOf("*/*")) },
                    colors = ButtonDefaults.buttonColors(containerColor = palette.primary),
                    modifier = Modifier.weight(1f).testTag("files_open_picker_btn")
                ) {
                    Icon(Icons.Outlined.FolderOpen, null, modifier = Modifier.size(18.dp))
                    Spacer(modifier = Modifier.width(6.dp))
                    Text("Pick File")
                }
                OutlinedButton(
                    onClick = { viewModel.openAppQuery("Files") },
                    modifier = Modifier.weight(1f)
                ) {
                    Text("Open Files App")
                }
            }
        }

        if (files.isNotEmpty()) {
            item {
                OutlinedTextField(
                    value = filterText,
                    onValueChange = { filterText = it },
                    placeholder = { Text("Filter selected files…") },
                    singleLine = true,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth()
                )
            }
        }

        if (filtered.isEmpty()) {
            item {
                GlassPanel(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        "No files authorized yet. Tap “Pick File” to safely select PDFs, docs, images, or notes using Android's zero-permission picker.",
                        style = MaterialTheme.typography.bodyMedium,
                        color = palette.onSurfaceMuted
                    )
                }
            }
        } else {
            items(filtered, key = { it.uriString }) { file ->
                GlassPanel(
                    padding = 12.dp,
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable { viewModel.openFile(file) }
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Outlined.Description, null, tint = palette.secondary)
                        Spacer(modifier = Modifier.width(10.dp))
                        Column(modifier = Modifier.weight(1f)) {
                            Text(file.displayName, style = MaterialTheme.typography.titleMedium, color = palette.onBackground, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text("${file.mimeType} • ${file.sizeBytes / 1024} KB", style = MaterialTheme.typography.labelSmall, color = palette.onSurfaceMuted)
                        }
                        Icon(Icons.Outlined.OpenInNew, "Open file", tint = palette.primary, modifier = Modifier.size(18.dp))
                    }
                }
            }
        }
    }
}
