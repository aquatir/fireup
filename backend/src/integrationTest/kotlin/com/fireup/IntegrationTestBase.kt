package com.fireup

import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import com.fireup.config.AppEnv
import com.fireup.config.PriceSyncConfig
import com.github.tomakehurst.wiremock.WireMockServer
import com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig
import org.junit.jupiter.api.AfterAll
import org.junit.jupiter.api.BeforeAll
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Tag
import org.junit.jupiter.api.TestInstance
import java.net.URI
import java.net.http.HttpClient
import java.net.http.HttpRequest
import java.net.http.HttpResponse

@Tag("integration")
@TestInstance(TestInstance.Lifecycle.PER_CLASS)
abstract class IntegrationTestBase {
    protected open val appEnv: AppEnv = AppEnv.DEV

    protected lateinit var app: App
    protected lateinit var wireMock: WireMockServer
    protected val http: HttpClient = HttpClient.newHttpClient()
    protected val mapper: ObjectMapper = jacksonObjectMapper()

    @BeforeAll
    fun startServices() {
        wireMock = WireMockServer(wireMockConfig().dynamicPort())
        wireMock.start()
        app = App.start(
            TestPostgres.appConfig(
                env = appEnv,
                priceSync = PriceSyncConfig(
                    enabled = false,
                    yahooBaseUrl = wireMock.baseUrl(),
                    stooqBaseUrl = wireMock.baseUrl(),
                ),
            ),
        )
    }

    @AfterAll
    fun stopServices() {
        if (::app.isInitialized) {
            app.close()
        }
        if (::wireMock.isInitialized) {
            wireMock.stop()
        }
    }

    @BeforeEach
    fun cleanState() {
        wireMock.resetAll()
        app.database.jdbi.useHandle<Exception> { handle ->
            handle.execute("TRUNCATE TABLE user_documents, daily_stock_prices, tracked_tickers CASCADE")
        }
    }

    protected fun get(path: String): HttpResponse<String> =
        send(HttpRequest.newBuilder(uri(path)).GET().build())

    private fun uri(path: String): URI = URI.create("http://localhost:${app.port()}$path")

    private fun send(request: HttpRequest): HttpResponse<String> =
        http.send(request, HttpResponse.BodyHandlers.ofString())
}
