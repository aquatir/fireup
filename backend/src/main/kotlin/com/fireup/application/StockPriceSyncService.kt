package com.fireup.application

import com.fireup.persistence.StockPriceRepository
import com.fireup.providers.StockPriceProvider
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.LocalDate

class StockPriceSyncService(
    private val repository: StockPriceRepository,
    private val provider: StockPriceProvider,
    private val clock: Clock = Clock.systemUTC(),
    private val delayBetweenTickersMs: Long = 250L,
) {
    private val logger = LoggerFactory.getLogger(StockPriceSyncService::class.java)

    fun syncAll(seedTickers: List<String> = emptyList()) {
        if (seedTickers.isNotEmpty()) {
            repository.seedTickers(seedTickers)
        }

        val activeTickers = repository.findActiveTickers()
        val today = LocalDate.now(clock)
        logger.info(
            "Starting stock price sync for {} tickers: {}",
            activeTickers.size,
            activeTickers.map { it.ticker },
        )

        for ((index, tracked) in activeTickers.withIndex()) {
            try {
                syncTicker(tracked.ticker, tracked.historyBackfilledAt, today)
            } catch (e: Exception) {
                logger.error("Failed to sync ticker {}: {}", tracked.ticker, e.message, e)
            }
            if (delayBetweenTickersMs > 0 && index < activeTickers.lastIndex) {
                Thread.sleep(delayBetweenTickersMs)
            }
        }
    }

    private fun syncTicker(ticker: String, historyBackfilledAt: java.time.Instant?, today: LocalDate) {
        val from: LocalDate
        val isBackfill: Boolean
        if (historyBackfilledAt == null) {
            from = today.minusYears(10)
            isBackfill = true
        } else {
            val latestDate = repository.findLatestPriceDate(ticker)
            if (latestDate != null && !latestDate.isBefore(today)) {
                logger.info(
                    "Skipped ticker {}: already up to date (latest price_date={})",
                    ticker,
                    latestDate,
                )
                return
            }
            from = latestDate?.plusDays(1) ?: today.minusYears(10)
            isBackfill = latestDate == null
        }

        val prices = provider.fetchDailyPrices(ticker, from, today)
        if (prices.isEmpty()) {
            logger.warn("No price data returned for ticker {} ({}..{})", ticker, from, today)
            return
        }

        repository.upsertPrices(prices)
        if (isBackfill) {
            repository.markHistoryBackfilled(ticker, clock.instant())
        }
        logger.info(
            "Updated ticker {}: saved {} price points ({}..{}) via {}",
            ticker,
            prices.size,
            prices.first().priceDate,
            prices.last().priceDate,
            prices.last().provider,
        )
    }
}
