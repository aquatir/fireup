package com.fireup.application

import com.fireup.domain.market.DailyReturnPoint
import com.fireup.persistence.StockPriceRepository
import com.fireup.persistence.StockReturnRepository
import org.slf4j.LoggerFactory
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import java.util.TreeMap
import kotlin.math.pow

class StockReturnCalculationService(
    private val stockPriceRepository: StockPriceRepository,
    private val stockReturnRepository: StockReturnRepository,
) {
    private val logger = LoggerFactory.getLogger(StockReturnCalculationService::class.java)

    /**
     * Recalculates the daily return rows of [ticker] from the prices stored in the database.
     * Only price dates newer than the latest stored return row are computed, unless
     * [forceFullRecalculation] is set (used after a history backfill which may add older prices).
     *
     * @return the number of return rows written.
     */
    fun recalculateTicker(ticker: String, forceFullRecalculation: Boolean = false): Int {
        val latestPriceDate = stockPriceRepository.findLatestPriceDate(ticker)
        if (latestPriceDate == null) {
            logger.info("Skipped return calculation for {}: no prices stored", ticker)
            return 0
        }
        val latestReturnDate = if (forceFullRecalculation) null else stockReturnRepository.findLatestReturnDate(ticker)
        if (latestReturnDate != null && !latestReturnDate.isBefore(latestPriceDate)) {
            logger.info("Skipped return calculation for {}: already up to date (latest return_date={})", ticker, latestReturnDate)
            return 0
        }

        val prices = stockPriceRepository.findPrices(ticker, from = null, to = null)
        if (prices.isEmpty()) return 0

        val pricesByDate = TreeMap<LocalDate, BigDecimal>()
        for (price in prices) {
            pricesByDate[price.priceDate] = price.closePrice
        }
        val firstPrice = prices.first()
        val points = if (latestReturnDate == null) prices else prices.filter { it.priceDate.isAfter(latestReturnDate) }

        val computed = points.map { point ->
            DailyReturnPoint(
                ticker = ticker,
                priceDate = point.priceDate,
                returnFullTime = calculateCagr(firstPrice.priceDate, firstPrice.closePrice, point.priceDate, point.closePrice),
                return30y = windowBaseline(pricesByDate, point.priceDate, WINDOW_YEARS_30)?.let { (date, close) ->
                    calculateCagr(date, close, point.priceDate, point.closePrice)
                },
                return10y = windowBaseline(pricesByDate, point.priceDate, WINDOW_YEARS_10)?.let { (date, close) ->
                    calculateCagr(date, close, point.priceDate, point.closePrice)
                },
            )
        }
        stockReturnRepository.upsertReturns(computed)
        logger.info(
            "Updated returns for {}: saved {} return points ({}..{})",
            ticker,
            computed.size,
            computed.first().priceDate,
            computed.last().priceDate,
        )
        return computed.size
    }

    private fun windowBaseline(
        pricesByDate: TreeMap<LocalDate, BigDecimal>,
        priceDate: LocalDate,
        years: Long,
    ): Map.Entry<LocalDate, BigDecimal>? = pricesByDate.floorEntry(priceDate.minusYears(years))

    /**
     * Annualized return (CAGR) as a decimal with 6 decimal places, e.g. `0.102500` for 10.25%.
     * Returns null when the period is empty or a price is not positive.
     */
    internal fun calculateCagr(
        startDate: LocalDate,
        startPrice: BigDecimal,
        endDate: LocalDate,
        endPrice: BigDecimal,
    ): BigDecimal? {
        if (!endDate.isAfter(startDate) || startPrice <= BigDecimal.ZERO || endPrice <= BigDecimal.ZERO) {
            return null
        }
        val years = ChronoUnit.DAYS.between(startDate, endDate).toDouble() / DAYS_PER_YEAR
        val cagr = (endPrice.toDouble() / startPrice.toDouble()).pow(1.0 / years) - 1.0
        if (!cagr.isFinite()) {
            return null
        }
        return BigDecimal.valueOf(cagr).setScale(RETURN_SCALE, RoundingMode.HALF_UP)
    }

    companion object {
        private const val DAYS_PER_YEAR = 365.25
        private const val RETURN_SCALE = 6
        private const val WINDOW_YEARS_10 = 10L
        private const val WINDOW_YEARS_30 = 30L
    }
}
