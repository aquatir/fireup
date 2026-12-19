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
    private val stockReturnCalculationService: StockReturnCalculationService,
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
            from = ALL_TIME_START_DATE
            isBackfill = true
        } else {
            val latestDate = stockPriceRepository.findLatestPriceDate(ticker)
            if (latestDate != null && !latestDate.isBefore(latestAvailableDate)) {
                logger.info(
                    "Skipped ticker {}: already up to date (latest price_date={})",
                    ticker,
                    latestDate,
                )
                recalculateReturns(ticker, force = false)
                return
            }
            from = latestDate?.plusDays(1) ?: ALL_TIME_START_DATE
            isBackfill = latestDate == null
        }

        if (!isBackfill && !hasWeekday(from, latestAvailableDate)) {
            logger.info(
                "Skipped ticker {}: no trading days in {}..{}",
                ticker,
                from,
                latestAvailableDate,
            )
            recalculateReturns(ticker, force = false)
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
        recalculateReturns(ticker, force = isBackfill)
    }

    private fun recalculateReturns(ticker: String, force: Boolean) {
        try {
            stockReturnCalculationService.recalculateTicker(ticker, forceFullRecalculation = force)
        } catch (e: InterruptedException) {
            throw e
        } catch (e: Exception) {
            logger.error("Failed to recalculate returns for ticker {}: {}", ticker, e.message, e)
        }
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

    companion object {
        /** Start of the requested history window; providers return data from the ticker's inception. */
        val ALL_TIME_START_DATE: LocalDate = LocalDate.of(1970, 1, 1)
    }
}
