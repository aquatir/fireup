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
        stooqBaseUrl = wireMock.baseUrl(),
    )

    @BeforeEach
    fun stubProviderResponses() {
        val latestAvailableDate = LocalDate.now(ZoneOffset.UTC).minusDays(1)
        val previousDay = latestAvailableDate.minusDays(1)
        val timestamp1 = previousDay.atStartOfDay(ZoneOffset.UTC).toEpochSecond()
        val timestamp2 = latestAvailableDate.atStartOfDay(ZoneOffset.UTC).toEpochSecond()
        val yahooJson = """
            {
              "chart": {
                "result": [{
                  "meta": { "currency": "USD", "symbol": "VOO" },
                  "timestamp": [$timestamp1, $timestamp2],
                  "indicators": { "quote": [{ "close": [540.12, 542.50] }] }
                }],
                "error": null
              }
            }
        """.trimIndent()
        val stooqCsv = """
            Date,Open,High,Low,Close,Volume
            $previousDay,590.00,592.00,589.00,591.25,1000000
            $latestAvailableDate,591.50,595.00,591.00,594.80,1200000
        """.trimIndent()

        wireMock.stubFor(
            WireMock.get(WireMock.urlPathEqualTo("/v8/finance/chart/VOO"))
                .willReturn(
                    WireMock.aResponse()
                        .withStatus(200)
                        .withHeader("Content-Type", "application/json")
                        .withBody(yahooJson),
                ),
        )
        wireMock.stubFor(
            WireMock.get(WireMock.urlPathEqualTo("/v8/finance/chart/SPY"))
                .willReturn(WireMock.aResponse().withStatus(500)),
        )
        wireMock.stubFor(
            WireMock.get(WireMock.urlPathEqualTo("/q/d/l/"))
                .willReturn(
                    WireMock.aResponse()
                        .withStatus(200)
                        .withHeader("Content-Type", "text/csv")
                        .withBody(stooqCsv),
                ),
        )
    }

    @Test
    fun `sync saves Yahoo prices, falls back to Stooq, serves DEV read API, and skips on second run`() {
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
        assertThat(providersByTicker["SPY"]).containsExactly("stooq", "stooq")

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
        assertThat(latestJson.get("provider").asText()).isEqualTo("stooq")
        assertThat(BigDecimal(latestJson.get("closePrice").asText()))
            .isEqualByComparingTo(BigDecimal("594.800000"))

        wireMock.resetRequests()
        app.stockPriceSyncService.syncAll(listOf("VOO", "SPY"))

        wireMock.verify(0, WireMock.getRequestedFor(WireMock.urlPathEqualTo("/v8/finance/chart/VOO")))
        wireMock.verify(0, WireMock.getRequestedFor(WireMock.urlPathEqualTo("/v8/finance/chart/SPY")))
        wireMock.verify(0, WireMock.getRequestedFor(WireMock.urlPathEqualTo("/q/d/l/")))
    }
}
