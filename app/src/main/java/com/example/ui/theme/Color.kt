package com.example.ui.theme

import androidx.compose.ui.graphics.Color
import com.example.data.AppearancePrefs
import com.example.data.JarvisThemeId

data class JarvisPalette(
    val isDark: Boolean,
    val background: Color,
    val surfaceGlass: Color,
    val surfaceElevated: Color,
    val primary: Color,
    val secondary: Color,
    val accent: Color,
    val onBackground: Color,
    val onSurfaceMuted: Color,
    val borderGlow: Color,
    val success: Color,
    val warning: Color,
    val danger: Color
)

fun resolveJarvisPalette(prefs: AppearancePrefs): JarvisPalette = when (prefs.themeId) {
    JarvisThemeId.STARK_BLUE -> JarvisPalette(
        isDark = true,
        background = Color(0xFF030A18),
        surfaceGlass = Color(0xCC07152B),
        surfaceElevated = Color(0xFF0C203D),
        primary = Color(0xFF00D4FF),
        secondary = Color(0xFF38F6FF),
        accent = Color(0xFF2979FF),
        onBackground = Color(0xFFEAF7FF),
        onSurfaceMuted = Color(0xFF8AA8C7),
        borderGlow = Color(0x6600D4FF),
        success = Color(0xFF00E676),
        warning = Color(0xFFFFB74D),
        danger = Color(0xFFFF3B5C)
    )
    JarvisThemeId.IRON_RED -> JarvisPalette(
        isDark = true,
        background = Color(0xFF130608),
        surfaceGlass = Color(0xCC220B0F),
        surfaceElevated = Color(0xFF331117),
        primary = Color(0xFFFF453A),
        secondary = Color(0xFFFFB800),
        accent = Color(0xFFFF7A00),
        onBackground = Color(0xFFFFF1EF),
        onSurfaceMuted = Color(0xFFC99993),
        borderGlow = Color(0x66FF453A),
        success = Color(0xFF30D158),
        warning = Color(0xFFFFD60A),
        danger = Color(0xFFFF2D55)
    )
    JarvisThemeId.MATRIX_GREEN -> JarvisPalette(
        isDark = true,
        background = Color(0xFF020C06),
        surfaceGlass = Color(0xCC051C0E),
        surfaceElevated = Color(0xFF0A2A16),
        primary = Color(0xFF00FF7F),
        secondary = Color(0xFF39FF14),
        accent = Color(0xFF19C37D),
        onBackground = Color(0xFFE6FFF0),
        onSurfaceMuted = Color(0xFF7BB892),
        borderGlow = Color(0x6600FF7F),
        success = Color(0xFF00FF7F),
        warning = Color(0xFFFFC107),
        danger = Color(0xFFFF4D6D)
    )
    JarvisThemeId.CYBERPUNK_PURPLE -> JarvisPalette(
        isDark = true,
        background = Color(0xFF0C0417),
        surfaceGlass = Color(0xCC190A2E),
        surfaceElevated = Color(0xFF281145),
        primary = Color(0xFFC084FC),
        secondary = Color(0xFF00F0FF),
        accent = Color(0xFFF472B6),
        onBackground = Color(0xFFF8EEFF),
        onSurfaceMuted = Color(0xFFB395CF),
        borderGlow = Color(0x66C084FC),
        success = Color(0xFF34D399),
        warning = Color(0xFFFBBF24),
        danger = Color(0xFFFB7185)
    )
    JarvisThemeId.MINIMAL_WHITE -> JarvisPalette(
        isDark = false,
        background = Color(0xFFF2F6FC),
        surfaceGlass = Color(0xE6FFFFFF),
        surfaceElevated = Color(0xFFE4ECF7),
        primary = Color(0xFF0066FF),
        secondary = Color(0xFF00A3FF),
        accent = Color(0xFF0EA5E9),
        onBackground = Color(0xFF0B192C),
        onSurfaceMuted = Color(0xFF536982),
        borderGlow = Color(0x4D0066FF),
        success = Color(0xFF059669),
        warning = Color(0xFFD97706),
        danger = Color(0xFFDC2626)
    )
    JarvisThemeId.DARK_BLACK -> JarvisPalette(
        isDark = true,
        background = Color(0xFF000000),
        surfaceGlass = Color(0xE00C0D12),
        surfaceElevated = Color(0xFF161820),
        primary = Color(0xFF64D2FF),
        secondary = Color(0xFFA6E3FF),
        accent = Color(0xFF5E5CE6),
        onBackground = Color(0xFFF5F7FA),
        onSurfaceMuted = Color(0xFF8E95A5),
        borderGlow = Color(0x5964D2FF),
        success = Color(0xFF32D74B),
        warning = Color(0xFFFFD60A),
        danger = Color(0xFFFF453A)
    )
    JarvisThemeId.CUSTOM -> {
        val bg = Color(prefs.customBgHex)
        val primary = Color(prefs.customPrimaryHex)
        val secondary = Color(prefs.customSecondaryHex)
        val accent = Color(prefs.customAccentHex)
        val isDark = luminance(bg) < 0.5f
        JarvisPalette(
            isDark = isDark,
            background = bg,
            surfaceGlass = if (isDark) Color(0xCC0A1324) else Color(0xE6FFFFFF),
            surfaceElevated = if (isDark) Color(0xFF13223B) else Color(0xFFE7EDF6),
            primary = primary,
            secondary = secondary,
            accent = accent,
            onBackground = if (isDark) Color(0xFFF0F6FF) else Color(0xFF0E1726),
            onSurfaceMuted = if (isDark) Color(0xFF94A3B8) else Color(0xFF475569),
            borderGlow = primary.copy(alpha = 0.45f),
            success = Color(0xFF00E676),
            warning = Color(0xFFFFB74D),
            danger = Color(0xFFFF3B5C)
        )
    }
}

private fun luminance(color: Color): Float =
    0.299f * color.red + 0.587f * color.green + 0.114f * color.blue
