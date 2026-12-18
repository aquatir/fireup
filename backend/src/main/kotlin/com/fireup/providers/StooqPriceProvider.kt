package com.fireup.providers

import com.fireup.domain.Currency
import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.PriceProvider
import java.math.BigDecimal
import java.math.RoundingMode
import java.net.URI
import java.net.URLEncoder
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.nio.charset.StandardCharsets
import java.time.Duration
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.TreeMap

class StooqPriceProvider(
    private val baseUrl: String,
    private val httpClient: HttpClient,
) : StockPriceProvider {
    override val name: String = PriceProvider.STOOQ.value

    override fun fetchDailyPrices(ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> {
        val stooqSymbol = if (ticker.contains('.')) ticker.lowercase() else "${ticker.lowercase()}.us"
        val encodedSymbol = URLEncoder.encode(stooqSymbol, StandardCharsets.UTF_8)
        val formatter = DateTimeFormatter.BASIC_ISO_DATE
        val url = "$baseUrl/q/d/l/?s=$encodedSymbol&d1=${from.format(formatter)}&d2=${to.format(formatter)}&i=d"
        val request = HttpRequest.newBuilder(URI.create(url))
            .header("User-Agent", "Mozilla/5.0 (compatible; Fireup/1.0)")
            .timeout(Duration.ofSeconds(15))
            .GET()
            .build()
        val response = httpClient.send(request, HttpResponse.BodyHandlers.ofString())
        if (response.statusCode() != 200) {
            throw IllegalStateException("Stooq returned HTTP ${response.statusCode()} for $ticker")
        }
        return parseResponse(response.body(), ticker, from, to)
    }

    internal fun parseResponse(body: String, ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> {
        val lines = body.lineSequence()
            .map { it.trim() }
            .filter { it.isNotEmpty() }
            .toList()
        if (lines.isEmpty() || lines.first().startsWith("No data", ignoreCase = true) || lines.size <= 1) {
            return emptyList()
        }

        val pricesByDate = TreeMap<LocalDate, DailyPricePoint>()
        for (line in lines.drop(1)) {
            val columns = line.split(',')
            if (columns.size < 5) {
                continue
            }
            val date = runCatching { LocalDate.parse(columns[0]) }.getOrNull() ?: continue
            if (date !in from..to) {
                continue
            }
            val close = runCatching { BigDecimal(columns[4].trim()) }.getOrNull() ?: continue
            if (close < BigDecimal.ZERO) {
                continue
            }
            pricesByDate[date] = DailyPricePoint(
                ticker = ticker,
                priceDate = date,
                closePrice = close.setScale(6, RoundingMode.HALF_UP),
                currency = Currency.USD,
                provider = PriceProvider.STOOQ,
            )
        }
        return pricesByDate.values.toList()
    }
}
