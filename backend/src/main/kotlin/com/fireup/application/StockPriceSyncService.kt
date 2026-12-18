package com.fireup.application

import com.fireup.persistence.StockPriceRepository
import com.fireup.providers.StockPriceProvider
import org.slf4j.LoggerFactory
import java.time.Clock
import java.time.DayOfWeek
import java.time.LocalDate

class StockPriceSyncService(
    private val stockPriceRepository: StockPriceRepository,
    private val stockPriceProvider: StockPriceProvider,
    private val clock: Clock = Clock.systemUTC(),
    private val delayBetweenTickersMs: Long = 250L,
) {
    private val logger = LoggerFactory.getLogger(StockPriceSyncService::class.java)

    fun syncAll(seedTickers: List<String> = emptyList()) {
        if (seedTickers.isNotEmpty()) {
            stockPriceRepository.seedTickers(seedTickers)
        }

        val activeTickers = stockPriceRepository.findActiveTickers()
        val latestAvailableDate = LocalDate.now(clock).minusDays(1)
        logger.info(
            "Starting stock price sync for {} tickers: {}",
            activeTickers.size,
            activeTickers.map { it.ticker },
        )

        for ([index, tracked] in activeTickers.withIndex()) {
            try {
                syncTicker(tracked.ticker, tracked.historyBackfilledAt, latestAvailableDate)
            } catch (e: InterruptedException) {
                Thread.currentThread().interrupt()
                logger.info("Stock price sync interrupted while syncing {}", tracked.ticker)
                return
            } catch (e: Exception) {
                logger.error("Failed to sync ticker {}: {}", tracked.ticker, e.message, e)
            }
            if (delayBetweenTickersMs > 0 && index < activeTickers.lastIndex) {
                try {
                    Thread.sleep(delayBetweenTickersMs)
                } catch (e: InterruptedException) {
                    Thread.currentThread().interrupt()
                    logger.info("Stock price sync interrupted during delay")
                    return
                }
            }
        }
    }

    private fun syncTicker(ticker: String, historyBackfilledAt: java.time.Instant?, latestAvailableDate: LocalDate) {
        val from: LocalDate
        val isBackfill: Boolean
        if (historyBackfilledAt == null) {
            from = latestAvailableDate.minusYears(10)
            isBackfill = true
        } else {
            val latestDate = stockPriceRepository.findLatestPriceDate(ticker)
            if (latestDate != null && !latestDate.isBefore(latestAvailableDate)) {
                logger.info(
                    "Skipped ticker {}: already up to date (latest price_date={})",
                    ticker,
                    latestDate,
                )
                return
            }
            from = latestDate?.plusDays(1) ?: latestAvailableDate.minusYears(10)
            isBackfill = latestDate == null
        }

        if (!isBackfill && !hasWeekday(from, latestAvailableDate)) {
            logger.info(
                "Skipped ticker {}: no trading days in {}..{}",
                ticker,
                from,
                latestAvailableDate,
            )
            return
        }

        val prices = stockPriceProvider.fetchDailyPrices(ticker, from, latestAvailableDate)
        if (prices.isEmpty()) {
            logger.warn("No price data returned for ticker {} ({}..{})", ticker, from, latestAvailableDate)
            return
        }

        stockPriceRepository.upsertPrices(prices)
        if (isBackfill) {
            stockPriceRepository.markHistoryBackfilled(ticker, clock.instant())
        }
        logger.info(
            "Updated ticker {}: saved {} price points ({}..{}) via {}",
            ticker,
            prices.size,
            prices.first().priceDate,
            prices.last().priceDate,
            prices.last().provider.value,
        )
    }

    private fun hasWeekday(from: LocalDate, to: LocalDate): Boolean {
        var cursor = from
        while (!cursor.isAfter(to)) {
            val dayOfWeek = cursor.dayOfWeek
            if (dayOfWeek != DayOfWeek.SATURDAY && dayOfWeek != DayOfWeek.SUNDAY) {
                return true
            }
            cursor = cursor.plusDays(1)
        }
        return false
    }
}
