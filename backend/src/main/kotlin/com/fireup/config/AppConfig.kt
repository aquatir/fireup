package com.fireup.config

import java.util.Properties

enum class AppEnv {
    DEV,
    PROD;

    companion object {
        fun parse(value: String): AppEnv =
            entries.firstOrNull { it.name.equals(value.trim(), ignoreCase = true) }
                ?: throw IllegalArgumentException("Invalid app.env / APP_ENV value: '$value'. Expected DEV or PROD.")
    }
}

data class PriceSyncConfig(
    val enabled: Boolean = true,
    val intervalHours: Long = 1L,
    val trackedTickers: List<String> = DEFAULT_TICKERS,
    val yahooBaseUrl: String = "https://query1.finance.yahoo.com",
    val stooqBaseUrl: String = "https://stooq.com",
) {
    companion object {
        val DEFAULT_TICKERS = listOf("SPY", "VOO", "VTI", "VXUS", "QQQ", "QQQM", "SCHD", "SPMO")
    }
}

data class AppConfig(
    val port: Int,
    val dbUrl: String,
    val dbUser: String,
    val dbPassword: String,
    val env: AppEnv = AppEnv.DEV,
    val priceSync: PriceSyncConfig = PriceSyncConfig(),
) {
    companion object {
        fun fromEnv(
            env: Map<String, String> = System.getenv(),
            propertiesResource: String = "application.properties",
        ): AppConfig {
            val props = loadProperties(propertiesResource)
            val envStr = env["APP_ENV"] ?: props.getProperty("app.env", "DEV")
            val tickersStr = env["TRACKED_TICKERS"]
                ?: props.getProperty("price.sync.tickers", PriceSyncConfig.DEFAULT_TICKERS.joinToString(","))
            return AppConfig(
                port = env["PORT"]?.toIntOrNull() ?: 8080,
                dbUrl = env["DB_URL"] ?: "jdbc:postgresql://localhost:5432/fireup",
                dbUser = env["DB_USER"] ?: "fireup",
                dbPassword = env["DB_PASSWORD"] ?: "fireup",
                env = AppEnv.parse(envStr),
                priceSync = PriceSyncConfig(
                    enabled = (env["PRICE_SYNC_ENABLED"] ?: props.getProperty("price.sync.enabled", "true"))
                        .toBooleanStrict(),
                    intervalHours = (env["PRICE_SYNC_INTERVAL_HOURS"]
                        ?: props.getProperty("price.sync.interval-hours", "1")).toLong(),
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
