package com.example.core

import com.example.data.MarketQuote
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import org.json.JSONObject
import java.net.URLEncoder
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.TimeUnit

class MarketRepository {

    private val client = OkHttpClient.Builder()
        .connectTimeout(10, TimeUnit.SECONDS)
        .readTimeout(12, TimeUnit.SECONDS)
        .build()

    private data class SymbolSpec(
        val symbol: String,
        val name: String,
        val category: String,
        val currency: String
    )

    private val yahooSpecs = listOf(
        SymbolSpec("^NSEI", "NIFTY 50", "Indian Indices", "INR"),
        SymbolSpec("^BSESN", "SENSEX", "Indian Indices", "INR"),
        SymbolSpec("^NSEBANK", "BANK NIFTY", "Indian Indices", "INR"),
        SymbolSpec("^GSPC", "S&P 500", "Global Indices", "USD"),
        SymbolSpec("^IXIC", "NASDAQ", "Global Indices", "USD"),
        SymbolSpec("^DJI", "Dow Jones", "Global Indices", "USD"),
        SymbolSpec("GC=F", "Gold", "Commodities", "USD"),
        SymbolSpec("SI=F", "Silver", "Commodities", "USD")
    )

    suspend fun fetchMarkets(): Pair<List<MarketQuote>, String> = withContext(Dispatchers.IO) {
        val stamp = SimpleDateFormat("hh:mm a", Locale.getDefault()).format(Date())
        val quotes = coroutineScope {
            val cryptoDeferred = async { fetchCrypto(stamp) }
            val yahooDeferred = yahooSpecs.map { spec ->
                async { fetchYahooChart(spec, stamp) }
            }
            val crypto = cryptoDeferred.await()
            val indices = yahooDeferred.awaitAll()
            indices + crypto
        }
        quotes to stamp
    }

    private fun fetchCrypto(stamp: String): List<MarketQuote> {
        return try {
            val url = "https://api.coingecko.com/api/v3/simple/price?ids=bitcoin,ethereum&vs_currencies=usd&include_24hr_change=true"
            val req = Request.Builder()
                .url(url)
                .header("Accept", "application/json")
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    return listOf(unavailableCrypto("BTC", "Bitcoin", stamp), unavailableCrypto("ETH", "Ethereum", stamp))
                }
                val root = JSONObject(resp.body?.string().orEmpty())
                listOf(
                    parseCoin(root, "bitcoin", "BTC", "Bitcoin", stamp),
                    parseCoin(root, "ethereum", "ETH", "Ethereum", stamp)
                )
            }
        } catch (_: Exception) {
            listOf(unavailableCrypto("BTC", "Bitcoin", stamp), unavailableCrypto("ETH", "Ethereum", stamp))
        }
    }

    private fun parseCoin(root: JSONObject, key: String, sym: String, name: String, stamp: String): MarketQuote {
        val obj = root.optJSONObject(key) ?: return unavailableCrypto(sym, name, stamp)
        val price = obj.optDouble("usd", Double.NaN)
        val pct = obj.optDouble("usd_24h_change", Double.NaN)
        if (price.isNaN()) return unavailableCrypto(sym, name, stamp)
        return MarketQuote(
            symbol = sym,
            name = name,
            category = "Crypto",
            price = price,
            change = null,
            changePercent = if (pct.isNaN()) null else pct,
            currency = "USD",
            delayedLabel = "Live • CoinGecko",
            available = true,
            updatedAt = stamp
        )
    }

    private fun unavailableCrypto(sym: String, name: String, stamp: String) = MarketQuote(
        symbol = sym,
        name = name,
        category = "Crypto",
        price = null,
        change = null,
        changePercent = null,
        currency = "USD",
        delayedLabel = "Unavailable",
        available = false,
        updatedAt = stamp
    )

    private fun fetchYahooChart(spec: SymbolSpec, stamp: String): MarketQuote {
        return try {
            val encoded = URLEncoder.encode(spec.symbol, "UTF-8")
            val url = "https://query1.finance.yahoo.com/v8/finance/chart/$encoded?range=1d&interval=15m"
            val req = Request.Builder()
                .url(url)
                .header("User-Agent", "Mozilla/5.0 (Linux; Android 14)")
                .get()
                .build()
            client.newCall(req).execute().use { resp ->
                if (!resp.isSuccessful) {
                    return unavailableMarket(spec, stamp)
                }
                val root = JSONObject(resp.body?.string().orEmpty())
                val chart = root.optJSONObject("chart") ?: return unavailableMarket(spec, stamp)
                val result = chart.optJSONArray("result")?.optJSONObject(0) ?: return unavailableMarket(spec, stamp)
                val meta = result.optJSONObject("meta") ?: return unavailableMarket(spec, stamp)
                val price = meta.optDouble("regularMarketPrice", Double.NaN)
                val prevClose = meta.optDouble("chartPreviousClose", meta.optDouble("previousClose", Double.NaN))
                if (price.isNaN()) return unavailableMarket(spec, stamp)
                val change = if (!prevClose.isNaN()) price - prevClose else null
                val pct = if (change != null && prevClose != 0.0) (change / prevClose) * 100.0 else null
                MarketQuote(
                    symbol = spec.symbol,
                    name = spec.name,
                    category = spec.category,
                    price = price,
                    change = change,
                    changePercent = pct,
                    currency = spec.currency,
                    delayedLabel = "Delayed • Yahoo",
                    available = true,
                    updatedAt = stamp
                )
            }
        } catch (_: Exception) {
            unavailableMarket(spec, stamp)
        }
    }

    private fun unavailableMarket(spec: SymbolSpec, stamp: String) = MarketQuote(
        symbol = spec.symbol,
        name = spec.name,
        category = spec.category,
        price = null,
        change = null,
        changePercent = null,
        currency = spec.currency,
        delayedLabel = "Unavailable",
        available = false,
        updatedAt = stamp
    )
}
