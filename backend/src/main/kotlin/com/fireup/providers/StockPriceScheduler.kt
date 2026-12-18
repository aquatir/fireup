package com.fireup.providers

import com.fireup.application.StockPriceSyncService
import org.slf4j.LoggerFactory
import java.util.concurrent.Executors
import java.util.concurrent.ScheduledExecutorService
import java.util.concurrent.TimeUnit

class StockPriceScheduler(
    private val syncService: StockPriceSyncService,
    private val seedTickers: List<String>,
    private val intervalHours: Long,
) : AutoCloseable {
    private val logger = LoggerFactory.getLogger(StockPriceScheduler::class.java)
    private val executor: ScheduledExecutorService = Executors.newSingleThreadScheduledExecutor { runnable ->
        Thread(runnable, "stock-price-sync").apply { isDaemon = true }
    }

    fun start() {
        require(intervalHours > 0) { "Price sync interval must be positive, got $intervalHours hours" }
        executor.scheduleAtFixedRate(
            { runSafely() },
            0L,
            intervalHours,
            TimeUnit.HOURS,
        )
    }

    private fun runSafely() {
        try {
            syncService.syncAll(seedTickers)
        } catch (e: InterruptedException) {
            Thread.currentThread().interrupt()
            logger.info("Stock price sync interrupted")
        } catch (e: Throwable) {
            logger.error("Stock price sync run failed: {}", e.message, e)
        }
    }

    override fun close() {
        executor.shutdownNow()
    }
}
