package com.fireup.providers

import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.fireup.domain.Currency
import com.fireup.domain.market.PriceProvider
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.net.http.HttpClient
import java.time.LocalDate
import java.time.ZoneOffset

class YahooFinancePriceProviderTest {
    private val provider = YahooFinancePriceProvider(
        baseUrl = "http://localhost:1",
        httpClient = HttpClient.newHttpClient(),
        objectMapper = jacksonObjectMapper(),
    )

    @Test
    fun `parseResponse parses close prices, skips nulls, filters range, and scales to 6 decimals`() {
        val json = """
            {
              "chart": {
                "result": [{
                  "meta": { "currency": "USD", "symbol": "VOO" },
                  "timestamp": [1703980800, 1704067200, 1704153600, 1704240000],
                  "indicators": { "quote": [{ "close": [99.0, 100.1234567, null, 102.5] }] }
                }],
                "error": null
              }
            }
        """.trimIndent()

        val prices = provider.parseResponse(
            body = json,
            ticker = "VOO",
            from = LocalDate.parse("2024-01-01"),
            to = LocalDate.parse("2024-01-03"),
        )

        assertThat(prices).hasSize(2)
        assertThat(prices[0].priceDate).isEqualTo(LocalDate.parse("2024-01-01"))
        assertThat(prices[0].closePrice).isEqualByComparingTo(BigDecimal("100.123457"))
        assertThat(prices[0].currency).isEqualTo(Currency.USD)
        assertThat(prices[0].provider).isEqualTo(PriceProvider.YAHOO)
        assertThat(prices[1].priceDate).isEqualTo(LocalDate.parse("2024-01-03"))
        assertThat(prices[1].closePrice).isEqualByComparingTo(BigDecimal("102.500000"))
    }

    @Test
    fun `parseResponse skips non-integral timestamps and negative closes`() {
        val json = """
            {
              "chart": {
                "result": [{
                  "meta": { "currency": "USD", "symbol": "VOO" },
                  "timestamp": [null, 1704067200.5, 1704153600, 1704240000],
                  "indicators": { "quote": [{ "close": [100.0, 101.0, -5.0, 102.0] }] }
                }],
                "error": null
              }
            }
        """.trimIndent()

        val prices = provider.parseResponse(
            body = json,
            ticker = "VOO",
            from = LocalDate.parse("2024-01-01"),
            to = LocalDate.parse("2024-01-03"),
        )

        assertThat(prices).hasSize(1)
        assertThat(prices[0].priceDate).isEqualTo(LocalDate.parse("2024-01-03"))
        assertThat(prices[0].closePrice).isEqualByComparingTo(BigDecimal("102.000000"))
    }

    @Test
    fun `parseResponse returns empty list when result is empty`() {
        val prices = provider.parseResponse(
            body = """{"chart":{"result":null,"error":{"code":"Not Found"}}}""",
            ticker = "MISSING",
            from = LocalDate.parse("2024-01-01"),
            to = LocalDate.parse("2024-01-03"),
        )

        assertThat(prices).isEmpty()
    }

    @Test
    fun `parseResponse defaults blank meta currency to USD`() {
        val json = """
            {
              "chart": {
                "result": [{
                  "meta": { "currency": "", "symbol": "VOO" },
                  "timestamp": [1704067200],
                  "indicators": { "quote": [{ "close": [100.0] }] }
                }],
                "error": null
              }
            }
        """.trimIndent()

        val prices = provider.parseResponse(
            body = json,
            ticker = "VOO",
            from = LocalDate.parse("2024-01-01"),
            to = LocalDate.parse("2024-01-03"),
        )

        assertThat(prices).hasSize(1)
        assertThat(prices[0].currency).isEqualTo(Currency.USD)
    }

    @Test
    fun `parseResponse rejects unsupported meta currency`() {
        val json = """
            {
              "chart": {
                "result": [{
                  "meta": { "currency": "EUR", "symbol": "VOO" },
                  "timestamp": [1704067200],
                  "indicators": { "quote": [{ "close": [100.0] }] }
                }],
                "error": null
              }
            }
        """.trimIndent()

        assertThatThrownBy {
            provider.parseResponse(
                body = json,
                ticker = "VOO",
                from = LocalDate.parse("2024-01-01"),
                to = LocalDate.parse("2024-01-03"),
            )
        }
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("Unsupported currency 'EUR'")
    }

    @Test
    fun `parseResponse retains pre-1970 dates for an unbounded lower range`() {
        val firstDate = LocalDate.parse("1962-01-02")
        val secondDate = firstDate.plusDays(1)
        val firstTimestamp = firstDate.atStartOfDay(ZoneOffset.UTC).toEpochSecond()
        val secondTimestamp = secondDate.atStartOfDay(ZoneOffset.UTC).toEpochSecond()
        val json = """
            {
              "chart": {
                "result": [{
                  "meta": { "currency": "USD", "symbol": "INDEX", "dataGranularity": "1d" },
                  "timestamp": [$firstTimestamp, $secondTimestamp],
                  "indicators": { "quote": [{ "close": [100.0, 101.0] }] }
                }],
                "error": null
              }
            }
        """.trimIndent()

        val prices = provider.parseResponse(
            body = json,
            ticker = "INDEX",
            from = null,
            to = firstDate,
        )

        assertThat(prices).hasSize(1)
        assertThat(prices[0].priceDate).isEqualTo(firstDate)
    }

    @Test
    fun `parseResponse rejects non-daily granularity`() {
        val json = """
            {
              "chart": {
                "result": [{
                  "meta": { "currency": "USD", "symbol": "VOO", "dataGranularity": "3mo" },
                  "timestamp": [1704067200],
                  "indicators": { "quote": [{ "close": [100.0] }] }
                }],
                "error": null
              }
            }
        """.trimIndent()

        assertThatThrownBy {
            provider.parseResponse(
                body = json,
                ticker = "VOO",
                from = null,
                to = LocalDate.parse("2024-01-03"),
            )
        }
            .isInstanceOf(IllegalStateException::class.java)
            .hasMessageContaining("granularity '3mo'")
            .hasMessageContaining("expected 1d")
    }
}
