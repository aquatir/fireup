package com.fireup.domain.market

import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate

data class TrackedTicker(
    val ticker: String,
    val currency: String,
    val active: Boolean,
    val historyBackfilledAt: Instant?,
    val createdAt: Instant,
)

data class DailyPricePoint(
    val ticker: String,
    val priceDate: LocalDate,
    val closePrice: BigDecimal,
    val currency: String,
    val provider: String,
)
