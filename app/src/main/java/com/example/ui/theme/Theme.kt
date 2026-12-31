package com.example.ui.theme

import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Shapes
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.unit.dp
import com.example.data.AppearancePrefs

val LocalJarvisPalette = staticCompositionLocalOf { resolveJarvisPalette(AppearancePrefs()) }

private val JarvisShapes = Shapes(
    extraSmall = RoundedCornerShape(6.dp),
    small = RoundedCornerShape(10.dp),
    medium = RoundedCornerShape(14.dp),
    large = RoundedCornerShape(18.dp),
    extraLarge = RoundedCornerShape(24.dp)
)

@Composable
fun JarvisTheme(
    prefs: AppearancePrefs = AppearancePrefs(),
    content: @Composable () -> Unit
) {
    val palette = resolveJarvisPalette(prefs)
    val colorScheme = if (palette.isDark) {
        darkColorScheme(
            primary = palette.primary,
            secondary = palette.secondary,
            tertiary = palette.accent,
            background = palette.background,
            surface = palette.surfaceGlass,
            surfaceVariant = palette.surfaceElevated,
            onPrimary = palette.background,
            onSecondary = palette.background,
            onBackground = palette.onBackground,
            onSurface = palette.onBackground,
            onSurfaceVariant = palette.onSurfaceMuted,
            error = palette.danger,
            outline = palette.borderGlow
        )
    } else {
        lightColorScheme(
            primary = palette.primary,
            secondary = palette.secondary,
            tertiary = palette.accent,
            background = palette.background,
            surface = palette.surfaceGlass,
            surfaceVariant = palette.surfaceElevated,
            onPrimary = palette.background,
            onSecondary = palette.background,
            onBackground = palette.onBackground,
            onSurface = palette.onBackground,
            onSurfaceVariant = palette.onSurfaceMuted,
            error = palette.danger,
            outline = palette.borderGlow
        )
    }

    CompositionLocalProvider(LocalJarvisPalette provides palette) {
        MaterialTheme(
            colorScheme = colorScheme,
            typography = JarvisTypography,
            shapes = JarvisShapes,
            content = content
        )
    }
}
