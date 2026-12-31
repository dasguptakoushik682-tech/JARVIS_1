package com.example.ui.screens

import androidx.compose.foundation.background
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
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.VolumeUp
import androidx.compose.material.icons.outlined.Air
import androidx.compose.material.icons.outlined.Cloud
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Refresh
import androidx.compose.material.icons.outlined.Umbrella
import androidx.compose.material.icons.outlined.WaterDrop
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.example.data.MarketUiState
import com.example.data.WeatherUiState
import com.example.ui.JarvisViewModel
import com.example.ui.components.GlassPanel
import com.example.ui.components.HudSectionTitle
import com.example.ui.components.StatusPill
import com.example.ui.theme.LocalJarvisPalette

@Composable
fun MarketScreen(viewModel: JarvisViewModel) {
    val palette = LocalJarvisPalette.current
    val state by viewModel.marketState.collectAsStateWithLifecycle()

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp)
    ) {
        item {
            HudSectionTitle(
                title = "Markets & Assets",
                trailing = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { viewModel.refreshMarkets() }, modifier = Modifier.testTag("market_refresh_btn")) {
                            Icon(Icons.Outlined.Refresh, "Refresh markets", tint = palette.primary)
                        }
                        IconButton(
                            onClick = {
                                val s = state
                                if (s is MarketUiState.Success) {
                                    val spoken = s.quotes.filter { it.available }.take(4).joinToString(", ") { q ->
                                        "${q.name} at ${"%.1f".format(q.price ?: 0.0)}"
                                    }
                                    if (spoken.isNotBlank()) viewModel.speakText("Latest delayed market summary: $spoken")
                                    else viewModel.speakText("Market quotes are currently unavailable.")
                                }
                            }
                        ) {
                            Icon(Icons.AutoMirrored.Outlined.VolumeUp, "Speak market summary", tint = palette.secondary)
                        }
                    }
                }
            )
            Text(
                "Delayed public market quotes (Yahoo Finance) & live crypto (CoinGecko). Unavailable symbols are labeled honestly.",
                style = MaterialTheme.typography.bodyMedium,
                color = palette.onSurfaceMuted
            )
        }

        when (val s = state) {
            MarketUiState.Loading -> {
                item {
                    Box(
                        modifier = Modifier.fillMaxWidth().padding(32.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(color = palette.primary)
                    }
                }
            }
            is MarketUiState.Error -> {
                item {
                    GlassPanel(modifier = Modifier.fillMaxWidth(), borderColor = palette.danger.copy(alpha = 0.6f)) {
                        Text("Markets unavailable: ${s.message}", color = palette.danger, style = MaterialTheme.typography.bodyLarge)
                    }
                }
            }
            is MarketUiState.Success -> {
                item {
                    StatusPill("UPDATED ${s.updatedAt}", palette.primary)
                }
                val grouped = s.quotes.groupBy { it.category }
                grouped.forEach { (category, list) ->
                    item {
                        Spacer(modifier = Modifier.height(4.dp))
                        Text(category.uppercase(), style = MaterialTheme.typography.labelLarge, color = palette.secondary)
                    }
                    items(list, key = { it.symbol }) { q ->
                        val changeColor = when {
                            !q.available -> palette.onSurfaceMuted
                            (q.changePercent ?: 0.0) >= 0.0 -> palette.success
                            else -> palette.danger
                        }
                        GlassPanel(modifier = Modifier.fillMaxWidth(), padding = 12.dp) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                                modifier = Modifier.fillMaxWidth()
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(q.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = palette.onBackground)
                                    Text("${q.symbol} • ${q.delayedLabel}", style = MaterialTheme.typography.labelSmall, color = palette.onSurfaceMuted)
                                }
                                Column(horizontalAlignment = Alignment.End) {
                                    Text(
                                        text = if (q.available && q.price != null) {
                                            val prefix = if (q.currency == "INR") "₹" else "$"
                                            "$prefix${"%,.2f".format(q.price)}"
                                        } else "Unavailable",
                                        style = MaterialTheme.typography.titleMedium,
                                        color = palette.onBackground
                                    )
                                    Text(
                                        text = if (q.available && q.changePercent != null) {
                                            "${if (q.changePercent >= 0) "+" else ""}${"%.2f".format(q.changePercent)}%"
                                        } else "—",
                                        style = MaterialTheme.typography.labelLarge,
                                        color = changeColor
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun WeatherScreen(viewModel: JarvisViewModel) {
    val palette = LocalJarvisPalette.current
    val state by viewModel.weatherState.collectAsStateWithLifecycle()
    val prefs by viewModel.prefs.collectAsStateWithLifecycle()

    val cityPresets = listOf(
        Triple("Siliguri, West Bengal, India", 26.7271, 88.3953),
        Triple("Kolkata, West Bengal, India", 22.5726, 88.3639),
        Triple("New Delhi, India", 28.6139, 77.2090),
        Triple("Bengaluru, India", 12.9716, 77.5946)
    )

    LazyColumn(
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(14.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp)
    ) {
        item {
            HudSectionTitle(
                title = "Live Weather",
                trailing = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        IconButton(onClick = { viewModel.refreshWeather() }, modifier = Modifier.testTag("weather_refresh_btn")) {
                            Icon(Icons.Outlined.Refresh, "Refresh weather", tint = palette.primary)
                        }
                        IconButton(
                            onClick = {
                                val s = state
                                if (s is WeatherUiState.Success) {
                                    val d = s.data
                                    viewModel.speakText("Weather in ${d.locationName}: ${"%.1f".format(d.temperatureC)} degrees Celsius, ${d.condition}. Humidity ${d.humidityPercent} percent. Rain probability ${d.rainProbPercent} percent.")
                                }
                            }
                        ) {
                            Icon(Icons.AutoMirrored.Outlined.VolumeUp, "Speak weather report", tint = palette.secondary)
                        }
                    }
                }
            )
        }

        // Location switcher chips
        item {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp), modifier = Modifier.fillMaxWidth()) {
                cityPresets.forEach { (name, lat, lon) ->
                    val shortName = name.substringBefore(",")
                    val active = prefs.locationName.startsWith(shortName)
                    Box(
                        contentAlignment = Alignment.Center,
                        modifier = Modifier
                            .weight(1f)
                            .clip(RoundedCornerShape(10.dp))
                            .background(if (active) palette.primary.copy(alpha = 0.2f) else palette.surfaceGlass)
                            .clickable { viewModel.updateLocation(name, lat, lon) }
                            .padding(vertical = 10.dp, horizontal = 4.dp)
                    ) {
                        Text(
                            shortName,
                            style = MaterialTheme.typography.labelSmall,
                            color = if (active) palette.primary else palette.onSurfaceMuted,
                            maxLines = 1
                        )
                    }
                }
            }
        }

        when (val s = state) {
            WeatherUiState.Loading -> {
                item {
                    Box(
                        modifier = Modifier.fillMaxWidth().padding(32.dp),
                        contentAlignment = Alignment.Center
                    ) {
                        CircularProgressIndicator(color = palette.primary)
                    }
                }
            }
            is WeatherUiState.Error -> {
                item {
                    GlassPanel(modifier = Modifier.fillMaxWidth(), borderColor = palette.danger.copy(alpha = 0.6f)) {
                        Text("Weather unavailable: ${s.message}", color = palette.danger, style = MaterialTheme.typography.bodyLarge)
                        Spacer(modifier = Modifier.height(8.dp))
                        OutlinedButton(onClick = { viewModel.refreshWeather() }) { Text("Retry") }
                    }
                }
            }
            is WeatherUiState.Success -> {
                val d = s.data
                item {
                    GlassPanel(modifier = Modifier.fillMaxWidth(), padding = 18.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Outlined.LocationOn, null, tint = palette.primary, modifier = Modifier.size(18.dp))
                            Spacer(modifier = Modifier.width(4.dp))
                            Text(d.locationName, style = MaterialTheme.typography.titleMedium, color = palette.onBackground)
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column {
                                Text(
                                    "${"%.1f".format(d.temperatureC)}°C",
                                    style = MaterialTheme.typography.displayLarge,
                                    color = palette.primary
                                )
                                Text(d.condition, style = MaterialTheme.typography.titleLarge, color = palette.onBackground)
                                Text("Feels like ${"%.1f".format(d.feelsLikeC)}°C", style = MaterialTheme.typography.bodyMedium, color = palette.onSurfaceMuted)
                            }
                            Icon(Icons.Outlined.Cloud, null, tint = palette.secondary, modifier = Modifier.size(64.dp))
                        }
                        Spacer(modifier = Modifier.height(14.dp))
                        Row(
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            WeatherStat(Icons.Outlined.WaterDrop, "Humidity", "${d.humidityPercent}%")
                            WeatherStat(Icons.Outlined.Air, "Wind", "${"%.1f".format(d.windKmh)} km/h")
                            WeatherStat(Icons.Outlined.Umbrella, "Rain", "${d.rainProbPercent}%")
                        }
                        Spacer(modifier = Modifier.height(10.dp))
                        Text(
                            "Source: ${d.source} • Updated ${d.updatedAt}",
                            style = MaterialTheme.typography.labelSmall,
                            color = palette.onSurfaceMuted
                        )
                    }
                }

                item { HudSectionTitle(title = "5-Day Forecast") }
                items(d.daily) { day ->
                    GlassPanel(modifier = Modifier.fillMaxWidth(), padding = 12.dp) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                            modifier = Modifier.fillMaxWidth()
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(day.dateLabel, style = MaterialTheme.typography.titleMedium, color = palette.onBackground)
                                Text("${day.condition} • Rain ${day.rainProbPercent}%", style = MaterialTheme.typography.labelSmall, color = palette.onSurfaceMuted)
                            }
                            Text(
                                "${"%.0f".format(day.tempMaxC)}° / ${"%.0f".format(day.tempMinC)}°",
                                style = MaterialTheme.typography.titleMedium,
                                color = palette.secondary
                            )
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun WeatherStat(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    value: String
) {
    val palette = LocalJarvisPalette.current
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Icon(icon, label, tint = palette.primary, modifier = Modifier.size(20.dp))
        Spacer(modifier = Modifier.height(4.dp))
        Text(value, style = MaterialTheme.typography.titleMedium, color = palette.onBackground)
        Text(label, style = MaterialTheme.typography.labelSmall, color = palette.onSurfaceMuted)
    }
}
