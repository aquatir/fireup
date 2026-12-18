package com.fireup.providers

import com.fireup.domain.Currency
import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.PriceProvider
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Assertions.assertThrows
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

class FallbackStockPriceProviderTest {
    private val from = LocalDate.parse("2024-01-01")
    private val to = LocalDate.parse("2024-01-03")

    private fun price(provider: PriceProvider) = DailyPricePoint(
        ticker = "VOO",
        priceDate = from,
        closePrice = BigDecimal("100.00"),
        currency = Currency.USD,
        provider = provider,
    )

    @Test
    fun `falls back to second provider when first throws`() {
        val first = object : StockPriceProvider {
            override val name = "first"
            override fun fetchDailyPrices(ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> =
                throw IllegalStateException("boom")
        }
        val second = object : StockPriceProvider {
            override val name = "second"
            override fun fetchDailyPrices(ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> =
                listOf(price(PriceProvider.STOOQ))
        }

        val result = FallbackStockPriceProvider(listOf(first, second)).fetchDailyPrices("VOO", from, to)

        assertThat(result).hasSize(1)
        assertThat(result[0].provider).isEqualTo(PriceProvider.STOOQ)
    }

    @Test
    fun `falls back to second provider when first returns empty`() {
        val first = object : StockPriceProvider {
            override val name = "first"
            override fun fetchDailyPrices(ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> =
                emptyList()
        }
        val second = object : StockPriceProvider {
            override val name = "second"
            override fun fetchDailyPrices(ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> =
                listOf(price(PriceProvider.STOOQ))
        }

        val result = FallbackStockPriceProvider(listOf(first, second)).fetchDailyPrices("VOO", from, to)

        assertThat(result).hasSize(1)
        assertThat(result[0].provider).isEqualTo(PriceProvider.STOOQ)
    }

    @Test
    fun `returns empty list when all providers fail`() {
        val first = object : StockPriceProvider {
            override val name = "first"
            override fun fetchDailyPrices(ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> =
                throw IllegalStateException("boom")
        }
        val second = object : StockPriceProvider {
            override val name = "second"
            override fun fetchDailyPrices(ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> =
                emptyList()
        }

        val result = FallbackStockPriceProvider(listOf(first, second)).fetchDailyPrices("VOO", from, to)

        assertThat(result).isEmpty()
    }

    @Test
    fun `rethrows InterruptedException without trying later providers`() {
        var secondCalled = false
        val first = object : StockPriceProvider {
            override val name = "first"
            override fun fetchDailyPrices(ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> =
                throw InterruptedException("shutdown")
        }
        val second = object : StockPriceProvider {
            override val name = "second"
            override fun fetchDailyPrices(ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> {
                secondCalled = true
                return listOf(price(PriceProvider.STOOQ))
            }
        }

        try {
            assertThrows(InterruptedException::class.java) {
                FallbackStockPriceProvider(listOf(first, second)).fetchDailyPrices("VOO", from, to)
            }
            assertThat(secondCalled).isFalse()
            assertThat(Thread.interrupted()).isTrue()
        } finally {
            Thread.interrupted()
        }
    }
}
