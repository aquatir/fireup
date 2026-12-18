package com.fireup

import com.fireup.config.AppConfig
import com.fireup.config.PriceSyncConfig
import org.testcontainers.postgresql.PostgreSQLContainer

object TestPostgres {
    val container: PostgreSQLContainer = PostgreSQLContainer("postgres:17-alpine")
        .withDatabaseName("fireup_test")
        .withUsername("test")
        .withPassword("test")
        .apply { start() }

    fun appConfig(
        port: Int = 0,
        priceSync: PriceSyncConfig = PriceSyncConfig(enabled = false),
    ): AppConfig =
        AppConfig(
            port = port,
            dbUrl = container.jdbcUrl,
            dbUser = container.username,
            dbPassword = container.password,
            priceSync = priceSync,
        )
}
