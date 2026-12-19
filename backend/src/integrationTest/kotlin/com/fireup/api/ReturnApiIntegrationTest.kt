package com.fireup.api

import com.fireup.IntegrationTestBase
import com.fireup.application.StockReturnCalculationService
import com.fireup.config.PriceSyncConfig
import com.fireup.domain.Currency
import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.PriceProvider
import com.fireup.persistence.StockPriceRepository
import com.fireup.persistence.StockReturnRepository
import com.github.tomakehurst.wiremock.client.WireMock
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate
import java.time.ZoneOffset
import java.time.temporal.ChronoUnit

class ReturnApiIntegrationTest : IntegrationTestBase() {
    private val inception = LocalDate.parse("1990-01-10")
    private val tenYearsAgo = LocalDate.parse("2016-01-08")
    private val latestPriceDate = LocalDate.now(ZoneOffset.UTC).minusDays(1)
    private val prices = listOf(
        inception to "100.000000",
        tenYearsAgo to "200.000000",
        latestPriceDate to "400.000000",
    )

    override fun priceSyncConfig(): PriceSyncConfig =
        PriceSyncConfig(
            enabled = false,
            yahooBaseUrl = wireMock.baseUrl(),
        )

    @BeforeEach
    fun stubProviderResponses() {
        val timestamps = prices.joinToString(",") { (date) -> date.atStartOfDay(ZoneOffset.UTC).toEpochSecond().toString() }
        val closes = prices.joinToString(",") { it.second }
        val yahooJson = """
            {
              "chart": {
                "result": [{
                  "meta": { "currency": "USD", "symbol": "SPY" },
                  "timestamp": [$timestamps],
                  "indicators": { "quote": [{ "close": [$closes] }] }
                }],
                "error": null
              }
            }
        """.trimIndent()
        wireMock.stubFor(
            WireMock.get(WireMock.urlPathEqualTo("/v8/finance/chart/SPY"))
                .willReturn(
                    WireMock.aResponse()
                        .withStatus(200)
                        .withHeader("Content-Type", "application/json")
                        .withBody(yahooJson),
                ),
        )
    }

    @Test
    fun `sync stores one return row per price day and serves them over the read APIs`() {
        app.stockPriceSyncService.syncAll(listOf("SPY"))

        val storedRows = app.database.jdbi.withHandle<List<StoredReturnRow>, Exception> { handle ->
            handle.createQuery(
                """
                SELECT price_date, return_full_time, return_30y, return_10y
                FROM daily_stock_returns
                ORDER BY price_date
                """.trimIndent(),
            ).map { rs, _ ->
                StoredReturnRow(
                    priceDate = rs.getObject("price_date", LocalDate::class.java),
                    returnFullTime = rs.getBigDecimal("return_full_time"),
                    return30y = rs.getBigDecimal("return_30y"),
                    return10y = rs.getBigDecimal("return_10y"),
                )
            }.list()
        }
        assertThat(storedRows.map { it.priceDate }).containsExactly(inception, tenYearsAgo, latestPriceDate)
        // First price day: no history yet.
        assertThat(storedRows[0].returnFullTime).isNull()
        assertThat(storedRows[0].return30y).isNull()
        assertThat(storedRows[0].return10y).isNull()
        // 2016-01-08: less than 30 years of history; 10y window starts before inception, so it uses the first price.
        assertThat(storedRows[1].returnFullTime).isEqualByComparingTo(expectedCagr(inception, tenYearsAgo, "100", "200"))
        assertThat(storedRows[1].return30y).isNull()
        assertThat(storedRows[1].return10y).isEqualByComparingTo(expectedCagr(inception, tenYearsAgo, "100", "200"))
        // Latest day: all three windows are available (30y ago is after the 1990 inception).
        assertThat(storedRows[2].returnFullTime).isEqualByComparingTo(expectedCagr(inception, latestPriceDate, "100", "400"))
        assertThat(storedRows[2].return30y).isEqualByComparingTo(expectedCagr(inception, latestPriceDate, "100", "400"))
        assertThat(storedRows[2].return10y).isEqualByComparingTo(expectedCagr(tenYearsAgo, latestPriceDate, "200", "400"))

        val seriesResponse = get("/api/returns/SPY")
        assertThat(seriesResponse.statusCode()).isEqualTo(200)
        val seriesJson = mapper.readTree(seriesResponse.body())
        assertThat(seriesJson.get("ticker").asText()).isEqualTo("SPY")
        val returns = seriesJson.get("returns")
        assertThat(returns).hasSize(3)
        assertThat(returns.get(0).get("priceDate").asText()).isEqualTo(inception.toString())
        assertThat(returns.get(0).has("returnFullTime")).isFalse()
        assertThat(returns.get(2).get("priceDate").asText()).isEqualTo(latestPriceDate.toString())
        assertThat(BigDecimal(returns.get(2).get("return10y").asText()))
            .isEqualByComparingTo(expectedCagr(tenYearsAgo, latestPriceDate, "200", "400"))

        val rangedResponse = get("/api/returns/SPY?from=$tenYearsAgo&to=$tenYearsAgo")
        assertThat(rangedResponse.statusCode()).isEqualTo(200)
        assertThat(mapper.readTree(rangedResponse.body()).get("returns")).hasSize(1)

        val latestResponse = get("/api/returns/SPY/latest")
        assertThat(latestResponse.statusCode()).isEqualTo(200)
        val latestJson = mapper.readTree(latestResponse.body())
        assertThat(latestJson.get("priceDate").asText()).isEqualTo(latestPriceDate.toString())
        assertThat(BigDecimal(latestJson.get("returnFullTime").asText()))
            .isEqualByComparingTo(expectedCagr(inception, latestPriceDate, "100", "400"))
        assertThat(BigDecimal(latestJson.get("return30y").asText()))
            .isEqualByComparingTo(expectedCagr(inception, latestPriceDate, "100", "400"))

        // Asking for a date without a row resolves to the most recent earlier row.
        val onDateResponse = get("/api/returns/SPY/on/${tenYearsAgo.plusDays(1)}")
        assertThat(onDateResponse.statusCode()).isEqualTo(200)
        assertThat(mapper.readTree(onDateResponse.body()).get("priceDate").asText()).isEqualTo(tenYearsAgo.toString())

        assertThat(get("/api/returns/SPY/on/not-a-date").statusCode()).isEqualTo(400)
        assertThat(get("/api/returns/SPY?from=not-a-date").statusCode()).isEqualTo(400)
        assertThat(get("/api/returns/SPY?from=2020-01-01&to=2019-01-01").statusCode()).isEqualTo(400)
        assertThat(get("/api/returns/UNKNOWN/latest").statusCode()).isEqualTo(404)
        assertThat(get("/api/returns/UNKNOWN/on/2026-01-01").statusCode()).isEqualTo(404)
        assertThat(get("/api/returns/SPY/on/${inception.minusDays(1)}").statusCode()).isEqualTo(404)
    }

    @Test
    fun `second sync run does not change stored return rows`() {
        app.stockPriceSyncService.syncAll(listOf("SPY"))
        val before = storedCalculatedAt()

        app.stockPriceSyncService.syncAll(listOf("SPY"))

        assertThat(storedCalculatedAt()).isEqualTo(before)
    }

    @Test
    fun `returns are filled in for prices inserted directly into the database`() {
        val priceRepository = StockPriceRepository(app.database.jdbi)
        priceRepository.seedTickers(listOf("VTI"))
        priceRepository.upsertPrices(
            prices.map { (date, close) ->
                DailyPricePoint("VTI", date, BigDecimal(close), Currency.USD, PriceProvider.YAHOO)
            },
        )

        val written = StockReturnCalculationService(priceRepository, StockReturnRepository(app.database.jdbi)).recalculateTicker("VTI")

        assertThat(written).isEqualTo(3)
        val latestResponse = get("/api/returns/VTI/latest")
        assertThat(latestResponse.statusCode()).isEqualTo(200)
        assertThat(mapper.readTree(latestResponse.body()).get("priceDate").asText()).isEqualTo(latestPriceDate.toString())
    }

    @Test
    fun `large annualized return near inception is stored and served`() {
        val start = LocalDate.parse("2026-01-05")
        val end = start.plusDays(1)
        val priceRepository = StockPriceRepository(app.database.jdbi)
        val returnRepository = StockReturnRepository(app.database.jdbi)
        priceRepository.seedTickers(listOf("FAST"))
        priceRepository.upsertPrices(
            listOf(
                DailyPricePoint("FAST", start, BigDecimal("100.000000"), Currency.USD, PriceProvider.YAHOO),
                DailyPricePoint("FAST", end, BigDecimal("110.000000"), Currency.USD, PriceProvider.YAHOO),
            ),
        )

        val written = StockReturnCalculationService(priceRepository, returnRepository).recalculateTicker("FAST")

        assertThat(written).isEqualTo(2)
        val latest = returnRepository.findLatestReturn("FAST")
        assertThat(latest).isNotNull()
        val latestPoint = latest!!
        assertThat(latestPoint.priceDate).isEqualTo(end)
        assertThat(latestPoint.returnFullTime)
            .isGreaterThan(BigDecimal("999999.999999"))
            .isEqualByComparingTo(expectedCagr(start, end, "100", "110"))

        val response = get("/api/returns/FAST/latest")
        assertThat(response.statusCode()).isEqualTo(200)
        val json = mapper.readTree(response.body())
        assertThat(BigDecimal(json.get("returnFullTime").asText()))
            .isEqualByComparingTo(expectedCagr(start, end, "100", "110"))
    }

    @Test
    fun `cagr above one hundred percent is stored and served`() {
        val start = LocalDate.parse("2025-01-10")
        val end = LocalDate.parse("2026-01-10")
        val priceRepository = StockPriceRepository(app.database.jdbi)
        val returnRepository = StockReturnRepository(app.database.jdbi)
        priceRepository.seedTickers(listOf("HIGH"))
        priceRepository.upsertPrices(
            listOf(
                DailyPricePoint("HIGH", start, BigDecimal("100.000000"), Currency.USD, PriceProvider.YAHOO),
                DailyPricePoint("HIGH", end, BigDecimal("250.000000"), Currency.USD, PriceProvider.YAHOO),
            ),
        )

        val written = StockReturnCalculationService(priceRepository, returnRepository).recalculateTicker("HIGH")

        assertThat(written).isEqualTo(2)
        val latest = returnRepository.findLatestReturn("HIGH")
        assertThat(latest).isNotNull()
        val latestPoint = latest!!
        assertThat(latestPoint.priceDate).isEqualTo(end)
        assertThat(latestPoint.returnFullTime)
            .isGreaterThan(BigDecimal.ONE)
            .isEqualByComparingTo(expectedCagr(start, end, "100", "250"))

        val response = get("/api/returns/HIGH/latest")
        assertThat(response.statusCode()).isEqualTo(200)
        val json = mapper.readTree(response.body())
        assertThat(BigDecimal(json.get("returnFullTime").asText()))
            .isGreaterThan(BigDecimal.ONE)
            .isEqualByComparingTo(expectedCagr(start, end, "100", "250"))
    }

    private data class StoredReturnRow(
        val priceDate: LocalDate,
        val returnFullTime: BigDecimal?,
        val return30y: BigDecimal?,
        val return10y: BigDecimal?,
    )

    private fun storedCalculatedAt(): List<String> =
        app.database.jdbi.withHandle<List<String>, Exception> { handle ->
            handle.createQuery("SELECT calculated_at::text FROM daily_stock_returns ORDER BY price_date")
                .map { rs, _ -> rs.getString(1) }
                .list()
        }

    private fun expectedCagr(start: LocalDate, end: LocalDate, startPrice: String, endPrice: String): BigDecimal {
        val years = ChronoUnit.DAYS.between(start, end).toDouble() / 365.25
        val cagr = Math.pow(endPrice.toDouble() / startPrice.toDouble(), 1.0 / years) - 1.0
        return BigDecimal.valueOf(cagr).setScale(6, java.math.RoundingMode.HALF_UP)
    }
}
