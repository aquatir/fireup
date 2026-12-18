package com.fireup.persistence

import com.fireup.config.AppConfig
import com.zaxxer.hikari.HikariConfig
import com.zaxxer.hikari.HikariDataSource
import org.flywaydb.core.Flyway
import org.jdbi.v3.core.Jdbi
import org.jdbi.v3.core.kotlin.KotlinPlugin

class Database(
    val dataSource: HikariDataSource,
    val jdbi: Jdbi,
) : AutoCloseable {
    override fun close() {
        dataSource.close()
    }

    companion object {
        fun connectAndMigrate(config: AppConfig): Database {
            val hikariConfig = HikariConfig().apply {
                jdbcUrl = config.dbUrl
                username = config.dbUser
                password = config.dbPassword
                maximumPoolSize = 10
            }
            val dataSource = HikariDataSource(hikariConfig)
            try {
                Flyway.configure()
                    .dataSource(dataSource)
                    .locations("classpath:db/migration")
                    .load()
                    .migrate()

                val jdbi = Jdbi.create(dataSource).installPlugin(KotlinPlugin())
                return Database(dataSource, jdbi)
            } catch (e: Throwable) {
                try {
                    dataSource.close()
                } catch (_: Throwable) {
                }
                throw e
            }
        }
    }
}
