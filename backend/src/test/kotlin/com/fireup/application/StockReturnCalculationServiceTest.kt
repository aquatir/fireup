package com.fireup.application

import com.fireup.domain.Currency
import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.DailyReturnPoint
import com.fireup.domain.market.PriceProvider
import com.fireup.persistence.StockPriceRepository
import com.fireup.persistence.StockReturnRepository
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import org.mockito.kotlin.any
import org.mockito.kotlin.argumentCaptor
import org.mockito.kotlin.mock
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
import org.mockito.kotlin.whenever
import java.math.BigDecimal
import java.time.LocalDate

class StockReturnCalculationServiceTest {
    private val priceRepository: StockPriceRepository = mock()
    private val returnRepository: StockReturnRepository = mock()
    private val service = StockReturnCalculationService(priceRepository, returnRepository)

    private val firstDate = LocalDate.parse("1990-01-10")

    private fun price(date: LocalDate, close: String) = DailyPricePoint(
        ticker = "SPY",
        priceDate = date,
        closePrice = BigDecimal(close),
        currency = Currency.USD,
        provider = PriceProvider.YAHOO,
    )

    @Test
    fun `doubling over ten years gives an annualized return of about 7 percent`() {
        val cagr = service.calculateCagr(
            startDate = LocalDate.parse("2016-01-10"),
            startPrice = BigDecimal("100"),
            endDate = LocalDate.parse("2026-01-10"),
            endPrice = BigDecimal("200"),
        )

        assertThat(cagr).isEqualByComparingTo("0.071763")
    }

    @Test
    fun `calculates cagr above one hundred percent`() {
        val cagr = service.calculateCagr(
            startDate = LocalDate.parse("2025-01-10"),
            startPrice = BigDecimal("100"),
            endDate = LocalDate.parse("2026-01-10"),
            endPrice = BigDecimal("250"),
        )

        assertThat(cagr).isNotNull()
        assertThat(cagr!!).isGreaterThan(BigDecimal.ONE)
        assertThat(cagr).isEqualByComparingTo("1.501569")
    }

    @Test
    fun `cagr is null for empty period or non-positive prices`() {
        assertThat(service.calculateCagr(firstDate, BigDecimal("100"), firstDate, BigDecimal("110"))).isNull()
        assertThat(service.calculateCagr(firstDate, BigDecimal("0"), firstDate.plusDays(10), BigDecimal("110"))).isNull()
        assertThat(service.calculateCagr(firstDate, BigDecimal("-1"), firstDate.plusDays(10), BigDecimal("110"))).isNull()
        assertThat(service.calculateCagr(firstDate, BigDecimal("100"), firstDate.plusDays(10), BigDecimal("0"))).isNull()
    }

    @Test
    fun `computes full time, 30y and 10y returns over their own windows and null when history is too short`() {
        val date1990 = firstDate
        val date1995 = LocalDate.parse("1995-01-10")
        val date2015 = LocalDate.parse("2015-01-10")
        val date2026 = LocalDate.parse("2026-01-10")
        val prices = listOf(
            price(date1990, "100"),
            price(date1995, "160"),
            price(date2015, "400"),
            price(date2026, "800"),
        )
        whenever(priceRepository.findLatestPriceDate("SPY")).thenReturn(date2026)
        whenever(returnRepository.findLatestReturnDate("SPY")).thenReturn(null)
        whenever(priceRepository.findPrices("SPY", null, null)).thenReturn(prices)

        val written = service.recalculateTicker("SPY")

        assertThat(written).isEqualTo(4)
        assertThat(capturedReturns()).containsExactly(
            DailyReturnPoint("SPY", date1990, null, null, null),
            DailyReturnPoint("SPY", date1995, cagr(date1990, date1995, "100", "160"), null, null),
            DailyReturnPoint("SPY", date2015, cagr(date1990, date2015, "100", "400"), null, cagr(date1995, date2015, "160", "400")),
            DailyReturnPoint(
                "SPY",
                date2026,
                cagr(date1990, date2026, "100", "800"),
                cagr(date1995, date2026, "160", "800"),
                cagr(date2015, date2026, "400", "800"),
            ),
        )
    }

    @Test
    fun `window baseline uses the last price on or before the window start`() {
        // 10 years before 2026-01-10 is 2016-01-10 (a Sunday); the baseline is Friday 2016-01-08.
        val date1990 = firstDate
        val date2016 = LocalDate.parse("2016-01-08")
        val date2026 = LocalDate.parse("2026-01-10")
        val prices = listOf(
            price(date1990, "100"),
            price(date2016, "200"),
            price(date2026, "400"),
        )
        whenever(priceRepository.findLatestPriceDate("SPY")).thenReturn(date2026)
        whenever(returnRepository.findLatestReturnDate("SPY")).thenReturn(null)
        whenever(priceRepository.findPrices("SPY", null, null)).thenReturn(prices)

        service.recalculateTicker("SPY")

        assertThat(capturedReturns()).containsExactly(
            DailyReturnPoint("SPY", date1990, null, null, null),
            // 10 years before 2016-01-08 is 2006-01-08; the only earlier price is the first one.
            DailyReturnPoint("SPY", date2016, cagr(date1990, date2016, "100", "200"), null, cagr(date1990, date2016, "100", "200")),
            DailyReturnPoint(
                "SPY",
                date2026,
                cagr(date1990, date2026, "100", "400"),
                // 30 years before 2026-01-10 is 1996-01-10; the baseline is the first price.
                cagr(date1990, date2026, "100", "400"),
                cagr(date2016, date2026, "200", "400"),
            ),
        )
    }

    @Test
    fun `incremental run only computes dates after the latest stored return`() {
        val date1990 = firstDate
        val date2020 = LocalDate.parse("2020-01-10")
        val date2026 = LocalDate.parse("2026-01-10")
        whenever(priceRepository.findLatestPriceDate("SPY")).thenReturn(date2026)
        whenever(returnRepository.findLatestReturnDate("SPY")).thenReturn(date2020)
        whenever(priceRepository.findPrices("SPY", null, null)).thenReturn(
            listOf(price(date1990, "100"), price(date2020, "800"), price(date2026, "1600")),
        )

        val written = service.recalculateTicker("SPY")

        assertThat(written).isEqualTo(1)
        assertThat(capturedReturns()).containsExactly(
            // 30 years before 2026-01-10 is 1996-01-10; the baseline is the first price.
            DailyReturnPoint(
                "SPY",
                date2026,
                cagr(date1990, date2026, "100", "1600"),
                cagr(date1990, date2026, "100", "1600"),
                cagr(date1990, date2026, "100", "1600"),
            ),
        )
    }

    @Test
    fun `forced run recomputes every date`() {
        val date1990 = firstDate
        val date2026 = LocalDate.parse("2026-01-10")
        whenever(priceRepository.findLatestPriceDate("SPY")).thenReturn(date2026)
        whenever(priceRepository.findPrices("SPY", null, null)).thenReturn(
            listOf(price(date1990, "100"), price(date2026, "1600")),
        )

        val written = service.recalculateTicker("SPY", forceFullRecalculation = true)

        assertThat(written).isEqualTo(2)
        verify(returnRepository, never()).findLatestReturnDate("SPY")
        verify(returnRepository).upsertReturns(any())
    }

    @Test
    fun `skips when returns are already up to date`() {
        val date2026 = LocalDate.parse("2026-01-10")
        whenever(priceRepository.findLatestPriceDate("SPY")).thenReturn(date2026)
        whenever(returnRepository.findLatestReturnDate("SPY")).thenReturn(date2026)

        val written = service.recalculateTicker("SPY")

        assertThat(written).isEqualTo(0)
        verify(returnRepository, never()).upsertReturns(any())
        verify(priceRepository, never()).findPrices("SPY", null, null)
    }

    @Test
    fun `skips when the ticker has no prices`() {
        whenever(priceRepository.findLatestPriceDate("SPY")).thenReturn(null)

        val written = service.recalculateTicker("SPY")

        assertThat(written).isEqualTo(0)
        verify(returnRepository, never()).upsertReturns(any())
        verify(returnRepository, never()).findLatestReturnDate("SPY")
        verify(priceRepository, never()).findPrices("SPY", null, null)
    }

    private fun capturedReturns(): List<DailyReturnPoint> {
        val captor = argumentCaptor<List<DailyReturnPoint>>()
        verify(returnRepository).upsertReturns(captor.capture())
        return captor.firstValue
    }

    private fun cagr(start: LocalDate, end: LocalDate, startPrice: String, endPrice: String): BigDecimal =
        service.calculateCagr(start, BigDecimal(startPrice), end, BigDecimal(endPrice))!!
}
