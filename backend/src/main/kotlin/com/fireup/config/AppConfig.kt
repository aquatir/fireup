package com.fireup.config

import java.util.Properties

data class PriceSyncConfig(
    val enabled: Boolean = true,
    val intervalHours: Long = 1L,
    val trackedTickers: List<String> = DEFAULT_TICKERS,
    val yahooBaseUrl: String = "https://query1.finance.yahoo.com",
    val stooqBaseUrl: String = "https://stooq.com",
) {
    init {
        require(intervalHours > 0) { "priceSync.intervalHours must be positive, got $intervalHours" }
    }

    companion object {
        val DEFAULT_TICKERS = listOf("SPY", "VOO", "VTI", "VXUS", "QQQ", "QQQM", "SCHD", "SPMO")
    }
}

data class AppConfig(
    val port: Int,
    val dbUrl: String,
    val dbUser: String,
    val dbPassword: String,
    val priceSync: PriceSyncConfig = PriceSyncConfig(),
) {
    companion object {
        fun fromEnv(
            env: Map<String, String> = System.getenv(),
            propertiesResource: String = "application.properties",
        ): AppConfig {
            val props = loadProperties(propertiesResource)
            val rawPort = env["PORT"]
            val port = if (rawPort == null) {
                8080
            } else {
                rawPort.toIntOrNull()?.takeIf { it in 0..65535 }
                    ?: throw IllegalArgumentException("Invalid PORT value: '$rawPort'")
            }
            val tickersStr = env["TRACKED_TICKERS"]
                ?: props.getProperty("price.sync.tickers", PriceSyncConfig.DEFAULT_TICKERS.joinToString(","))
            val rawEnabled = env["PRICE_SYNC_ENABLED"] ?: props.getProperty("price.sync.enabled", "true")
            val enabled = rawEnabled.toBooleanStrictOrNull()
                ?: throw IllegalArgumentException("Invalid PRICE_SYNC_ENABLED value: '$rawEnabled'")
            val rawInterval = env["PRICE_SYNC_INTERVAL_HOURS"]
                ?: props.getProperty("price.sync.interval-hours", "1")
            val intervalHours = rawInterval.toLongOrNull()
                ?: throw IllegalArgumentException("Invalid PRICE_SYNC_INTERVAL_HOURS value: '$rawInterval'")
            return AppConfig(
                port = port,
                dbUrl = env["DB_URL"] ?: "jdbc:postgresql://localhost:5432/fireup",
                dbUser = env["DB_USER"] ?: "fireup",
                dbPassword = env["DB_PASSWORD"] ?: "fireup",
                priceSync = PriceSyncConfig(
                    enabled = enabled,
                    intervalHours = intervalHours,
                    trackedTickers = tickersStr
                        .split(",")
                        .map { it.trim().uppercase() }
                        .filter { it.isNotEmpty() }
                        .distinct(),
                    yahooBaseUrl = (env["YAHOO_BASE_URL"]
                        ?: props.getProperty("price.provider.yahoo.base-url", "https://query1.finance.yahoo.com"))
                        .trimEnd('/'),
                    stooqBaseUrl = (env["STOOQ_BASE_URL"]
                        ?: props.getProperty("price.provider.stooq.base-url", "https://stooq.com"))
                        .trimEnd('/'),
                ),
            )
        }

        private fun loadProperties(resource: String): Properties {
            val props = Properties()
            val stream = AppConfig::class.java.classLoader.getResourceAsStream(resource)
            if (stream != null) {
                stream.use { props.load(it) }
            }
            return props
        }
    }
}
