package com.fireup.config

import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class AppConfigTest {
    @Test
    fun `fromEnv uses default values when env is empty`() {
        val config = AppConfig.fromEnv(emptyMap())

        assertThat(config.port).isEqualTo(8080)
        assertThat(config.dbUrl).isEqualTo("jdbc:postgresql://localhost:5432/fireup")
        assertThat(config.dbUser).isEqualTo("fireup")
        assertThat(config.dbPassword).isEqualTo("fireup")
        assertThat(config.priceSync.enabled).isTrue()
        assertThat(config.priceSync.intervalHours).isEqualTo(1L)
        assertThat(config.priceSync.trackedTickers)
            .containsExactly("SPY", "VOO", "VTI", "VXUS", "QQQ", "QQQM", "SCHD", "SPMO")
        assertThat(config.priceSync.yahooBaseUrl).isEqualTo("https://query1.finance.yahoo.com")
        assertThat(config.priceSync.stooqBaseUrl).isEqualTo("https://stooq.com")
    }

    @Test
    fun `fromEnv reads PORT, DB_URL, DB_USER, and DB_PASSWORD from env`() {
        val config = AppConfig.fromEnv(
            mapOf(
                "PORT" to "9090",
                "DB_URL" to "jdbc:postgresql://db:5432/custom",
                "DB_USER" to "custom_user",
                "DB_PASSWORD" to "custom_pass",
            ),
        )

        assertThat(config.port).isEqualTo(9090)
        assertThat(config.dbUrl).isEqualTo("jdbc:postgresql://db:5432/custom")
        assertThat(config.dbUser).isEqualTo("custom_user")
        assertThat(config.dbPassword).isEqualTo("custom_pass")
    }

    @Test
    fun `fromEnv accepts port zero`() {
        val config = AppConfig.fromEnv(mapOf("PORT" to "0"))

        assertThat(config.port).isEqualTo(0)
    }

    @Test
    fun `fromEnv rejects invalid PORT values`() {
        for (rawPort in listOf("not-a-port", "-1", "70000")) {
            val threw = runCatching {
                AppConfig.fromEnv(mapOf("PORT" to rawPort))
            }

            assertThat(threw.exceptionOrNull())
                .isInstanceOf(IllegalArgumentException::class.java)
                .hasMessageContaining("PORT")
        }
    }

    @Test
    fun `fromEnv reads price sync and provider overrides from env`() {
        val config = AppConfig.fromEnv(
            mapOf(
                "PRICE_SYNC_ENABLED" to "false",
                "PRICE_SYNC_INTERVAL_HOURS" to "6",
                "TRACKED_TICKERS" to " voo, aapl ,voo ",
                "YAHOO_BASE_URL" to "http://localhost:1234/",
                "STOOQ_BASE_URL" to "http://localhost:5678/",
            ),
        )

        assertThat(config.priceSync.enabled).isFalse()
        assertThat(config.priceSync.intervalHours).isEqualTo(6L)
        assertThat(config.priceSync.trackedTickers).containsExactly("VOO", "AAPL")
        assertThat(config.priceSync.yahooBaseUrl).isEqualTo("http://localhost:1234")
        assertThat(config.priceSync.stooqBaseUrl).isEqualTo("http://localhost:5678")
    }

    @Test
    fun `fromEnv rejects invalid PRICE_SYNC_ENABLED values`() {
        val threw = runCatching {
            AppConfig.fromEnv(mapOf("PRICE_SYNC_ENABLED" to "yes"))
        }

        assertThat(threw.exceptionOrNull())
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("PRICE_SYNC_ENABLED")
    }

    @Test
    fun `fromEnv rejects non-numeric PRICE_SYNC_INTERVAL_HOURS values`() {
        val threw = runCatching {
            AppConfig.fromEnv(mapOf("PRICE_SYNC_INTERVAL_HOURS" to "abc"))
        }

        assertThat(threw.exceptionOrNull())
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("PRICE_SYNC_INTERVAL_HOURS")
    }

    @Test
    fun `fromEnv rejects non-positive PRICE_SYNC_INTERVAL_HOURS values`() {
        val threw = runCatching {
            AppConfig.fromEnv(mapOf("PRICE_SYNC_INTERVAL_HOURS" to "0"))
        }

        assertThat(threw.exceptionOrNull())
            .isInstanceOf(IllegalArgumentException::class.java)
            .hasMessageContaining("priceSync.intervalHours")
    }
}
