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
    fun `fromEnv falls back to default port when PORT is not a valid integer`() {
        val config = AppConfig.fromEnv(mapOf("PORT" to "not-a-port"))

        assertThat(config.port).isEqualTo(8080)
    }
}
