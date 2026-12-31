package com.example.core

import com.example.data.WeatherData
import com.example.data.WeatherDay
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

class WeatherRepository {

    private val client = OkHttpClient.Builder()
        .connectTimeout(12, TimeUnit.SECONDS)
        .readTimeout(15, TimeUnit.SECONDS)
        .build()

    suspend fun fetchWeather(
        locationName: String,
        lat: Double,
        lon: Double
    ): Result<WeatherData> = withContext(Dispatchers.IO) {
        try {
            val url = "https://api.open-meteo.com/v1/forecast" +
                "?latitude=$lat&longitude=$lon" +
                "&current=temperature_2m,relative_humidity_2m,apparent_temperature,is_day,weather_code,wind_speed_10m" +
                "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max" +
                "&forecast_days=5&timezone=auto"
            val request = Request.Builder().url(url).get().build()
            client.newCall(request).execute().use { response ->
                if (!response.isSuccessful) {
                    return@withContext Result.failure(
                        IllegalStateException("Weather service returned HTTP ${response.code}.")
                    )
                }
                val body = response.body?.string().orEmpty()
                val root = JSONObject(body)
                val current = root.getJSONObject("current")
                val daily = root.getJSONObject("daily")
                val dates = daily.getJSONArray("time")
                val codes = daily.getJSONArray("weather_code")
                val maxTemps = daily.getJSONArray("temperature_2m_max")
                val minTemps = daily.getJSONArray("temperature_2m_min")
                val rainProbs = daily.optJSONArray("precipitation_probability_max")

                val dayList = buildList {
                    val count = dates.length().coerceAtMost(5)
                    for (i in 0 until count) {
                        val code = codes.optInt(i, 0)
                        val rawDate = dates.optString(i, "")
                        add(
                            WeatherDay(
                                dateLabel = formatDayLabel(i, rawDate),
                                condition = wmoLabel(code),
                                code = code,
                                tempMaxC = maxTemps.optDouble(i, 0.0),
                                tempMinC = minTemps.optDouble(i, 0.0),
                                rainProbPercent = rainProbs?.optInt(i, 0) ?: 0
                            )
                        )
                    }
                }

                val nowCode = current.optInt("weather_code", 0)
                val updatedAt = SimpleDateFormat("hh:mm a", Locale.getDefault()).format(Date())
                Result.success(
                    WeatherData(
                        locationName = locationName,
                        temperatureC = current.optDouble("temperature_2m", 0.0),
                        feelsLikeC = current.optDouble("apparent_temperature", 0.0),
                        condition = wmoLabel(nowCode),
                        weatherCode = nowCode,
                        humidityPercent = current.optInt("relative_humidity_2m", 0),
                        windKmh = current.optDouble("wind_speed_10m", 0.0),
                        rainProbPercent = dayList.firstOrNull()?.rainProbPercent ?: 0,
                        isDay = current.optInt("is_day", 1) == 1,
                        daily = dayList,
                        source = "Open-Meteo (Live)",
                        updatedAt = updatedAt
                    )
                )
            }
        } catch (e: Exception) {
            Result.failure(e)
        }
    }

    private fun formatDayLabel(index: Int, isoDate: String): String {
        if (index == 0) return "Today"
        if (index == 1) return "Tomorrow"
        return runCatching {
            val parser = SimpleDateFormat("yyyy-MM-dd", Locale.US)
            val date = parser.parse(isoDate)
            if (date != null) SimpleDateFormat("EEE, d MMM", Locale.getDefault()).format(date) else isoDate
        }.getOrDefault(isoDate)
    }

    private fun wmoLabel(code: Int): String = when (code) {
        0 -> "Clear Sky"
        1 -> "Mainly Clear"
        2 -> "Partly Cloudy"
        3 -> "Overcast"
        45, 48 -> "Foggy"
        51, 53, 55 -> "Drizzle"
        61, 63, 65 -> "Rain"
        66, 67 -> "Freezing Rain"
        71, 73, 75 -> "Snowfall"
        80, 81, 82 -> "Rain Showers"
        95 -> "Thunderstorm"
        96, 99 -> "Storm with Hail"
        else -> "Variable Conditions"
    }
}
