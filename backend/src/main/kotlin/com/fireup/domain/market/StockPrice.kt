package com.fireup.domain.market

import com.fasterxml.jackson.annotation.JsonValue
import com.fireup.domain.Currency
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate

fun normalizeTicker(raw: String): String = raw.trim().uppercase()

enum class PriceProvider(@get:JsonValue val value: String) {
    YAHOO("yahoo"),
    STOOQ("stooq");

    companion object {
        fun fromValue(value: String): PriceProvider =
            entries.firstOrNull { it.value.equals(value.trim(), ignoreCase = true) }
                ?: throw IllegalArgumentException("Unknown price provider: '$value'")
    }
}

data class TrackedTicker(
    val ticker: String,
    val currency: Currency,
    val active: Boolean,
    val historyBackfilledAt: Instant?,
    val createdAt: Instant,
)

data class DailyPricePoint(
    val ticker: String,
    val priceDate: LocalDate,
    val closePrice: BigDecimal,
    val currency: Currency,
    val provider: PriceProvider,
)
