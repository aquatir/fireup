package com.fireup.providers

import com.fireup.domain.market.DailyPricePoint
import java.time.LocalDate

interface StockPriceProvider {
    val name: String

    fun fetchDailyPrices(ticker: String, from: LocalDate?, to: LocalDate): List<DailyPricePoint>
}
