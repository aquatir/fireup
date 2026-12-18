package com.fireup.providers

import com.fireup.domain.market.DailyPricePoint
import org.slf4j.LoggerFactory
import java.time.LocalDate

class FallbackStockPriceProvider(
    private val providers: List<StockPriceProvider>,
) : StockPriceProvider {
    private val logger = LoggerFactory.getLogger(FallbackStockPriceProvider::class.java)

    override val name: String = "fallback"

    override fun fetchDailyPrices(ticker: String, from: LocalDate, to: LocalDate): List<DailyPricePoint> {
        for (provider in providers) {
            try {
                val prices = provider.fetchDailyPrices(ticker, from, to)
                if (prices.isNotEmpty()) {
                    return prices
                }
                logger.warn(
                    "Provider '{}' returned no data for {} ({}..{})",
                    provider.name,
                    ticker,
                    from,
                    to,
                )
            } catch (e: InterruptedException) {
                Thread.currentThread().interrupt()
                throw e
            } catch (e: Exception) {
                logger.warn(
                    "Provider '{}' failed for {} ({}..{}): {}",
                    provider.name,
                    ticker,
                    from,
                    to,
                    e.message,
                )
            }
        }
        return emptyList()
    }
}
