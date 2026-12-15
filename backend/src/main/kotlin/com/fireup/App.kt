package com.fireup

import com.fasterxml.jackson.databind.SerializationFeature
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.fireup.api.ApiRoutes
import com.fireup.application.UserDocumentService
import com.fireup.config.AppConfig
import com.fireup.persistence.Database
import com.fireup.persistence.UserDocumentRepository
import io.javalin.Javalin
import io.javalin.json.JavalinJackson

class App private constructor(
    val javalin: Javalin,
    val database: Database,
) : AutoCloseable {
    fun port(): Int = javalin.port()

    override fun close() {
        javalin.stop()
        database.close()
    }

    companion object {
        fun start(config: AppConfig): App {
            val database = Database.connectAndMigrate(config)

            val objectMapper = jacksonObjectMapper()
                .registerModule(JavaTimeModule())
                .disable(SerializationFeature.WRITE_DATES_AS_TIMESTAMPS)

            val repository = UserDocumentRepository(database.jdbi)
            val userDocumentService = UserDocumentService(repository, objectMapper)
            val routes = ApiRoutes(userDocumentService)

            val javalin = Javalin.create { javalinConfig ->
                javalinConfig.concurrency.useVirtualThreads = true
                javalinConfig.jsonMapper(JavalinJackson(objectMapper))
                routes.register(javalinConfig.routes)
            }
            javalin.start(config.port)

            return App(javalin, database)
        }
    }
}
