package com.fireup.providers

import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.fireup.App
import com.fireup.TestPostgres
import com.fireup.config.AppConfig
import com.fireup.config.AppEnv
import com.fireup.config.PriceSyncConfig
import com.fireup.persistence.Database
import com.github.tomakehurst.wiremock.WireMockServer
import com.github.tomakehurst.wiremock.client.WireMock
import com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse
import java.sql.DriverManager
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

@Tag("integration")
class StockPriceSyncIntegrationTest {
    private val clock = Clock.fixed(Instant.parse("2026-12-17T12:00:00Z"), ZoneOffset.UTC)
    private val http = HttpClient.newHttpClient()
    private val mapper = jacksonObjectMapper()

    @BeforeEach
    fun resetState() {
        wireMock.resetAll()
        DriverManager.getConnection(
            TestPostgres.container.jdbcUrl,
            TestPostgres.container.username,
            TestPostgres.container.password,
        ).use { connection ->
            connection.createStatement().use { statement ->
                statement.execute("TRUNCATE TABLE user_documents, daily_stock_prices, tracked_tickers CASCADE")
            }
        }
    }

    @Test
    fun `sync saves Yahoo prices, falls back to Stooq, serves DEV read API, and skips on second run`() {
        val day1 = LocalDate.parse("2026-12-16")
        val day2 = LocalDate.parse("2026-12-17")
        val timestamp1 = day1.atStartOfDay(ZoneOffset.UTC).toEpochSecond()
        val timestamp2 = day2.atStartOfDay(ZoneOffset.UTC).toEpochSecond()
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
            2026-12-16,590.00,592.00,589.00,591.25,1000000
            2026-12-17,591.50,595.00,591.00,594.80,1200000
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

        val app = App.start(configFor(listOf("VOO", "SPY")), clock)
        try {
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

            val seriesResponse = sendGet(app, "/api/prices/VOO?from=2026-12-16&to=2026-12-17")
            assertThat(seriesResponse.statusCode()).isEqualTo(200)
            val seriesJson = mapper.readTree(seriesResponse.body())
            assertThat(seriesJson.get("ticker").asText()).isEqualTo("VOO")
            val prices = seriesJson.get("prices")
            assertThat(prices).hasSize(2)
            assertThat(prices.get(0).get("priceDate").asText()).isEqualTo("2026-12-16")
            assertThat(BigDecimal(prices.get(0).get("closePrice").asText()))
                .isEqualByComparingTo(BigDecimal("540.120000"))
            assertThat(prices.get(1).get("provider").asText()).isEqualTo("yahoo")

            val latestResponse = sendGet(app, "/api/prices/SPY/latest")
            assertThat(latestResponse.statusCode()).isEqualTo(200)
            val latestJson = mapper.readTree(latestResponse.body())
            assertThat(latestJson.get("ticker").asText()).isEqualTo("SPY")
            assertThat(latestJson.get("priceDate").asText()).isEqualTo("2026-12-17")
            assertThat(latestJson.get("provider").asText()).isEqualTo("stooq")
            assertThat(BigDecimal(latestJson.get("closePrice").asText()))
                .isEqualByComparingTo(BigDecimal("594.800000"))

            wireMock.resetRequests()
            app.stockPriceSyncService.syncAll(listOf("VOO", "SPY"))

            wireMock.verify(0, WireMock.getRequestedFor(WireMock.urlPathEqualTo("/v8/finance/chart/VOO")))
            wireMock.verify(0, WireMock.getRequestedFor(WireMock.urlPathEqualTo("/v8/finance/chart/SPY")))
            wireMock.verify(0, WireMock.getRequestedFor(WireMock.urlPathEqualTo("/q/d/l/")))
        } finally {
            app.close()
        }
    }

    @Test
    fun `price read API is not registered in PROD mode`() {
        val app = App.start(
            TestPostgres.appConfig(
                env = AppEnv.PROD,
                priceSync = PriceSyncConfig(enabled = false),
            ),
            clock,
        )
        try {
            assertThat(sendGet(app, "/api/prices/VOO").statusCode()).isEqualTo(404)
            assertThat(sendGet(app, "/api/prices/VOO/latest").statusCode()).isEqualTo(404)
            assertThat(sendGet(app, "/api/user-documents").statusCode()).isEqualTo(200)
        } finally {
            app.close()
        }
    }

    private fun configFor(tickers: List<String>): AppConfig =
        TestPostgres.appConfig(
            env = AppEnv.DEV,
            priceSync = PriceSyncConfig(
                enabled = false,
                trackedTickers = tickers,
                yahooBaseUrl = wireMock.baseUrl(),
                stooqBaseUrl = wireMock.baseUrl(),
            ),
        )

    private fun sendGet(app: App, path: String): HttpResponse<String> {
        val request = HttpRequest.newBuilder(URI.create("http://localhost:${app.port()}$path")).GET().build()
        return http.send(request, HttpResponse.BodyHandlers.ofString())
    }

    companion object {
        private val wireMock = WireMockServer(wireMockConfig().dynamicPort())

        @JvmStatic
        @BeforeAll
        fun migrateDatabase() {
            Database.connectAndMigrate(TestPostgres.appConfig()).use { }
        }

        @JvmStatic
        @BeforeAll
        fun startWireMock() {
            wireMock.start()
        }

        @JvmStatic
        @AfterAll
        fun stopWireMock() {
            wireMock.stop()
        }
    }
}
