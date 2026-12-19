package com.fireup

import com.fasterxml.jackson.annotation.JsonFormat
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.SerializationFeature
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.fireup.api.ApiRoutes
import com.fireup.application.StockPriceQueryService
import com.fireup.application.StockPriceSyncService
import com.fireup.application.StockReturnCalculationService
import com.fireup.application.StockReturnQueryService
import com.fireup.application.UserDocumentService
import com.fireup.config.AppConfig
import com.fireup.persistence.Database
import com.fireup.persistence.StockPriceRepository
import com.fireup.persistence.StockReturnRepository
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
            var scheduler: StockPriceScheduler? = null
            var javalin: Javalin? = null
            try {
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
                val stockReturnRepository = StockReturnRepository(database.jdbi)
                val stockReturnCalculationService = StockReturnCalculationService(stockPriceRepository, stockReturnRepository)
                val stockPriceSyncService = StockPriceSyncService(
                    stockPriceRepository = stockPriceRepository,
                    stockPriceProvider = priceProvider,
                    clock = clock,
                    stockReturnCalculationService = stockReturnCalculationService,
                )

                val stockPriceQueryService = StockPriceQueryService(stockPriceRepository)
                val stockReturnQueryService = StockReturnQueryService(stockReturnRepository)
                val routes = ApiRoutes(userDocumentService, stockPriceQueryService, stockReturnQueryService)

                val startedJavalin = Javalin.create { javalinConfig ->
                    javalinConfig.concurrency.useVirtualThreads = true
                    javalinConfig.jsonMapper(JavalinJackson(objectMapper))
                    routes.register(javalinConfig.routes)
                }
                startedJavalin.start(config.port)
                javalin = startedJavalin

                if (config.priceSync.enabled) {
                    scheduler = StockPriceScheduler(
                        syncService = stockPriceSyncService,
                        seedTickers = config.priceSync.trackedTickers,
                        intervalHours = config.priceSync.intervalHours,
                    ).also { it.start() }
                }

                return App(startedJavalin, database, stockPriceSyncService, scheduler)
            } catch (e: Throwable) {
                try {
                    scheduler?.close()
                } catch (_: Throwable) {
                }
                try {
                    javalin?.stop()
                } catch (_: Throwable) {
                }
                try {
                    database.close()
                } catch (_: Throwable) {
                }
                throw e
            }
        }
    }
}
