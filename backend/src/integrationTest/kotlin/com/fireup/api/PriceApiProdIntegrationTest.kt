package com.fireup.api

import com.fireup.IntegrationTestBase
import com.fireup.config.AppEnv
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test

class PriceApiProdIntegrationTest : IntegrationTestBase() {
    override val appEnv: AppEnv = AppEnv.PROD

    @Test
    fun `price read API is not registered in PROD mode`() {
        assertThat(get("/api/prices/VOO").statusCode()).isEqualTo(404)
        assertThat(get("/api/prices/VOO/latest").statusCode()).isEqualTo(404)
        assertThat(get("/api/user-documents").statusCode()).isEqualTo(200)
    }
}
