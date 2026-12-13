package com.fireup

import com.fireup.config.AppConfig
import org.testcontainers.containers.PostgreSQLContainer

object TestPostgres {
    val container: PostgreSQLContainer<*> = PostgreSQLContainer("postgres:17-alpine")
        .withDatabaseName("fireup_test")
        .withUsername("test")
        .withPassword("test")
        .apply { start() }

    fun appConfig(port: Int = 0): AppConfig =
        AppConfig(
            port = port,
            dbUrl = container.jdbcUrl,
            dbUser = container.username,
            dbPassword = container.password,
        )
}
