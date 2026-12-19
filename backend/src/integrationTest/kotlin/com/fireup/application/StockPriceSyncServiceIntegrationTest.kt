package com.fireup.application

import com.fireup.IntegrationTestBase
import com.fireup.config.PriceSyncConfig
import com.github.tomakehurst.wiremock.client.WireMock
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate
import java.time.ZoneOffset

class StockPriceSyncServiceIntegrationTest : IntegrationTestBase() {
    override fun priceSyncConfig(): PriceSyncConfig = PriceSyncConfig(
        enabled = false,
        yahooBaseUrl = wireMock.baseUrl(),
    )

    @BeforeEach
    fun stubProviderResponses() {
        val latestAvailableDate = LocalDate.now(ZoneOffset.UTC).minusDays(1)
        val previousDay = latestAvailableDate.minusDays(1)
        val timestamp1 = previousDay.atStartOfDay(ZoneOffset.UTC).toEpochSecond()
        val timestamp2 = latestAvailableDate.atStartOfDay(ZoneOffset.UTC).toEpochSecond()
        for (symbol in listOf("VOO", "SPY")) {
            wireMock.stubFor(
                WireMock.get(WireMock.urlPathEqualTo("/v8/finance/chart/$symbol"))
                    .willReturn(
                        WireMock.aResponse()
                            .withStatus(200)
                            .withHeader("Content-Type", "application/json")
                            .withBody(yahooJson(symbol, timestamp1, timestamp2)),
                    ),
            )
        }
    }

    private fun yahooJson(
        symbol: String,
        timestamp1: Long,
        timestamp2: Long,
        close1: String = "540.12",
        close2: String = "542.50",
    ): String = """
        {
          "chart": {
            "result": [{
              "meta": { "currency": "USD", "symbol": "$symbol", "dataGranularity": "1d" },
              "timestamp": [$timestamp1, $timestamp2],
              "indicators": { "quote": [{ "close": [$close1, $close2] }] }
            }],
            "error": null
          }
        }
    """.trimIndent()

    @Test
    fun `sync saves Yahoo prices for all tickers, serves read API, and skips on second run`() {
        val latestAvailableDate = LocalDate.now(ZoneOffset.UTC).minusDays(1)
        val previousDay = latestAvailableDate.minusDays(1)

        app.stockPriceSyncService.syncAll(listOf("VOO", "SPY"))

        val providerRows = app.database.jdbi.withHandle<List<Pair<String, String>>, Exception> { handle ->
            handle.createQuery(
                "SELECT ticker, provider FROM daily_stock_prices ORDER BY ticker, price_date",
            ).map { rs, _ -> rs.getString("ticker") to rs.getString("provider") }.list()
        }
        val providersByTicker = providerRows.groupBy({ it.first }, { it.second })
        assertThat(providersByTicker["VOO"]).containsExactly("yahoo", "yahoo")
        assertThat(providersByTicker["SPY"]).containsExactly("yahoo", "yahoo")

        val backfilled = app.database.jdbi.withHandle<List<String>, Exception> { handle ->
            handle.createQuery(
                """
                SELECT ticker FROM tracked_tickers
                WHERE history_backfilled_at IS NOT NULL
                ORDER BY ticker
                """.trimIndent(),
            ).map { rs, _ -> rs.getString("ticker") }.list()
        }
        assertThat(backfilled).containsExactly("SPY", "VOO")

        val seriesResponse = get("/api/prices/VOO?from=$previousDay&to=$latestAvailableDate")
        assertThat(seriesResponse.statusCode()).isEqualTo(200)
        val seriesJson = mapper.readTree(seriesResponse.body())
        assertThat(seriesJson.get("ticker").asText()).isEqualTo("VOO")
        val prices = seriesJson.get("prices")
        assertThat(prices).hasSize(2)
        assertThat(prices.get(0).get("priceDate").asText()).isEqualTo(previousDay.toString())
        assertThat(BigDecimal(prices.get(0).get("closePrice").asText()))
            .isEqualByComparingTo(BigDecimal("540.120000"))
        assertThat(prices.get(1).get("provider").asText()).isEqualTo("yahoo")

        val latestResponse = get("/api/prices/SPY/latest")
        assertThat(latestResponse.statusCode()).isEqualTo(200)
        val latestJson = mapper.readTree(latestResponse.body())
        assertThat(latestJson.get("ticker").asText()).isEqualTo("SPY")
        assertThat(latestJson.get("priceDate").asText()).isEqualTo(latestAvailableDate.toString())
        assertThat(latestJson.get("provider").asText()).isEqualTo("yahoo")
        assertThat(BigDecimal(latestJson.get("closePrice").asText()))
            .isEqualByComparingTo(BigDecimal("542.500000"))

        wireMock.resetRequests()
        app.stockPriceSyncService.syncAll(listOf("VOO", "SPY"))

        wireMock.verify(0, WireMock.getRequestedFor(WireMock.urlPathEqualTo("/v8/finance/chart/VOO")))
        wireMock.verify(0, WireMock.getRequestedFor(WireMock.urlPathEqualTo("/v8/finance/chart/SPY")))
    }

    @Test
    fun `all-time Yahoo sync stores pre-1970 prices and uses unbounded period1`() {
        val inception = LocalDate.parse("1962-01-02")
        val latestAvailableDate = LocalDate.now(ZoneOffset.UTC).minusDays(1)
        val timestamp1 = inception.atStartOfDay(ZoneOffset.UTC).toEpochSecond()
        val timestamp2 = latestAvailableDate.atStartOfDay(ZoneOffset.UTC).toEpochSecond()
        wireMock.stubFor(
            WireMock.get(WireMock.urlPathEqualTo("/v8/finance/chart/OLD"))
                .willReturn(
                    WireMock.aResponse()
                        .withStatus(200)
                        .withHeader("Content-Type", "application/json")
                        .withBody(yahooJson("OLD", timestamp1, timestamp2, "100.0", "101.0")),
                ),
        )

        app.stockPriceSyncService.syncAll(listOf("OLD"))

        val storedDates = app.database.jdbi.withHandle<List<LocalDate>, Exception> { handle ->
            handle.createQuery(
                "SELECT price_date FROM daily_stock_prices WHERE ticker = 'OLD' ORDER BY price_date",
            ).map { rs, _ -> rs.getObject("price_date", LocalDate::class.java) }.list()
        }
        assertThat(storedDates).containsExactly(inception, latestAvailableDate)

        val expectedPeriod2 = latestAvailableDate.plusDays(1).atStartOfDay(ZoneOffset.UTC).toEpochSecond().toString()
        wireMock.verify(
            WireMock.getRequestedFor(WireMock.urlPathEqualTo("/v8/finance/chart/OLD"))
                .withQueryParam("period1", WireMock.equalTo("-9999999999"))
                .withQueryParam("period2", WireMock.equalTo(expectedPeriod2))
                .withQueryParam("interval", WireMock.equalTo("1d"))
                .withoutQueryParam("range"),
        )
    }
}
