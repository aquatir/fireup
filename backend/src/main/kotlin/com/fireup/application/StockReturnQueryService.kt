package com.fireup.application

import com.fireup.domain.market.DailyReturnPoint
import com.fireup.domain.market.normalizeTicker
import com.fireup.persistence.StockReturnRepository
import java.time.LocalDate

class StockReturnQueryService(
    private val stockReturnRepository: StockReturnRepository,
) {
    fun getLatestReturn(ticker: String): DailyReturnPoint? =
        stockReturnRepository.findLatestReturn(normalizeTicker(ticker))

    fun getReturnOnOrBefore(ticker: String, date: LocalDate): DailyReturnPoint? =
        stockReturnRepository.findReturnOnOrBefore(normalizeTicker(ticker), date)

    fun getReturns(ticker: String, from: LocalDate?, to: LocalDate?): List<DailyReturnPoint> =
        stockReturnRepository.findReturns(normalizeTicker(ticker), from, to)
}
