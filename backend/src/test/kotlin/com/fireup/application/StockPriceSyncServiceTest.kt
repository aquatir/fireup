package com.fireup.application

import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.TrackedTicker
import com.fireup.persistence.StockPriceRepository
import com.fireup.providers.StockPriceProvider
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

class StockPriceSyncServiceTest {
    data class ProviderCall(val ticker: String, val from: LocalDate, val to: LocalDate)

    private class FakeRepository : StockPriceRepository {
        private val tickers = linkedMapOf<String, TrackedTicker>()
        private val prices = mutableMapOf<String, MutableMap<LocalDate, DailyPricePoint>>()

        override fun seedTickers(tickers: List<String>) {
            for (ticker in tickers) {
                val normalized = ticker.trim().uppercase()
                this.tickers.putIfAbsent(
                    normalized,
                    TrackedTicker(normalized, "USD", true, null, Instant.EPOCH),
                )
            }
        }

        override fun findActiveTickers(): List<TrackedTicker> =
            tickers.values.filter { it.active }.sortedBy { it.ticker }

        override fun findLatestPriceDate(ticker: String): LocalDate? =
            prices[ticker]?.keys?.maxOrNull()

        override fun upsertPrices(prices: List<DailyPricePoint>) {
            for (price in prices) {
                this.prices.getOrPut(price.ticker) { mutableMapOf() }[price.priceDate] = price
            }
        }

        override fun markHistoryBackfilled(ticker: String, at: Instant) {
            val existing = tickers.getValue(ticker)
            tickers[ticker] = existing.copy(historyBackfilledAt = at)
        }

        override fun findPrices(ticker: String, from: LocalDate?, to: LocalDate?): List<DailyPricePoint> =
            (prices[ticker]?.values ?: emptyList())
                .filter { (from == null || !it.priceDate.isBefore(from)) && (to == null || !it.priceDate.isAfter(to)) }
                .sortedBy { it.priceDate }

        override fun findLatestPrice(ticker: String): DailyPricePoint? =
            prices[ticker]?.values?.maxByOrNull { it.priceDate }

        fun tracked(ticker: String): TrackedTicker = tickers.getValue(ticker)
    }

    private class FakeProvider(
        private val response: (String, LocalDate, LocalDate) -> List<DailyPricePoint>,
    ) : StockPriceProvider {
        override val name: String = "fake"
        val calls = mutableListOf<ProviderCall>()

        override fun fetchDailyPrices(ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> {
            calls += ProviderCall(ticker, from, to)
            return response(ticker, from, to)
        }
    }

    private fun price(ticker: String, date: LocalDate, close: String = "100.00") = DailyPricePoint(
        ticker = ticker,
        priceDate = date,
        closePrice = BigDecimal(close),
        currency = "USD",
        provider = "fake",
    )

    private fun clock(date: String): Clock =
        Clock.fixed(Instant.parse("${date}T12:00:00Z"), ZoneOffset.UTC)

    @Test
    fun `first sync backfills 10 years and marks ticker as backfilled`() {
        val repository = FakeRepository()
        val provider = FakeProvider { ticker, _, to -> listOf(price(ticker, to)) }
        val clock = clock("2026-12-17")
        val service = StockPriceSyncService(repository, provider, clock, delayBetweenTickersMs = 0)

        service.syncAll(listOf("VOO"))

        assertThat(provider.calls).containsExactly(
            ProviderCall("VOO", LocalDate.parse("2016-12-17"), LocalDate.parse("2026-12-17")),
        )
        assertThat(repository.findPrices("VOO", null, null)).hasSize(1)
        assertThat(repository.tracked("VOO").historyBackfilledAt).isEqualTo(clock.instant())
    }

    @Test
    fun `young ticker saves available history and marks backfilled`() {
        val repository = FakeRepository()
        val youngDate = LocalDate.parse("2024-06-03")
        val provider = FakeProvider { ticker, _, _ -> listOf(price(ticker, youngDate)) }
        val service = StockPriceSyncService(repository, provider, clock("2026-12-17"), delayBetweenTickersMs = 0)

        service.syncAll(listOf("QQQM"))

        assertThat(repository.findPrices("QQQM", null, null)).hasSize(1)
        assertThat(repository.findPrices("QQQM", null, null)[0].priceDate).isEqualTo(youngDate)
        assertThat(repository.tracked("QQQM").historyBackfilledAt).isNotNull()
    }

    @Test
    fun `second sync on same day skips ticker without calling provider`() {
        val repository = FakeRepository()
        val provider = FakeProvider { ticker, _, to -> listOf(price(ticker, to)) }
        val clock = clock("2026-12-17")
        val service = StockPriceSyncService(repository, provider, clock, delayBetweenTickersMs = 0)

        service.syncAll(listOf("VOO"))
        provider.calls.clear()
        service.syncAll(listOf("VOO"))

        assertThat(provider.calls).isEmpty()
    }

    @Test
    fun `next day sync fetches only from day after latest stored price`() {
        val repository = FakeRepository()
        val provider = FakeProvider { ticker, _, to -> listOf(price(ticker, to)) }
        val firstService = StockPriceSyncService(repository, provider, clock("2026-12-17"), delayBetweenTickersMs = 0)
        firstService.syncAll(listOf("VOO"))

        provider.calls.clear()
        val secondService = StockPriceSyncService(repository, provider, clock("2026-12-18"), delayBetweenTickersMs = 0)
        secondService.syncAll(listOf("VOO"))

        assertThat(provider.calls).containsExactly(
            ProviderCall("VOO", LocalDate.parse("2026-12-18"), LocalDate.parse("2026-12-18")),
        )
        assertThat(repository.findPrices("VOO", null, null)).hasSize(2)
        assertThat(repository.tracked("VOO").historyBackfilledAt)
            .isEqualTo(Instant.parse("2026-12-17T12:00:00Z"))
    }

    @Test
    fun `empty provider response does not mark ticker as backfilled`() {
        val repository = FakeRepository()
        val provider = FakeProvider { _, _, _ -> emptyList() }
        val service = StockPriceSyncService(repository, provider, clock("2026-12-17"), delayBetweenTickersMs = 0)

        service.syncAll(listOf("VOO"))

        assertThat(repository.tracked("VOO").historyBackfilledAt).isNull()
        assertThat(repository.findPrices("VOO", null, null)).isEmpty()
    }
}
