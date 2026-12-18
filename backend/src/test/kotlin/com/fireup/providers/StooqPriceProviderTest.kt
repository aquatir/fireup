package com.fireup.providers

import com.fireup.domain.Currency
import com.fireup.domain.market.PriceProvider
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.net.http.HttpClient
import java.time.LocalDate

class StooqPriceProviderTest {
    private val provider = StooqPriceProvider(
        baseUrl = "http://localhost:1",
        httpClient = HttpClient.newHttpClient(),
    )

    @Test
    fun `parseResponse parses CSV rows and filters date range`() {
        val csv = """
            Date,Open,High,Low,Close,Volume
            2023-12-29,99,100,98,99.50,1000
            2024-01-02,100,102,99,101.25,2000
            2024-01-03,101,103,100,102.75,3000
        """.trimIndent()

        val prices = provider.parseResponse(
            body = csv,
            ticker = "SPY",
            from = LocalDate.parse("2024-01-01"),
            to = LocalDate.parse("2024-01-03"),
        )

        assertThat(prices).hasSize(2)
        assertThat(prices[0].priceDate).isEqualTo(LocalDate.parse("2024-01-02"))
        assertThat(prices[0].closePrice).isEqualByComparingTo(BigDecimal("101.250000"))
        assertThat(prices[0].currency).isEqualTo(Currency.USD)
        assertThat(prices[0].provider).isEqualTo(PriceProvider.STOOQ)
        assertThat(prices[1].priceDate).isEqualTo(LocalDate.parse("2024-01-03"))
        assertThat(prices[1].closePrice).isEqualByComparingTo(BigDecimal("102.750000"))
    }

    @Test
    fun `parseResponse deduplicates dates and skips negative closes`() {
        val csv = """
            Date,Open,High,Low,Close,Volume
            2024-01-02,100,102,99,101.25,2000
            2024-01-02,100,102,99,101.50,2000
            2024-01-03,101,103,100,-1.00,3000
            2024-01-04,101,103,100,103.00,3000
        """.trimIndent()

        val prices = provider.parseResponse(
            body = csv,
            ticker = "SPY",
            from = LocalDate.parse("2024-01-01"),
            to = LocalDate.parse("2024-01-05"),
        )

        assertThat(prices).hasSize(2)
        assertThat(prices[0].priceDate).isEqualTo(LocalDate.parse("2024-01-02"))
        assertThat(prices[0].closePrice).isEqualByComparingTo(BigDecimal("101.500000"))
        assertThat(prices[1].priceDate).isEqualTo(LocalDate.parse("2024-01-04"))
        assertThat(prices[1].closePrice).isEqualByComparingTo(BigDecimal("103.000000"))
    }

    @Test
    fun `parseResponse returns empty list for No data response`() {
        val prices = provider.parseResponse(
            body = "No data",
            ticker = "MISSING",
            from = LocalDate.parse("2024-01-01"),
            to = LocalDate.parse("2024-01-03"),
        )

        assertThat(prices).isEmpty()
    }
}
