package com.fireup.persistence

import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.TrackedTicker
import org.jdbi.v3.core.Jdbi
import java.sql.Date
import java.sql.Timestamp
import java.time.Instant
import java.time.LocalDate
import java.time.OffsetDateTime

interface StockPriceRepository {
    fun seedTickers(tickers: List<String>)

    fun findActiveTickers(): List<TrackedTicker>

    fun findLatestPriceDate(ticker: String): LocalDate?

    fun upsertPrices(prices: List<DailyPricePoint>)

    fun markHistoryBackfilled(ticker: String, at: Instant)

    fun findPrices(ticker: String, from: LocalDate?, to: LocalDate?): List<DailyPricePoint>

    fun findLatestPrice(ticker: String): DailyPricePoint?
}

class JdbiStockPriceRepository(private val jdbi: Jdbi) : StockPriceRepository {
    override fun seedTickers(tickers: List<String>) {
        if (tickers.isEmpty()) return
        jdbi.useHandle<Exception> { handle ->
            val batch = handle.prepareBatch(
                """
                INSERT INTO tracked_tickers (ticker)
                VALUES (:ticker)
                ON CONFLICT (ticker) DO NOTHING
                """.trimIndent(),
            )
            for (ticker in tickers) {
                batch.bind("ticker", ticker.trim().uppercase()).add()
            }
            batch.execute()
        }
    }

    override fun findActiveTickers(): List<TrackedTicker> =
        jdbi.withHandle<List<TrackedTicker>, Exception> { handle ->
            handle.createQuery(
                """
                SELECT ticker, currency, active, history_backfilled_at, created_at
                FROM tracked_tickers
                WHERE active = TRUE
                ORDER BY ticker ASC
                """.trimIndent(),
            ).map { rs, _ ->
                TrackedTicker(
                    ticker = rs.getString("ticker"),
                    currency = rs.getString("currency"),
                    active = rs.getBoolean("active"),
                    historyBackfilledAt = rs.getObject("history_backfilled_at", OffsetDateTime::class.java)?.toInstant(),
                    createdAt = rs.getObject("created_at", OffsetDateTime::class.java).toInstant(),
                )
            }.list()
        }

    override fun findLatestPriceDate(ticker: String): LocalDate? =
        jdbi.withHandle<LocalDate, Exception> { handle ->
            handle.createQuery(
                """
                SELECT price_date
                FROM daily_stock_prices
                WHERE ticker = :ticker
                ORDER BY price_date DESC
                LIMIT 1
                """.trimIndent(),
            )
                .bind("ticker", ticker)
                .map { rs, _ -> rs.getObject("price_date", LocalDate::class.java) }
                .findOne()
                .orElse(null)
        }

    override fun upsertPrices(prices: List<DailyPricePoint>) {
        if (prices.isEmpty()) return
        jdbi.useHandle<Exception> { handle ->
            val batch = handle.prepareBatch(
                """
                INSERT INTO daily_stock_prices (ticker, price_date, close_price, currency, provider, fetched_at)
                VALUES (:ticker, :priceDate, :closePrice, :currency, :provider, now())
                ON CONFLICT (ticker, price_date) DO UPDATE
                SET close_price = EXCLUDED.close_price,
                    currency = EXCLUDED.currency,
                    provider = EXCLUDED.provider,
                    fetched_at = now()
                """.trimIndent(),
            )
            for (price in prices) {
                batch
                    .bind("ticker", price.ticker)
                    .bind("priceDate", Date.valueOf(price.priceDate))
                    .bind("closePrice", price.closePrice)
                    .bind("currency", price.currency)
                    .bind("provider", price.provider)
                    .add()
            }
            batch.execute()
        }
    }

    override fun markHistoryBackfilled(ticker: String, at: Instant) {
        jdbi.useHandle<Exception> { handle ->
            handle.createUpdate(
                "UPDATE tracked_tickers SET history_backfilled_at = :at WHERE ticker = :ticker",
            )
                .bind("at", Timestamp.from(at))
                .bind("ticker", ticker)
                .execute()
        }
    }

    override fun findPrices(ticker: String, from: LocalDate?, to: LocalDate?): List<DailyPricePoint> =
        jdbi.withHandle<List<DailyPricePoint>, Exception> { handle ->
            val sql = buildString {
                append(
                    "SELECT ticker, price_date, close_price, currency, provider " +
                        "FROM daily_stock_prices WHERE ticker = :ticker",
                )
                if (from != null) append(" AND price_date >= :fromDate")
                if (to != null) append(" AND price_date <= :toDate")
                append(" ORDER BY price_date ASC")
            }
            val query = handle.createQuery(sql).bind("ticker", ticker)
            if (from != null) query.bind("fromDate", Date.valueOf(from))
            if (to != null) query.bind("toDate", Date.valueOf(to))
            query.map { rs, _ ->
                DailyPricePoint(
                    ticker = rs.getString("ticker"),
                    priceDate = rs.getObject("price_date", LocalDate::class.java),
                    closePrice = rs.getBigDecimal("close_price"),
                    currency = rs.getString("currency"),
                    provider = rs.getString("provider"),
                )
            }.list()
        }

    override fun findLatestPrice(ticker: String): DailyPricePoint? =
        jdbi.withHandle<DailyPricePoint, Exception> { handle ->
            handle.createQuery(
                """
                SELECT ticker, price_date, close_price, currency, provider
                FROM daily_stock_prices
                WHERE ticker = :ticker
                ORDER BY price_date DESC
                LIMIT 1
                """.trimIndent(),
            )
                .bind("ticker", ticker)
                .map { rs, _ ->
                    DailyPricePoint(
                        ticker = rs.getString("ticker"),
                        priceDate = rs.getObject("price_date", LocalDate::class.java),
                        closePrice = rs.getBigDecimal("close_price"),
                        currency = rs.getString("currency"),
                        provider = rs.getString("provider"),
                    )
                }
                .findOne()
                .orElse(null)
        }
}
