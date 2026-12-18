package com.fireup.api

import com.fireup.IntegrationTestBase
import com.fireup.config.AppEnv
import com.fireup.domain.Currency
import com.fireup.domain.market.DailyPricePoint
import com.fireup.domain.market.PriceProvider
import com.fireup.persistence.StockPriceRepository
import org.assertj.core.api.Assertions.assertThat
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

class PriceApiProdIntegrationTest : IntegrationTestBase() {
    override val appEnv: AppEnv = AppEnv.PROD

    @Test
    fun `price and ticker read APIs are available in PROD mode`() {
        val repository = StockPriceRepository(app.database.jdbi)
        repository.seedTickers(listOf("VOO", "VTI"))
        repository.upsertPrices(
            listOf(
                DailyPricePoint(
                    ticker = "VOO",
                    priceDate = LocalDate.of(2026, 12, 11),
                    closePrice = BigDecimal("540.25"),
                    currency = Currency.USD,
                    provider = PriceProvider.YAHOO,
                ),
            ),
        )

        val tickersResponse = get("/api/tickers")
        assertThat(tickersResponse.statusCode()).isEqualTo(200)
        val tickers = mapper.readTree(tickersResponse.body()).get("tickers")
        assertThat(tickers).hasSize(2)
        assertThat(tickers.get(0).get("ticker").asText()).isEqualTo("VOO")
        assertThat(tickers.get(1).get("ticker").asText()).isEqualTo("VTI")
        assertThat(tickers.get(0).get("currency").asText()).isEqualTo("USD")

        val seriesResponse = get("/api/prices/VOO")
        assertThat(seriesResponse.statusCode()).isEqualTo(200)
        assertThat(mapper.readTree(seriesResponse.body()).get("prices")).hasSize(1)

        val latestResponse = get("/api/prices/VOO/latest")
        assertThat(latestResponse.statusCode()).isEqualTo(200)
        assertThat(latestResponse.body()).contains("540.25")

        // Weekend/holiday fallback: asking for Monday resolves to Friday's close.
        val onDateResponse = get("/api/prices/VOO/on/2026-12-14")
        assertThat(onDateResponse.statusCode()).isEqualTo(200)
        val onDateJson = mapper.readTree(onDateResponse.body())
        assertThat(onDateJson.get("priceDate").asText()).isEqualTo("2026-12-11")
        assertThat(BigDecimal(onDateJson.get("closePrice").asText()))
            .isEqualByComparingTo(BigDecimal("540.25"))
        assertThat(onDateJson.get("provider").asText()).isEqualTo("yahoo")

        val invalidDateResponse = get("/api/prices/VOO/on/not-a-date")
        assertThat(invalidDateResponse.statusCode()).isEqualTo(400)

        val missingResponse = get("/api/prices/UNKNOWN/on/2026-12-15")
        assertThat(missingResponse.statusCode()).isEqualTo(404)

        val beforeFirstPrice = get("/api/prices/VOO/on/2026-12-10")
        assertThat(beforeFirstPrice.statusCode()).isEqualTo(404)
    }
}
