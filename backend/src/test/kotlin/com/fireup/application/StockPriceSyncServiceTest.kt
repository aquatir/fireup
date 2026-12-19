package com.fireup.application

import com.fireup.domain.Currency
import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.PriceProvider
import com.fireup.domain.market.TrackedTicker
import com.fireup.persistence.StockPriceRepository
import com.fireup.providers.StockPriceProvider
import org.junit.jupiter.api.Test
import org.mockito.kotlin.any
import org.mockito.kotlin.mock
import org.mockito.kotlin.never
import org.mockito.kotlin.verify
import org.mockito.kotlin.verifyNoInteractions
import org.mockito.kotlin.whenever
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

class StockPriceSyncServiceTest {
    private val repository: StockPriceRepository = mock()
    private val provider: StockPriceProvider = mock()
    private val returnCalculationService: StockReturnCalculationService = mock()

    private fun service(clock: Clock) = StockPriceSyncService(
        stockPriceRepository = repository,
        stockPriceProvider = provider,
        clock = clock,
        delayBetweenTickersMs = 0,
        stockReturnCalculationService = returnCalculationService,
    )

    private fun price(ticker: String, date: LocalDate, close: String = "100.00") = DailyPricePoint(
        ticker = ticker,
        priceDate = date,
        closePrice = BigDecimal(close),
        currency = Currency.USD,
        provider = PriceProvider.YAHOO,
    )

    private fun tracked(ticker: String, historyBackfilledAt: Instant? = null) = TrackedTicker(
        ticker = ticker,
        currency = Currency.USD,
        active = true,
        historyBackfilledAt = historyBackfilledAt,
        createdAt = Instant.EPOCH,
    )

    private fun clock(date: String): Clock =
        Clock.fixed(Instant.parse("${date}T12:00:00Z"), ZoneOffset.UTC)

    @Test
    fun `first sync backfills all-time history up to yesterday and marks ticker as backfilled`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        val from: LocalDate? = null
        val price = price("VOO", latestAvailableDate)
        val clock = clock("2026-12-17")
        whenever(repository.findActiveTickers()).thenReturn(listOf(tracked("VOO")))
        whenever(provider.fetchDailyPrices("VOO", from, latestAvailableDate)).thenReturn(listOf(price))
        whenever(returnCalculationService.recalculateTicker("VOO", true)).thenReturn(1)

        service(clock).syncAll(listOf("VOO"))

        verify(repository).seedTickers(listOf("VOO"))
        verify(repository).findActiveTickers()
        verify(provider).fetchDailyPrices("VOO", from, latestAvailableDate)
        verify(repository).upsertPrices(listOf(price))
        verify(repository).markHistoryBackfilled("VOO", clock.instant())
        verify(repository, never()).findLatestPriceDate("VOO")
        verify(returnCalculationService).recalculateTicker("VOO", true)
    }

    @Test
    fun `young ticker saves available history and marks backfilled`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        val youngDate = LocalDate.parse("2024-06-03")
        val price = price("QQQM", youngDate)
        val clock = clock("2026-12-17")
        whenever(repository.findActiveTickers()).thenReturn(listOf(tracked("QQQM")))
        whenever(provider.fetchDailyPrices("QQQM", null, latestAvailableDate)).thenReturn(listOf(price))

        service(clock).syncAll(listOf("QQQM"))

        verify(repository).upsertPrices(listOf(price))
        verify(repository).markHistoryBackfilled("QQQM", clock.instant())
    }

    @Test
    fun `second sync on same day skips ticker without calling provider but refreshes returns`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        whenever(repository.findActiveTickers()).thenReturn(listOf(tracked("VOO", Instant.parse("2026-12-16T12:00:00Z"))))
        whenever(repository.findLatestPriceDate("VOO")).thenReturn(latestAvailableDate)
        whenever(returnCalculationService.recalculateTicker("VOO", false)).thenReturn(0)

        service(clock("2026-12-17")).syncAll(listOf("VOO"))

        verify(repository).findLatestPriceDate("VOO")
        verifyNoInteractions(provider)
        verify(repository, never()).upsertPrices(any())
        verify(repository, never()).markHistoryBackfilled("VOO", Instant.parse("2026-12-17T12:00:00Z"))
        verify(returnCalculationService).recalculateTicker("VOO", false)
    }

    @Test
    fun `next day sync fetches only from day after latest stored price up to yesterday`() {
        val latestAvailableDate = LocalDate.parse("2026-12-17")
        val latestStoredDate = LocalDate.parse("2026-12-16")
        val price = price("VOO", latestAvailableDate)
        whenever(repository.findActiveTickers()).thenReturn(listOf(tracked("VOO", Instant.parse("2026-12-16T12:00:00Z"))))
        whenever(repository.findLatestPriceDate("VOO")).thenReturn(latestStoredDate)
        whenever(provider.fetchDailyPrices("VOO", latestAvailableDate, latestAvailableDate)).thenReturn(listOf(price))
        whenever(returnCalculationService.recalculateTicker("VOO", false)).thenReturn(1)

        service(clock("2026-12-18")).syncAll(listOf("VOO"))

        verify(provider).fetchDailyPrices("VOO", latestAvailableDate, latestAvailableDate)
        verify(repository).upsertPrices(listOf(price))
        verify(repository, never()).markHistoryBackfilled("VOO", Instant.parse("2026-12-18T12:00:00Z"))
        verify(returnCalculationService).recalculateTicker("VOO", false)
    }

    @Test
    fun `backfilled ticker without stored prices reloads all-time history`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        val price = price("VOO", latestAvailableDate)
        whenever(repository.findActiveTickers()).thenReturn(listOf(tracked("VOO", Instant.parse("2026-01-01T12:00:00Z"))))
        whenever(repository.findLatestPriceDate("VOO")).thenReturn(null)
        whenever(provider.fetchDailyPrices("VOO", null, latestAvailableDate)).thenReturn(listOf(price))

        service(clock("2026-12-17")).syncAll(listOf("VOO"))

        verify(repository).upsertPrices(listOf(price))
        verify(repository).markHistoryBackfilled("VOO", Instant.parse("2026-12-17T12:00:00Z"))
    }

    @Test
    fun `skips incremental sync when the window contains only weekend days`() {
        whenever(repository.findActiveTickers()).thenReturn(
            listOf(tracked("VOO", Instant.parse("2026-12-18T12:00:00Z"))),
        )
        whenever(repository.findLatestPriceDate("VOO")).thenReturn(LocalDate.parse("2026-12-18"))

        service(clock("2026-12-21")).syncAll(listOf("VOO"))

        verify(repository).findLatestPriceDate("VOO")
        verifyNoInteractions(provider)
        verify(repository, never()).upsertPrices(any())
        verify(returnCalculationService).recalculateTicker("VOO", false)
    }

    @Test
    fun `empty provider response does not mark ticker as backfilled but still recalculates returns`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        whenever(repository.findActiveTickers()).thenReturn(listOf(tracked("VOO")))
        whenever(provider.fetchDailyPrices("VOO", null, latestAvailableDate)).thenReturn(emptyList())

        service(clock("2026-12-17")).syncAll(listOf("VOO"))

        verify(repository, never()).upsertPrices(any())
        verify(repository, never()).markHistoryBackfilled("VOO", Instant.parse("2026-12-17T12:00:00Z"))
        verify(returnCalculationService).recalculateTicker("VOO", false)
    }

    @Test
    fun `calculates returns for all tickers after all price updates finish`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        val vooPrice = price("VOO", latestAvailableDate)
        val spyPrice = price("SPY", latestAvailableDate)
        whenever(repository.findActiveTickers()).thenReturn(
            listOf(tracked("SPY"), tracked("VOO")),
        )
        whenever(provider.fetchDailyPrices("SPY", null, latestAvailableDate)).thenReturn(listOf(spyPrice))
        whenever(provider.fetchDailyPrices("VOO", null, latestAvailableDate)).thenReturn(listOf(vooPrice))

        service(clock("2026-12-17")).syncAll(listOf("SPY", "VOO"))

        val inOrder = org.mockito.Mockito.inOrder(provider, repository, returnCalculationService)
        inOrder.verify(provider).fetchDailyPrices("SPY", null, latestAvailableDate)
        inOrder.verify(repository).upsertPrices(listOf(spyPrice))
        inOrder.verify(provider).fetchDailyPrices("VOO", null, latestAvailableDate)
        inOrder.verify(repository).upsertPrices(listOf(vooPrice))
        inOrder.verify(returnCalculationService).recalculateTicker("SPY", true)
        inOrder.verify(returnCalculationService).recalculateTicker("VOO", true)
    }

    @Test
    fun `return calculation failure does not fail the price sync`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        val price = price("VOO", latestAvailableDate)
        val clock = clock("2026-12-17")
        whenever(repository.findActiveTickers()).thenReturn(listOf(tracked("VOO")))
        whenever(provider.fetchDailyPrices("VOO", null, latestAvailableDate)).thenReturn(listOf(price))
        whenever(returnCalculationService.recalculateTicker("VOO", true)).thenThrow(RuntimeException("boom"))

        service(clock).syncAll(listOf("VOO"))

        verify(repository).upsertPrices(listOf(price))
        verify(repository).markHistoryBackfilled("VOO", clock.instant())
    }

    @Test
    fun `interrupted sync still recalculates returns for completed tickers`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        val spyPrice = price("SPY", latestAvailableDate)
        val clock = clock("2026-12-17")
        whenever(repository.findActiveTickers()).thenReturn(listOf(tracked("SPY"), tracked("VOO")))
        whenever(provider.fetchDailyPrices("SPY", null, latestAvailableDate)).thenAnswer {
            Thread.currentThread().interrupt()
            listOf(spyPrice)
        }
        whenever(returnCalculationService.recalculateTicker("SPY", true)).thenReturn(1)

        val syncService = StockPriceSyncService(
            stockPriceRepository = repository,
            stockPriceProvider = provider,
            stockReturnCalculationService = returnCalculationService,
            clock = clock,
            delayBetweenTickersMs = 50L,
        )

        try {
            syncService.syncAll()
            verify(returnCalculationService).recalculateTicker("SPY", true)
            verify(provider, never()).fetchDailyPrices("VOO", null, latestAvailableDate)
        } finally {
            Thread.interrupted()
        }
    }
}
