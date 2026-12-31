package com.example.ui.components

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.ripple
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.example.R
import com.example.data.CoreState
import com.example.ui.theme.LocalJarvisPalette
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

@Composable
fun JarvisAiCore(
    coreState: CoreState,
    rmsLevel: Float,
    reducedAnimations: Boolean,
    size: Dp = 200.dp,
    onClick: () -> Unit
) {
    val palette = LocalJarvisPalette.current
    val coreCd = stringResource(R.string.cd_ai_core)

    val activeColor = when (coreState) {
        CoreState.ERROR -> palette.danger
        CoreState.OFFLINE -> palette.warning
        CoreState.MUTED -> palette.onSurfaceMuted.copy(alpha = 0.5f)
        CoreState.LISTENING -> palette.secondary
        CoreState.THINKING -> palette.accent
        CoreState.SPEAKING -> palette.secondary
        CoreState.EXECUTING -> palette.success
        CoreState.IDLE -> palette.primary
    }

    val spinDuration = when (coreState) {
        CoreState.THINKING -> 2200
        CoreState.EXECUTING -> 1600
        CoreState.LISTENING -> 4200
        CoreState.SPEAKING -> 3400
        CoreState.MUTED, CoreState.OFFLINE -> 22000
        else -> 9500
    }

    val infiniteTransition = rememberInfiniteTransition(label = "jarvis_core")
    val outerAngle by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = if (reducedAnimations) 28000 else spinDuration, easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "outer_angle"
    )
    val innerAngle by infiniteTransition.animateFloat(
        initialValue = 360f,
        targetValue = 0f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = if (reducedAnimations) 34000 else (spinDuration * 0.72f).toInt(), easing = LinearEasing),
            repeatMode = RepeatMode.Restart
        ),
        label = "inner_angle"
    )
    val pulse by infiniteTransition.animateFloat(
        initialValue = 0.88f,
        targetValue = 1.08f,
        animationSpec = infiniteRepeatable(
            animation = tween(
                durationMillis = when (coreState) {
                    CoreState.LISTENING -> 550
                    CoreState.SPEAKING -> 420
                    CoreState.ERROR -> 650
                    else -> 1800
                }
            ),
            repeatMode = RepeatMode.Reverse
        ),
        label = "pulse"
    )
    val effectivePulse = if (reducedAnimations || coreState == CoreState.MUTED) 1f else pulse
    val waveBoost = (rmsLevel * 0.25f).coerceIn(0f, 0.25f)

    Column(
        horizontalAlignment = Alignment.CenterHorizontally,
        modifier = Modifier
            .semantics { contentDescription = "$coreCd, state ${coreState.displayLabel}" }
    ) {
        Box(
            contentAlignment = Alignment.Center,
            modifier = Modifier
                .size(size)
                .clip(CircleShape)
                .testTag("jarvis_ai_core")
                .clickable(
                    interactionSource = remember { MutableInteractionSource() },
                    indication = ripple(bounded = true, color = activeColor),
                    onClick = onClick
                )
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val center = Offset(this.size.width / 2f, this.size.height / 2f)
                val maxR = this.size.minDimension / 2f

                // Ambient radial glow behind the core
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(
                            activeColor.copy(alpha = if (coreState == CoreState.MUTED) 0.08f else 0.30f),
                            activeColor.copy(alpha = 0.06f),
                            Color.Transparent
                        ),
                        center = center,
                        radius = maxR * (0.95f * effectivePulse + waveBoost)
                    ),
                    radius = maxR,
                    center = center
                )

                // Outer segmented dashed telemetry ring
                val outerRadius = maxR * 0.89f
                rotate(degrees = if (reducedAnimations) 0f else outerAngle, pivot = center) {
                    val stroke = Stroke(
                        width = maxR * 0.018f,
                        cap = StrokeCap.Round,
                        pathEffect = if (coreState == CoreState.OFFLINE) {
                            PathEffect.dashPathEffect(floatArrayOf(12f, 16f), 0f)
                        } else null
                    )
                    val topLeft = Offset(center.x - outerRadius, center.y - outerRadius)
                    val arcSize = Size(outerRadius * 2, outerRadius * 2)
                    drawArc(activeColor.copy(alpha = 0.8f), 0f, 68f, false, topLeft, arcSize, style = stroke)
                    drawArc(activeColor.copy(alpha = 0.35f), 85f, 40f, false, topLeft, arcSize, style = stroke)
                    drawArc(activeColor.copy(alpha = 0.85f), 140f, 75f, false, topLeft, arcSize, style = stroke)
                    drawArc(activeColor.copy(alpha = 0.45f), 235f, 55f, false, topLeft, arcSize, style = stroke)
                    drawArc(activeColor.copy(alpha = 0.9f), 308f, 36f, false, topLeft, arcSize, style = stroke)
                }

                // Voice-reactive radial equalizer ticks
                val tickBase = maxR * 0.72f
                val tickCount = 36
                for (i in 0 until tickCount) {
                    val angleRad = (i * (360.0 / tickCount)) * (PI / 180.0)
                    val waveAmp = when (coreState) {
                        CoreState.LISTENING -> 0.03f + waveBoost * 0.55f + (if (i % 3 == 0) 0.03f else 0.01f) * sin(outerAngle * 0.1f + i).toFloat().let { kotlin.math.abs(it) }
                        CoreState.SPEAKING -> 0.035f + 0.055f * kotlin.math.abs(sin((outerAngle * 0.08f) + i * 0.7f).toFloat())
                        CoreState.THINKING -> 0.025f + if (i % 4 == 0) 0.03f else 0.01f
                        else -> if (i % 3 == 0) 0.032f else 0.016f
                    }
                    val startR = tickBase
                    val endR = tickBase + maxR * waveAmp
                    val sx = center.x + (startR * cos(angleRad)).toFloat()
                    val sy = center.y + (startR * sin(angleRad)).toFloat()
                    val ex = center.x + (endR * cos(angleRad)).toFloat()
                    val ey = center.y + (endR * sin(angleRad)).toFloat()
                    drawLine(
                        color = activeColor.copy(alpha = if (i % 3 == 0) 0.85f else 0.42f),
                        start = Offset(sx, sy),
                        end = Offset(ex, ey),
                        strokeWidth = maxR * 0.016f,
                        cap = StrokeCap.Round
                    )
                }

                // Counter-rotating mid reactor arc
                val midRadius = maxR * 0.61f
                rotate(degrees = if (reducedAnimations) 45f else innerAngle, pivot = center) {
                    val midStroke = Stroke(width = maxR * 0.042f, cap = StrokeCap.Butt)
                    val topLeft = Offset(center.x - midRadius, center.y - midRadius)
                    val arcSize = Size(midRadius * 2, midRadius * 2)
                    drawArc(activeColor.copy(alpha = 0.22f), 0f, 360f, false, topLeft, arcSize, style = Stroke(maxR * 0.012f))
                    drawArc(activeColor.copy(alpha = 0.9f), 15f, 95f, false, topLeft, arcSize, style = midStroke)
                    drawArc(palette.secondary.copy(alpha = 0.85f), 155f, 70f, false, topLeft, arcSize, style = midStroke)
                    drawArc(activeColor.copy(alpha = 0.7f), 265f, 50f, false, topLeft, arcSize, style = midStroke)
                }

                // Inner nucleus ring
                val nucleusR = maxR * 0.34f * (0.94f + (effectivePulse - 0.94f) * 0.45f + waveBoost * 0.2f)
                drawCircle(
                    color = palette.surfaceElevated.copy(alpha = 0.88f),
                    radius = nucleusR,
                    center = center
                )
                drawCircle(
                    color = activeColor.copy(alpha = 0.95f),
                    radius = nucleusR,
                    center = center,
                    style = Stroke(width = maxR * 0.025f)
                )

                // Crystalline diamond core emblem
                val d = nucleusR * 0.56f
                val diamond = Path().apply {
                    moveTo(center.x, center.y - d)
                    lineTo(center.x + d * 0.78f, center.y)
                    lineTo(center.x, center.y + d)
                    lineTo(center.x - d * 0.78f, center.y)
                    close()
                }
                drawPath(
                    path = diamond,
                    brush = Brush.verticalGradient(
                        colors = listOf(Color.White.copy(alpha = 0.95f), activeColor),
                        startY = center.y - d,
                        endY = center.y + d
                    )
                )
                drawCircle(
                    color = Color.White.copy(alpha = if (coreState == CoreState.MUTED) 0.4f else 0.95f),
                    radius = nucleusR * 0.14f,
                    center = center
                )
            }
        }
        Spacer(modifier = Modifier.height(4.dp))
        Text(
            text = when (coreState) {
                CoreState.LISTENING -> "LISTENING • SPEAK NOW"
                CoreState.THINKING -> "THINKING • PROCESSING"
                CoreState.SPEAKING -> "SPEAKING • VOICE ACTIVE"
                CoreState.EXECUTING -> "EXECUTING ACTION"
                CoreState.ERROR -> "ERROR • TAP TO RETRY"
                CoreState.MUTED -> "MUTED / PAUSED"
                CoreState.OFFLINE -> "OFFLINE • LOCAL MODE"
                CoreState.IDLE -> "TAP CORE TO SPEAK"
            },
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.SemiBold,
            color = activeColor,
            modifier = Modifier.padding(horizontal = 8.dp)
        )
    }
}
