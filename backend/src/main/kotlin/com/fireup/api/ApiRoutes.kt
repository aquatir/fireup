package com.fireup.api

import com.fireup.application.UserDocumentService
import com.fireup.config.AppEnv
import com.fireup.domain.Currency
import com.fireup.domain.doc.UserDocument
import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.PriceProvider
import com.fireup.persistence.StockPriceRepository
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

private data class ErrorResponse(val error: String)

class ApiRoutes(
    private val userDocumentService: UserDocumentService,
    private val stockPriceRepository: StockPriceRepository,
    private val env: AppEnv,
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

        if (env == AppEnv.DEV) {
            registerDevPriceRoutes(routes)
        }
    }

    private fun registerDevPriceRoutes(routes: RoutesConfig) {
        routes.get("/api/prices/{ticker}/latest") { ctx ->
            val ticker = ctx.pathParam("ticker").uppercase()
            val latest = stockPriceRepository.findLatestPrice(ticker)
            if (latest == null) {
                ctx.status(404)
                ctx.json(ErrorResponse("No prices found for ticker $ticker"))
            } else {
                ctx.json(latest.toLatestResponse())
            }
        }

        routes.get("/api/prices/{ticker}") { ctx ->
            val ticker = ctx.pathParam("ticker").uppercase()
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

            val prices = stockPriceRepository.findPrices(ticker, from, to)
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
}
