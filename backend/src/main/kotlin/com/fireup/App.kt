package com.fireup

import com.fasterxml.jackson.annotation.JsonFormat
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.SerializationFeature
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.fireup.api.ApiRoutes
import com.fireup.application.StockPriceQueryService
import com.fireup.application.StockPriceSyncService
import com.fireup.application.UserDocumentService
import com.fireup.config.AppConfig
import com.fireup.persistence.Database
import com.fireup.persistence.StockPriceRepository
import com.fireup.persistence.UserDocumentRepository
import com.fireup.providers.FallbackStockPriceProvider
import com.fireup.providers.StockPriceScheduler
import com.fireup.providers.StooqPriceProvider
import com.fireup.providers.YahooFinancePriceProvider
import io.javalin.Javalin
import io.javalin.json.JavalinJackson
import java.math.BigDecimal
import java.net.http.HttpClient
import java.time.Clock
import java.time.Duration

class App private constructor(
    val javalin: Javalin,
    val database: Database,
    val stockPriceSyncService: StockPriceSyncService,
    private val stockPriceScheduler: StockPriceScheduler?,
) : AutoCloseable {
    fun port(): Int = javalin.port()

    override fun close() {
        stockPriceScheduler?.close()
        javalin.stop()
        database.close()
    }

    companion object {
        fun start(config: AppConfig, clock: Clock = Clock.systemUTC()): App {
            val database = Database.connectAndMigrate(config)

            val objectMapper = jacksonObjectMapper()
                .registerModule(JavaTimeModule())
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)
                .setDefaultPropertyInclusion(JsonInclude.Include.NON_NULL)
                .apply {
                    configOverride(BigDecimal::class.java).format =
                        JsonFormat.Value.forShape(JsonFormat.Shape.STRING)
                }

            val repository = UserDocumentRepository(database.jdbi)
            val userDocumentService = UserDocumentService(repository, objectMapper)

            val stockPriceRepository = StockPriceRepository(database.jdbi)
            val httpClient = HttpClient.newBuilder()
                .connectTimeout(Duration.ofSeconds(10))
                .build()
            val yahooProvider = YahooFinancePriceProvider(config.priceSync.yahooBaseUrl, httpClient, objectMapper)
            val stooqProvider = StooqPriceProvider(config.priceSync.stooqBaseUrl, httpClient)
            val priceProvider = FallbackStockPriceProvider(listOf(yahooProvider, stooqProvider))
            val stockPriceSyncService = StockPriceSyncService(
                stockPriceRepository = stockPriceRepository,
                stockPriceProvider = priceProvider,
                clock = clock,
            )

            val scheduler = if (config.priceSync.enabled) {
                StockPriceScheduler(
                    syncService = stockPriceSyncService,
                    seedTickers = config.priceSync.trackedTickers,
                    intervalHours = config.priceSync.intervalHours,
                ).also { it.start() }
            } else {
                null
            }

            val stockPriceQueryService = StockPriceQueryService(stockPriceRepository)
            val routes = ApiRoutes(userDocumentService, stockPriceQueryService)

            val javalin = Javalin.create { javalinConfig ->
                javalinConfig.concurrency.useVirtualThreads = true
                javalinConfig.jsonMapper(JavalinJackson(objectMapper))
                routes.register(javalinConfig.routes)
            }
            javalin.start(config.port)

            return App(javalin, database, stockPriceSyncService, scheduler)
        }
    }
}
