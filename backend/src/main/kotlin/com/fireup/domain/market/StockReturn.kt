package com.fireup.domain.market

import java.math.BigDecimal
import java.time.LocalDate

/**
 * Annualized return (CAGR, stored as a decimal) of a ticker as of a given price date.
 * A window returns null when the ticker did not have enough history on that date.
 */
data class DailyReturnPoint(
    val ticker: String,
    val priceDate: LocalDate,
    val returnFullTime: BigDecimal?,
    val return30y: BigDecimal?,
    val return10y: BigDecimal?,
)
