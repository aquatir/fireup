package com.fireup

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

@Tag("integration")
abstract class IntegrationTestBase {
    companion object {
        @JvmStatic
        protected lateinit var app: App

        @BeforeAll
        @JvmStatic
        fun startApp() {
            app = App.start(TestPostgres.appConfig())
        }

        @AfterAll
        @JvmStatic
        fun stopApp() {
            app.close()
        }
    }

    protected val http: HttpClient = HttpClient.newHttpClient()
    protected val mapper: ObjectMapper = jacksonObjectMapper()

    @BeforeEach
    fun cleanDatabase() {
        app.database.jdbi.useHandle<Exception> { handle ->
            handle.execute("TRUNCATE TABLE user_documents CASCADE")
        }
    }

    protected fun get(path: String): HttpResponse<String> =
        send(HttpRequest.newBuilder(uri(path)).GET().build())

    protected fun post(path: String, jsonBody: String): HttpResponse<String> =
        send(
            HttpRequest.newBuilder(uri(path))
                .header("Content-Type", "application/json")
                .POST(HttpRequest.BodyPublishers.ofString(jsonBody))
                .build(),
        )

    protected fun put(path: String, jsonBody: String): HttpResponse<String> =
        send(
            HttpRequest.newBuilder(uri(path))
                .header("Content-Type", "application/json")
                .PUT(HttpRequest.BodyPublishers.ofString(jsonBody))
                .build(),
        )

    private fun uri(path: String): URI = URI.create("http://localhost:${app.port()}$path")

    private fun send(request: HttpRequest): HttpResponse<String> =
        http.send(request, HttpResponse.BodyHandlers.ofString())
}
