package com.fireup.application

import com.fireup.domain.Currency
import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.PriceProvider
import com.fireup.domain.market.TrackedTicker
import com.fireup.persistence.StockPriceRepository
import com.fireup.providers.StockPriceProvider
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.mockito.ArgumentMatchers.anyList
import org.mockito.BDDMockito.given
import org.mockito.Mock
import org.mockito.Mockito.never
import org.mockito.Mockito.verify
import org.mockito.Mockito.verifyNoInteractions
import org.mockito.junit.jupiter.MockitoExtension
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

@ExtendWith(MockitoExtension::class)
class StockPriceSyncServiceTest {
    @Mock
    private lateinit var repository: StockPriceRepository

    @Mock
    private lateinit var provider: StockPriceProvider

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
    fun `first sync backfills 10 years up to yesterday and marks ticker as backfilled`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        val from = LocalDate.parse("2016-12-16")
        val price = price("VOO", latestAvailableDate)
        val clock = clock("2026-12-17")
        given(repository.findActiveTickers()).willReturn(listOf(tracked("VOO")))
        given(provider.fetchDailyPrices("VOO", from, latestAvailableDate)).willReturn(listOf(price))
        val service = StockPriceSyncService(repository, provider, clock, delayBetweenTickersMs = 0)

        service.syncAll(listOf("VOO"))

        verify(repository).seedTickers(listOf("VOO"))
        verify(repository).findActiveTickers()
        verify(provider).fetchDailyPrices("VOO", from, latestAvailableDate)
        verify(repository).upsertPrices(listOf(price))
        verify(repository).markHistoryBackfilled("VOO", clock.instant())
        verify(repository, never()).findLatestPriceDate("VOO")
    }

    @Test
    fun `young ticker saves available history and marks backfilled`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        val youngDate = LocalDate.parse("2024-06-03")
        val price = price("QQQM", youngDate)
        val clock = clock("2026-12-17")
        given(repository.findActiveTickers()).willReturn(listOf(tracked("QQQM")))
        given(provider.fetchDailyPrices("QQQM", LocalDate.parse("2016-12-16"), latestAvailableDate)).willReturn(listOf(price))
        val service = StockPriceSyncService(repository, provider, clock, delayBetweenTickersMs = 0)

        service.syncAll(listOf("QQQM"))

        verify(repository).upsertPrices(listOf(price))
        verify(repository).markHistoryBackfilled("QQQM", clock.instant())
    }

    @Test
    fun `second sync on same day skips ticker without calling provider`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        given(repository.findActiveTickers()).willReturn(listOf(tracked("VOO", Instant.parse("2026-12-16T12:00:00Z"))))
        given(repository.findLatestPriceDate("VOO")).willReturn(latestAvailableDate)
        val service = StockPriceSyncService(repository, provider, clock("2026-12-17"), delayBetweenTickersMs = 0)

        service.syncAll(listOf("VOO"))

        verify(repository).findLatestPriceDate("VOO")
        verifyNoInteractions(provider)
        verify(repository, never()).upsertPrices(anyList())
        verify(repository, never()).markHistoryBackfilled("VOO", Instant.parse("2026-12-17T12:00:00Z"))
    }

    @Test
    fun `next day sync fetches only from day after latest stored price up to yesterday`() {
        val latestAvailableDate = LocalDate.parse("2026-12-17")
        val latestStoredDate = LocalDate.parse("2026-12-16")
        val price = price("VOO", latestAvailableDate)
        given(repository.findActiveTickers()).willReturn(listOf(tracked("VOO", Instant.parse("2026-12-16T12:00:00Z"))))
        given(repository.findLatestPriceDate("VOO")).willReturn(latestStoredDate)
        given(provider.fetchDailyPrices("VOO", latestAvailableDate, latestAvailableDate)).willReturn(listOf(price))
        val service = StockPriceSyncService(repository, provider, clock("2026-12-18"), delayBetweenTickersMs = 0)

        service.syncAll(listOf("VOO"))

        verify(provider).fetchDailyPrices("VOO", latestAvailableDate, latestAvailableDate)
        verify(repository).upsertPrices(listOf(price))
        verify(repository, never()).markHistoryBackfilled("VOO", Instant.parse("2026-12-18T12:00:00Z"))
    }

    @Test
    fun `skips incremental sync when the window contains only weekend days`() {
        given(repository.findActiveTickers()).willReturn(
            listOf(tracked("VOO", Instant.parse("2026-12-18T12:00:00Z"))),
        )
        given(repository.findLatestPriceDate("VOO")).willReturn(LocalDate.parse("2026-12-18"))
        val service = StockPriceSyncService(repository, provider, clock("2026-12-21"), delayBetweenTickersMs = 0)

        service.syncAll(listOf("VOO"))

        verify(repository).findLatestPriceDate("VOO")
        verifyNoInteractions(provider)
        verify(repository, never()).upsertPrices(anyList())
    }

    @Test
    fun `empty provider response does not mark ticker as backfilled`() {
        val latestAvailableDate = LocalDate.parse("2026-12-16")
        given(repository.findActiveTickers()).willReturn(listOf(tracked("VOO")))
        given(provider.fetchDailyPrices("VOO", LocalDate.parse("2016-12-16"), latestAvailableDate)).willReturn(emptyList())
        val service = StockPriceSyncService(repository, provider, clock("2026-12-17"), delayBetweenTickersMs = 0)

        service.syncAll(listOf("VOO"))

        verify(repository, never()).upsertPrices(anyList())
        verify(repository, never()).markHistoryBackfilled("VOO", Instant.parse("2026-12-17T12:00:00Z"))
    }
}
