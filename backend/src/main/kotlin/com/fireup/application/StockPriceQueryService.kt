package com.fireup.application

import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.TrackedTicker
import com.fireup.persistence.StockPriceRepository
import java.time.LocalDate

class StockPriceQueryService(
    private val stockPriceRepository: StockPriceRepository,
) {
    fun listActiveTickers(): List<TrackedTicker> =
        stockPriceRepository.findActiveTickers()

    fun getLatestPrice(ticker: String): DailyPricePoint? =
        stockPriceRepository.findLatestPrice(normalizeTicker(ticker))

    fun getPriceOnOrBefore(ticker: String, date: LocalDate): DailyPricePoint? =
        stockPriceRepository.findPriceOnOrBefore(normalizeTicker(ticker), date)

    fun getPrices(ticker: String, from: LocalDate?, to: LocalDate?): List<DailyPricePoint> =
        stockPriceRepository.findPrices(normalizeTicker(ticker), from, to)

    private fun normalizeTicker(ticker: String): String = ticker.trim().uppercase()
}
