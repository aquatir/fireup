package com.fireup.api

import com.fireup.application.StockPriceQueryService
import com.fireup.application.StockReturnQueryService
import com.fireup.application.UserDocumentService
import com.fireup.domain.Currency
import com.fireup.domain.doc.UserDocument
import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.DailyReturnPoint
import com.fireup.domain.market.PriceProvider
import com.fireup.domain.market.normalizeTicker
import io.javalin.config.RoutesConfig
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.format.DateTimeParseException
import java.util.UUID

data class UserDocumentResponse(
    val userId: UUID,
    val schemaVersion: Int,
    val revision: Long,
    val doc: UserDocument,
    val updatedAt: Instant,
)

data class UserDocumentsListResponse(
    val documents: List<UserDocumentResponse>,
)

data class StockPricePointResponse(
    val priceDate: LocalDate,
    val closePrice: BigDecimal,
    val currency: Currency,
    val provider: PriceProvider,
)

data class StockPriceSeriesResponse(
    val ticker: String,
    val prices: List<StockPricePointResponse>,
)

data class LatestStockPriceResponse(
    val ticker: String,
    val priceDate: LocalDate,
    val closePrice: BigDecimal,
    val currency: Currency,
    val provider: PriceProvider,
)

data class TrackedTickerResponse(
    val ticker: String,
    val currency: Currency,
)

data class TrackedTickersListResponse(
    val tickers: List<TrackedTickerResponse>,
)

data class StockReturnPointResponse(
    val priceDate: LocalDate,
    val returnFullTime: BigDecimal?,
    val return30y: BigDecimal?,
    val return10y: BigDecimal?,
)

data class StockReturnSeriesResponse(
    val ticker: String,
    val returns: List<StockReturnPointResponse>,
)

data class LatestStockReturnResponse(
    val ticker: String,
    val priceDate: LocalDate,
    val returnFullTime: BigDecimal?,
    val return30y: BigDecimal?,
    val return10y: BigDecimal?,
)

private data class ErrorResponse(val error: String)

class ApiRoutes(
    private val userDocumentService: UserDocumentService,
    private val stockPriceQueryService: StockPriceQueryService,
    private val stockReturnQueryService: StockReturnQueryService,
) {
    fun register(routes: RoutesConfig) {
        routes.get("/api/user-documents") { ctx ->
            val items = userDocumentService.listDocuments().map { document ->
                UserDocumentResponse(
                    userId = document.userId,
                    schemaVersion = document.schemaVersion,
                    revision = document.revision,
                    doc = document.doc,
                    updatedAt = document.updatedAt,
                )
            }
            ctx.json(UserDocumentsListResponse(items))
        }

        registerPriceRoutes(routes)
        registerReturnRoutes(routes)
    }

    private fun registerReturnRoutes(routes: RoutesConfig) {
        routes.get("/api/returns/{ticker}/latest") { ctx ->
            val ticker = normalizeTicker(ctx.pathParam("ticker"))
            val latest = stockReturnQueryService.getLatestReturn(ticker)
            if (latest == null) {
                ctx.status(404)
                ctx.json(ErrorResponse("No returns found for ticker $ticker"))
            } else {
                ctx.json(latest.toLatestResponse())
            }
        }

        routes.get("/api/returns/{ticker}/on/{date}") { ctx ->
            val ticker = normalizeTicker(ctx.pathParam("ticker"))
            val date = try {
                LocalDate.parse(ctx.pathParam("date"))
            } catch (e: DateTimeParseException) {
                ctx.status(400)
                ctx.json(ErrorResponse("Invalid date: ${e.parsedString}"))
                return@get
            }
            val returnPoint = stockReturnQueryService.getReturnOnOrBefore(ticker, date)
            if (returnPoint == null) {
                ctx.status(404)
                ctx.json(ErrorResponse("No returns found for ticker $ticker on or before $date"))
            } else {
                ctx.json(returnPoint.toLatestResponse())
            }
        }

        routes.get("/api/returns/{ticker}") { ctx ->
            val ticker = normalizeTicker(ctx.pathParam("ticker"))
            val from = try {
                parseDateParam(ctx.queryParam("from"))
            } catch (e: DateTimeParseException) {
                ctx.status(400)
                ctx.json(ErrorResponse("Invalid 'from' date: ${e.parsedString}"))
                return@get
            }
            val to = try {
                parseDateParam(ctx.queryParam("to"))
            } catch (e: DateTimeParseException) {
                ctx.status(400)
                ctx.json(ErrorResponse("Invalid 'to' date: ${e.parsedString}"))
                return@get
            }
            if (from != null && to != null && from.isAfter(to)) {
                ctx.status(400)
                ctx.json(ErrorResponse("'from' date must not be after 'to' date"))
                return@get
            }

            val returns = stockReturnQueryService.getReturns(ticker, from, to)
            ctx.json(
                StockReturnSeriesResponse(
                    ticker = ticker,
                    returns = returns.map {
                        StockReturnPointResponse(
                            priceDate = it.priceDate,
                            returnFullTime = it.returnFullTime,
                            return30y = it.return30y,
                            return10y = it.return10y,
                        )
                    },
                ),
            )
        }
    }

    private fun registerPriceRoutes(routes: RoutesConfig) {
        routes.get("/api/tickers") { ctx ->
            val tickers = stockPriceQueryService.listActiveTickers().map {
                TrackedTickerResponse(ticker = it.ticker, currency = it.currency)
            }
            ctx.json(TrackedTickersListResponse(tickers))
        }

        routes.get("/api/prices/{ticker}/latest") { ctx ->
            val ticker = normalizeTicker(ctx.pathParam("ticker"))
            val latest = stockPriceQueryService.getLatestPrice(ticker)
            if (latest == null) {
                ctx.status(404)
                ctx.json(ErrorResponse("No prices found for ticker $ticker"))
            } else {
                ctx.json(latest.toLatestResponse())
            }
        }

        routes.get("/api/prices/{ticker}/on/{date}") { ctx ->
            val ticker = normalizeTicker(ctx.pathParam("ticker"))
            val date = try {
                LocalDate.parse(ctx.pathParam("date"))
            } catch (e: DateTimeParseException) {
                ctx.status(400)
                ctx.json(ErrorResponse("Invalid date: ${e.parsedString}"))
                return@get
            }
            val price = stockPriceQueryService.getPriceOnOrBefore(ticker, date)
            if (price == null) {
                ctx.status(404)
                ctx.json(ErrorResponse("No price found for ticker $ticker on or before $date"))
            } else {
                ctx.json(price.toLatestResponse())
            }
        }

        routes.get("/api/prices/{ticker}") { ctx ->
            val ticker = normalizeTicker(ctx.pathParam("ticker"))
            val from = try {
                parseDateParam(ctx.queryParam("from"))
            } catch (e: DateTimeParseException) {
                ctx.status(400)
                ctx.json(ErrorResponse("Invalid 'from' date: ${e.parsedString}"))
                return@get
            }
            val to = try {
                parseDateParam(ctx.queryParam("to"))
            } catch (e: DateTimeParseException) {
                ctx.status(400)
                ctx.json(ErrorResponse("Invalid 'to' date: ${e.parsedString}"))
                return@get
            }
            if (from != null && to != null && from.isAfter(to)) {
                ctx.status(400)
                ctx.json(ErrorResponse("'from' date must not be after 'to' date"))
                return@get
            }

            val prices = stockPriceQueryService.getPrices(ticker, from, to)
            ctx.json(
                StockPriceSeriesResponse(
                    ticker = ticker,
                    prices = prices.map {
                        StockPricePointResponse(
                            priceDate = it.priceDate,
                            closePrice = it.closePrice,
                            currency = it.currency,
                            provider = it.provider,
                        )
                    },
                ),
            )
        }
    }

    private fun parseDateParam(value: String?): LocalDate? =
        if (value.isNullOrBlank()) null else LocalDate.parse(value)

    private fun DailyPricePoint.toLatestResponse(): LatestStockPriceResponse =
        LatestStockPriceResponse(
            ticker = ticker,
            priceDate = priceDate,
            closePrice = closePrice,
            currency = currency,
            provider = provider,
        )

    private fun DailyReturnPoint.toLatestResponse(): LatestStockReturnResponse =
        LatestStockReturnResponse(
            ticker = ticker,
            priceDate = priceDate,
            returnFullTime = returnFullTime,
            return30y = return30y,
            return10y = return10y,
        )
}
