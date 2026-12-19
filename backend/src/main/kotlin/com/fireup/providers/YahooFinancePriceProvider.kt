package com.fireup.providers

import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.ObjectMapper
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
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset
import java.util.TreeMap

class YahooFinancePriceProvider(
    private val baseUrl: String,
    private val httpClient: HttpClient,
    private val objectMapper: ObjectMapper,
) : StockPriceProvider {
    override val name: String = PriceProvider.YAHOO.value

    override fun fetchDailyPrices(ticker: String, from: LocalDate?, to: LocalDate): List<DailyPricePoint> {
        val period1 = from?.atStartOfDay(ZoneOffset.UTC)?.toEpochSecond() ?: ALL_TIME_PERIOD1
        val period2 = to.plusDays(1).atStartOfDay(ZoneOffset.UTC).toEpochSecond()
        val encodedTicker = URLEncoder.encode(ticker, StandardCharsets.UTF_8)
        val url = "$baseUrl/v8/finance/chart/$encodedTicker?period1=$period1&period2=$period2&interval=1d"
        val request = HttpRequest.newBuilder(URI.create(url))
            .header("User-Agent", "Mozilla/5.0 (compatible; Fireup/1.0)")
            .timeout(Duration.ofSeconds(15))
            .GET()
            .build()
        val response = httpClient.send(request, HttpResponse.BodyHandlers.ofString())
        if (response.statusCode() != 200) {
            throw IllegalStateException("Yahoo Finance returned HTTP ${response.statusCode()} for $ticker")
        }
        return parseResponse(response.body(), ticker, from, to)
    }

    internal fun parseResponse(body: String, ticker: String, from: LocalDate?, to: LocalDate): List<DailyPricePoint> {
        val root = objectMapper.readTree(body)
        val results = root.path("chart").path("result")
        if (!results.isArray || results.isEmpty) {
            return emptyList()
        }
        val result = results.get(0)
        val granularity = result.path("meta").path("dataGranularity").asText("")
        if (granularity.isNotEmpty() && granularity != "1d") {
            throw IllegalStateException("Yahoo Finance returned granularity '$granularity' for $ticker, expected 1d")
        }
        val rawCurrency = result.path("meta").path("currency").asText("").trim().uppercase().ifEmpty { "USD" }
        val currency = Currency.entries.firstOrNull { it.name == rawCurrency }
            ?: throw IllegalArgumentException("Unsupported currency '$rawCurrency' for ticker $ticker")
        val timestamps = result.path("timestamp")
        val closes: JsonNode? = result.path("indicators").path("quote").get(0)?.path("close")
        if (!timestamps.isArray || closes == null || !closes.isArray) {
            return emptyList()
        }

        val pricesByDate = TreeMap<LocalDate, DailyPricePoint>()
        val count = minOf(timestamps.size(), closes.size())
        for (i in 0 until count) {
            val timestampNode = timestamps.get(i)
            val closeNode = closes.get(i)
            if (
                timestampNode == null ||
                !timestampNode.isIntegralNumber ||
                closeNode == null ||
                closeNode.isNull ||
                !closeNode.isNumber
            ) {
                continue
            }
            val close = closeNode.decimalValue()
            if (close < BigDecimal.ZERO) {
                continue
            }
            val date = Instant.ofEpochSecond(timestampNode.asLong())
                .atZone(ZoneOffset.UTC)
                .toLocalDate()
            if ((from != null && date.isBefore(from)) || date.isAfter(to)) {
                continue
            }
            pricesByDate[date] = DailyPricePoint(
                ticker = ticker,
                priceDate = date,
                closePrice = close.setScale(6, RoundingMode.HALF_UP),
                currency = currency,
                provider = PriceProvider.YAHOO,
            )
        }
        return pricesByDate.values.toList()
    }

    companion object {
        /** Yahoo sentinel verified to return full daily history rather than range=max's coerced 3mo bars. */
        private const val ALL_TIME_PERIOD1 = -9_999_999_999L
    }
}
