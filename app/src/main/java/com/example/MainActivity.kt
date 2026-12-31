package com.example

import android.Manifest
import android.content.pm.PackageManager
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import coil.compose.AsyncImage
import com.example.core.configureAppCheck
import com.example.data.CoreState
import com.example.data.JarvisDestination
import com.example.ui.JarvisViewModel
import com.example.ui.components.ConfirmationModal
import com.example.ui.components.JarvisAiCore
import com.example.ui.components.JarvisBottomDock
import com.example.ui.components.JarvisNavRail
import com.example.ui.components.JarvisTopBar
import com.example.ui.components.StatusColor
import com.example.ui.screens.AppsScreen
import com.example.ui.screens.AuthScreen
import com.example.ui.screens.BrowserScreen
import com.google.firebase.Firebase
import com.google.firebase.auth.FirebaseAuth
import com.google.firebase.auth.auth
import com.example.ui.screens.FilesScreen
import com.example.ui.screens.HomeScreen
import com.example.ui.screens.MarketScreen
import com.example.ui.screens.MediaScreen
import com.example.ui.screens.MemoryRoutinesScreen
import com.example.ui.screens.SettingsScreen
import com.example.ui.screens.WeatherScreen
import com.example.ui.theme.JarvisTheme
import com.example.ui.theme.LocalJarvisPalette

class MainActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        // STEP 1: Configure Firebase App Check with launch intent before any UI or ViewModels.
        configureAppCheck(this, intent)

        enableEdgeToEdge()

        setContent {
            var currentUser by remember { mutableStateOf(Firebase.auth.currentUser) }
            DisposableEffect(Unit) {
                val listener = FirebaseAuth.AuthStateListener { auth -> currentUser = auth.currentUser }
                Firebase.auth.addAuthStateListener(listener)
                onDispose { Firebase.auth.removeAuthStateListener(listener) }
            }

            if (currentUser == null) {
                JarvisTheme {
                    AuthScreen(onAuthSuccess = { currentUser = Firebase.auth.currentUser })
                }
            } else {
                val uid = currentUser!!.uid
                val email = currentUser!!.email
                key(uid) {
                    val jarvisViewModel: JarvisViewModel = viewModel(key = uid)
                    val prefs by jarvisViewModel.prefs.collectAsStateWithLifecycle()
                    val windowBrightness by jarvisViewModel.windowBrightness.collectAsStateWithLifecycle()

                    LaunchedEffect(uid) {
                        jarvisViewModel.bindCloudUser(uid, email)
                    }

                    LaunchedEffect(windowBrightness) {
                        if (windowBrightness != null) {
                            val lp = window.attributes
                            lp.screenBrightness = windowBrightness!!.coerceIn(0.05f, 1f)
                            window.attributes = lp
                        }
                    }

                    JarvisTheme(prefs = prefs) {
                        JarvisRootShell(viewModel = jarvisViewModel)
                    }
                }
            }
        }
    }
}

@Composable
private fun JarvisRootShell(viewModel: JarvisViewModel) {
    val palette = LocalJarvisPalette.current
    val context = LocalContext.current
    val currentDest by viewModel.currentDestination.collectAsStateWithLifecycle()
    val assistantMode by viewModel.assistantMode.collectAsStateWithLifecycle()
    val micMuted by viewModel.micMuted.collectAsStateWithLifecycle()
    val speakerMuted by viewModel.speakerMuted.collectAsStateWithLifecycle()
    val telemetry by viewModel.telemetry.collectAsStateWithLifecycle()
    val prefs by viewModel.prefs.collectAsStateWithLifecycle()
    val lastBanner by viewModel.lastBanner.collectAsStateWithLifecycle()
    val pendingAction by viewModel.pendingAction.collectAsStateWithLifecycle()
    val showWelcome by viewModel.showWelcomeOverlay.collectAsStateWithLifecycle()

    val micPermissionLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        if (granted) {
            viewModel.startVoiceCommand()
        } else {
            viewModel.submitCommand("Microphone permission was denied — voice input unavailable.")
        }
    }

    val onRequestMicAndSpeak: () -> Unit = {
        val granted = ContextCompat.checkSelfPermission(
            context,
            Manifest.permission.RECORD_AUDIO
        ) == PackageManager.PERMISSION_GRANTED
        if (granted) viewModel.startVoiceCommand()
        else micPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
    }

    // Back button returns secondary screens cleanly to Home.
    if (currentDest != JarvisDestination.HOME) {
        BackHandler { viewModel.navigate(JarvisDestination.HOME) }
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(palette.background)
    ) {
        // Subtle generated holographic HUD backdrop texture loaded via Coil AsyncImage
        if (palette.isDark) {
            val previewPainter = if (LocalInspectionMode.current) {
                painterResource(R.drawable.img_hud_backdrop_1798729580385)
            } else null
            AsyncImage(
                model = R.drawable.img_hud_backdrop_1798729580385,
                contentDescription = null,
                placeholder = previewPainter,
                error = previewPainter,
                contentScale = ContentScale.Crop,
                modifier = Modifier
                    .fillMaxSize()
                    .alpha(0.32f)
            )
        }

        BoxWithConstraints(modifier = Modifier.fillMaxSize()) {
            val isExpanded = maxWidth >= 840.dp
            Row(modifier = Modifier.fillMaxSize()) {
                if (isExpanded) {
                    JarvisNavRail(
                        current = currentDest,
                        onNavigate = { viewModel.navigate(it) }
                    )
                }

                Column(modifier = Modifier.weight(1f).fillMaxSize()) {
                    JarvisTopBar(
                        assistantName = prefs.assistantName,
                        mode = assistantMode,
                        isOnline = telemetry.isOnline,
                        micMuted = micMuted,
                        speakerMuted = speakerMuted,
                        onMicToggle = { viewModel.toggleMicMute() },
                        onSpeakerToggle = { viewModel.toggleSpeakerMute() },
                        onPauseToggle = { viewModel.toggleEmergencyPause() }
                    )

                    AnimatedVisibility(visible = lastBanner != null) {
                        lastBanner?.let { (status, text) ->
                            val c = StatusColor(status)
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 4.dp)
                                    .clip(RoundedCornerShape(10.dp))
                                    .background(c.copy(alpha = 0.16f))
                                    .clickable { viewModel.dismissBanner() }
                                    .padding(start = 12.dp, end = 4.dp, top = 2.dp, bottom = 2.dp)
                            ) {
                                Text(
                                    text = "${status.label}: $text",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = c,
                                    modifier = Modifier.weight(1f)
                                )
                                IconButton(onClick = { viewModel.dismissBanner() }) {
                                    Icon(Icons.Outlined.Close, "Dismiss banner", tint = c, modifier = Modifier.size(16.dp))
                                }
                            }
                        }
                    }

                    Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                        when (currentDest) {
                            JarvisDestination.HOME -> HomeScreen(viewModel, onRequestMicAndSpeak)
                            JarvisDestination.APPS -> AppsScreen(viewModel)
                            JarvisDestination.MEDIA -> MediaScreen(viewModel)
                            JarvisDestination.BROWSER -> BrowserScreen(viewModel)
                            JarvisDestination.FILES -> FilesScreen(viewModel)
                            JarvisDestination.MARKET -> MarketScreen(viewModel)
                            JarvisDestination.WEATHER -> WeatherScreen(viewModel)
                            JarvisDestination.MEMORY -> MemoryRoutinesScreen(viewModel)
                            JarvisDestination.SETTINGS -> SettingsScreen(viewModel)
                        }
                    }

                    if (!isExpanded) {
                        JarvisBottomDock(
                            current = currentDest,
                            onNavigate = { viewModel.navigate(it) }
                        )
                    }
                }
            }
        }

        // Welcome startup overlay animation
        AnimatedVisibility(
            visible = showWelcome,
            enter = fadeIn(),
            exit = fadeOut()
        ) {
            Box(
                contentAlignment = Alignment.Center,
                modifier = Modifier
                    .fillMaxSize()
                    .background(palette.background.copy(alpha = 0.96f))
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    JarvisAiCore(
                        coreState = CoreState.EXECUTING,
                        rmsLevel = 0.4f,
                        reducedAnimations = prefs.reducedAnimations,
                        size = 210.dp,
                        onClick = {}
                    )
                    Spacer(modifier = Modifier.height(16.dp))
                    Text(
                        text = viewModel.buildTimeGreeting(),
                        style = MaterialTheme.typography.headlineMedium,
                        color = palette.primary
                    )
                    Spacer(modifier = Modifier.height(6.dp))
                    Text(
                        text = "INITIALIZING COMMAND CENTER • GEMINI READY",
                        style = MaterialTheme.typography.labelSmall,
                        color = palette.secondary
                    )
                }
            }
        }

        pendingAction?.let { action ->
            ConfirmationModal(
                pending = action,
                onConfirm = { viewModel.confirmPendingSensitiveAction() },
                onDismiss = { viewModel.cancelPendingAction() }
            )
        }
    }
}
