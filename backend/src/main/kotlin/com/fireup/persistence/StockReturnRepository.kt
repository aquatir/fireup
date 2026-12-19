package com.fireup.persistence

import com.fireup.domain.market.DailyReturnPoint
import org.jdbi.v3.core.Jdbi
import java.math.BigDecimal
import java.sql.ResultSet
import java.time.LocalDate

class StockReturnRepository(private val jdbi: Jdbi) {
    fun upsertReturns(returns: List<DailyReturnPoint>) {
        if (returns.isEmpty()) return
        jdbi.useHandle<Exception> { handle ->
            val batch = handle.prepareBatch(
                """
                INSERT INTO daily_stock_returns (ticker, price_date, return_full_time, return_30y, return_10y, calculated_at)
                VALUES (:ticker, :priceDate, :returnFullTime, :return30y, :return10y, now())
                ON CONFLICT (ticker, price_date) DO UPDATE
                SET return_full_time = EXCLUDED.return_full_time,
                    return_30y = EXCLUDED.return_30y,
                    return_10y = EXCLUDED.return_10y,
                    calculated_at = now()
                """.trimIndent(),
            )
            for (returnPoint in returns) {
                batch
                    .bind("ticker", returnPoint.ticker)
                    .bind("priceDate", returnPoint.priceDate)
                    .bindByType("returnFullTime", returnPoint.returnFullTime, BigDecimal::class.java)
                    .bindByType("return30y", returnPoint.return30y, BigDecimal::class.java)
                    .bindByType("return10y", returnPoint.return10y, BigDecimal::class.java)
                    .add()
            }
            batch.execute()
        }
    }

    fun findLatestReturnDate(ticker: String): LocalDate? = findLatestReturn(ticker)?.priceDate

    fun findLatestReturn(ticker: String): DailyReturnPoint? =
        jdbi.withHandle<DailyReturnPoint?, Exception> { handle ->
            handle.createQuery(
                """
                SELECT ticker, price_date, return_full_time, return_30y, return_10y
                FROM daily_stock_returns
                WHERE ticker = :ticker
                ORDER BY price_date DESC
                LIMIT 1
                """.trimIndent(),
            )
                .bind("ticker", ticker)
                .map { rs, _ -> mapDailyReturnPoint(rs) }
                .findOne()
                .orElse(null)
        }

    fun findReturnOnOrBefore(ticker: String, date: LocalDate): DailyReturnPoint? =
        jdbi.withHandle<DailyReturnPoint?, Exception> { handle ->
            handle.createQuery(
                """
                SELECT ticker, price_date, return_full_time, return_30y, return_10y
                FROM daily_stock_returns
                WHERE ticker = :ticker AND price_date <= :date
                ORDER BY price_date DESC
                LIMIT 1
                """.trimIndent(),
            )
                .bind("ticker", ticker)
                .bind("date", date)
                .map { rs, _ -> mapDailyReturnPoint(rs) }
                .findOne()
                .orElse(null)
        }

    fun findReturns(ticker: String, from: LocalDate?, to: LocalDate?): List<DailyReturnPoint> =
        jdbi.withHandle<List<DailyReturnPoint>, Exception> { handle ->
            val sql = buildString {
                append(
                    "SELECT ticker, price_date, return_full_time, return_30y, return_10y " +
                        "FROM daily_stock_returns WHERE ticker = :ticker",
                )
                if (from != null) append(" AND price_date >= :fromDate")
                if (to != null) append(" AND price_date <= :toDate")
                append(" ORDER BY price_date ASC")
            }
            val query = handle.createQuery(sql).bind("ticker", ticker)
            if (from != null) query.bind("fromDate", from)
            if (to != null) query.bind("toDate", to)
            query.map { rs, _ -> mapDailyReturnPoint(rs) }.list()
        }

    private fun mapDailyReturnPoint(rs: ResultSet): DailyReturnPoint =
        DailyReturnPoint(
            ticker = rs.getString("ticker"),
            priceDate = rs.getObject("price_date", LocalDate::class.java),
            returnFullTime = rs.getBigDecimal("return_full_time"),
            return30y = rs.getBigDecimal("return_30y"),
            return10y = rs.getBigDecimal("return_10y"),
        )
}
