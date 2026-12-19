package com.fireup.domain.doc

import com.fireup.domain.Currency
import com.fasterxml.jackson.annotation.JsonFormat
import com.fasterxml.jackson.annotation.JsonInclude
import com.fasterxml.jackson.databind.ObjectMapper
import com.fasterxml.jackson.datatype.jsr310.JavaTimeModule
import com.fasterxml.jackson.module.kotlin.jacksonObjectMapper
import org.assertj.core.api.Assertions.assertThat
import org.assertj.core.api.Assertions.assertThatThrownBy
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.nio.file.Files
import java.nio.file.Path
import java.time.LocalDate

class UserDocumentFixtureContractTest {
    private val objectMapper: ObjectMapper = jacksonObjectMapper().registerModule(JavaTimeModule())

    @Test
    fun `shared fixture deserializes into the Kotlin document model`() {
        val document = objectMapper.readValue(fixtureJson(), UserDocument::class.java)

        assertThat(document.schemaVersion).isEqualTo(1)
        assertThat(document.currency).isEqualTo(Currency.USD)
        assertThat(document.snapshots).hasSize(3)

        assertThat(document.snapshots.map { it.date }).containsExactly(
            LocalDate.of(2024, 6, 1),
            LocalDate.of(2025, 6, 1),
            LocalDate.of(2026, 12, 15),
        )

        val latest = document.snapshots.last()
        val brokerage = latest.accounts.filterIsInstance<Brokerage>().single()
        assertThat(brokerage.name).isEqualTo("Vanguard Brokerage")
        assertThat(brokerage.balance).isEqualByComparingTo(BigDecimal("84500.00"))
        assertThat(brokerage.holdings).hasSize(2)
        assertThat(brokerage.holdings[0].ticker).isEqualTo("VOO")
        assertThat(brokerage.holdings[0].shares).isEqualByComparingTo(BigDecimal("120"))

        val fixedDeposit = latest.accounts.filterIsInstance<FixedDeposit>().single()
        assertThat(fixedDeposit.principal).isEqualByComparingTo(BigDecimal("30000.00"))
        assertThat(fixedDeposit.annualRate).isEqualByComparingTo(BigDecimal("0.0475"))
        assertThat(fixedDeposit.maturityDate).isEqualTo(LocalDate.of(2027, 6, 15))

        val cash = latest.accounts.filterIsInstance<Cash>().single()
        assertThat(cash.name).isEqualTo("Emergency Reserve")
        assertThat(cash.balance).isEqualByComparingTo(BigDecimal("10500.00"))

        assertThat(document.assumptions.brokerageAnnualReturn).isEqualByComparingTo(BigDecimal("0.07"))
        assertThat(document.assumptions.fixedDepositAnnualReturn).isEqualByComparingTo(BigDecimal("0.0475"))
        assertThat(document.assumptions.cashAnnualReturn).isEqualByComparingTo(BigDecimal("0.01"))

        val settings = document.projectionSettings
        assertThat(settings).isNotNull
        assertThat(settings!!.monthlyContribution).isEqualByComparingTo(BigDecimal("2500.00"))
        assertThat(settings.fiTarget).isEqualByComparingTo(BigDecimal("1500000.00"))
        assertThat(settings.allocations).containsExactlyInAnyOrderEntriesOf(
            mapOf(
                "brokerage:VOO" to 40,
                "brokerage:VXUS" to 30,
                "fixedDeposit" to 20,
                "cash" to 10,
            ),
        )
        assertThat(settings.expectedReturns).containsExactlyInAnyOrderEntriesOf(
            mapOf(
                "brokerage:VOO" to ExpectedReturnSetting(mode = ReturnMode.THIRTY_YEAR, annualRate = null),
                "brokerage:VXUS" to ExpectedReturnSetting(
                    mode = ReturnMode.CUSTOM,
                    annualRate = BigDecimal("0.065"),
                ),
            ),
        )
    }

    @Test
    fun `expectedReturns defaults to empty and validates custom settings`() {
        val json = """
            {
              "schemaVersion": 1,
              "currency": "USD",
              "assumptions": {
                "brokerageAnnualReturn": "0.07",
                "fixedDepositAnnualReturn": "0.0475",
                "cashAnnualReturn": "0.01"
              },
              "snapshots": [],
              "projectionSettings": {
                "monthlyContribution": "1000.00",
                "fiTarget": "1000000.00"
              }
            }
        """.trimIndent()

        val document = objectMapper.readValue(json, UserDocument::class.java)
        assertThat(document.projectionSettings!!.expectedReturns).isEmpty()

        val documentWithReturns = document.copy(
            projectionSettings = ProjectionSettings(
                monthlyContribution = BigDecimal("1000.00"),
                fiTarget = BigDecimal("1000000.00"),
                expectedReturns = mapOf(
                    "brokerage:VOO" to ExpectedReturnSetting(ReturnMode.THIRTY_YEAR),
                    "custom:Private Equity" to ExpectedReturnSetting(
                        ReturnMode.CUSTOM,
                        BigDecimal("0.12"),
                    ),
                ),
            ),
        )
        val tree = objectMapper.readTree(objectMapper.writeValueAsString(documentWithReturns))
        val returnsNode = tree.path("projectionSettings").path("expectedReturns")
        assertThat(returnsNode.path("brokerage:VOO").path("mode").asText()).isEqualTo("30y")
        assertThat(returnsNode.path("custom:Private Equity").path("mode").asText()).isEqualTo("custom")
        assertThat(returnsNode.path("custom:Private Equity").path("annualRate").decimalValue())
            .isEqualByComparingTo(BigDecimal("0.12"))
        val roundTrip = objectMapper.readValue(
            objectMapper.writeValueAsString(documentWithReturns),
            UserDocument::class.java,
        )
        assertThat(roundTrip).isEqualTo(documentWithReturns)

        assertThatThrownBy {
            ExpectedReturnSetting(mode = ReturnMode.CUSTOM, annualRate = null)
        }.isInstanceOf(IllegalArgumentException::class.java)
        val highReturn = ExpectedReturnSetting(mode = ReturnMode.CUSTOM, annualRate = BigDecimal("1.5"))
        assertThat(highReturn.annualRate).isEqualByComparingTo(BigDecimal("1.5"))
        val maxReturn = ExpectedReturnSetting(mode = ReturnMode.CUSTOM, annualRate = BigDecimal("100"))
        assertThat(maxReturn.annualRate).isEqualByComparingTo(BigDecimal("100"))
        assertThatThrownBy {
            ExpectedReturnSetting(mode = ReturnMode.CUSTOM, annualRate = BigDecimal("-1.01"))
        }.isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy {
            ExpectedReturnSetting(mode = ReturnMode.CUSTOM, annualRate = BigDecimal("100.01"))
        }.isInstanceOf(IllegalArgumentException::class.java)
    }

    @Test
    fun `extended account types and optional fields round-trip through Jackson`() {
        val json = """
            {
              "schemaVersion": 1,
              "currency": "USD",
              "assumptions": {
                "brokerageAnnualReturn": "0.07",
                "fixedDepositAnnualReturn": "0.0475",
                "cashAnnualReturn": "0.01"
              },
              "snapshots": [
                {
                  "date": "2026-12-15",
                  "accounts": [
                    {
                      "type": "FixedDeposit",
                      "name": "Permanent Deposit",
                      "principal": "10000.00",
                      "annualRate": "0.04"
                    },
                    {
                      "type": "Cash",
                      "name": "High Yield Cash",
                      "balance": "5000.00",
                      "annualRate": "0.035"
                    },
                    {
                      "type": "Cash",
                      "name": "Plain Cash",
                      "balance": "1000.00"
                    },
                    {
                      "type": "Custom",
                      "name": "Private Equity",
                      "balance": "15000.00",
                      "annualRate": "0.09"
                    }
                  ]
                }
              ]
            }
        """.trimIndent()

        val document = objectMapper.readValue(json, UserDocument::class.java)
        val accounts = document.snapshots.single().accounts

        val deposit = accounts.filterIsInstance<FixedDeposit>().single()
        assertThat(deposit.maturityDate).isNull()

        val cashAccounts = accounts.filterIsInstance<Cash>()
        assertThat(cashAccounts.map { it.annualRate })
            .containsExactly(BigDecimal("0.035"), null)

        val custom = accounts.filterIsInstance<Custom>().single()
        assertThat(custom.name).isEqualTo("Private Equity")
        assertThat(custom.balance).isEqualByComparingTo(BigDecimal("15000.00"))
        assertThat(custom.annualRate).isEqualByComparingTo(BigDecimal("0.09"))

        val roundTrip = objectMapper.readValue(
            objectMapper.writeValueAsString(document),
            UserDocument::class.java,
        )
        assertThat(roundTrip).isEqualTo(document)
    }

    @Test
    fun `NON_NULL serialization omits absent optional fields`() {
        val nonNullMapper = jacksonObjectMapper()
            .registerModule(JavaTimeModule())
            .setDefaultPropertyInclusion(JsonInclude.Include.NON_NULL)
        val document = UserDocument(
            schemaVersion = 1,
            currency = Currency.USD,
            assumptions = ReturnAssumptions(
                brokerageAnnualReturn = BigDecimal("0.07"),
                fixedDepositAnnualReturn = BigDecimal("0.0475"),
                cashAnnualReturn = BigDecimal("0.01"),
            ),
            snapshots = listOf(
                PortfolioSnapshot(
                    date = LocalDate.of(2026, 12, 15),
                    accounts = listOf(
                        Cash(name = "Cash", balance = BigDecimal("1000.00")),
                        FixedDeposit(
                            name = "CD",
                            principal = BigDecimal("500.00"),
                            annualRate = BigDecimal("0.04"),
                        ),
                    ),
                ),
            ),
            projectionSettings = null,
        )

        val tree = nonNullMapper.readTree(nonNullMapper.writeValueAsString(document))
        val accounts = tree.path("snapshots").get(0).path("accounts")

        assertThat(tree.has("projectionSettings")).isFalse()
        assertThat(accounts.get(0).has("annualRate")).isFalse()
        assertThat(accounts.get(1).has("maturityDate")).isFalse()
    }

    @Test
    fun `configured ObjectMapper serializes BigDecimal values as JSON strings`() {
        val stringDecimalMapper = jacksonObjectMapper()
            .registerModule(JavaTimeModule())
            .setDefaultPropertyInclusion(JsonInclude.Include.NON_NULL)
            .apply {
                configOverride(BigDecimal::class.java).format =
                    JsonFormat.Value.forShape(JsonFormat.Shape.STRING)
            }
        val document = UserDocument(
            schemaVersion = 1,
            currency = Currency.USD,
            assumptions = ReturnAssumptions(
                brokerageAnnualReturn = BigDecimal("0.07"),
                fixedDepositAnnualReturn = BigDecimal("0.0475"),
                cashAnnualReturn = BigDecimal("0.01"),
            ),
            snapshots = listOf(
                PortfolioSnapshot(
                    date = LocalDate.of(2026, 12, 15),
                    accounts = listOf(
                        Brokerage(
                            name = "Brokerage",
                            balance = BigDecimal("84500.00"),
                            holdings = listOf(Holding(ticker = "VOO", shares = BigDecimal("120"))),
                        ),
                        FixedDeposit(
                            name = "CD",
                            principal = BigDecimal("30000.00"),
                            annualRate = BigDecimal("0.0475"),
                        ),
                        Cash(
                            name = "Cash",
                            balance = BigDecimal("10000.00"),
                            annualRate = BigDecimal("0.01"),
                        ),
                    ),
                ),
            ),
            projectionSettings = ProjectionSettings(
                monthlyContribution = BigDecimal("2500.00"),
                fiTarget = BigDecimal("1500000.00"),
                allocations = mapOf("cash" to 100),
            ),
        )

        val tree = stringDecimalMapper.readTree(stringDecimalMapper.writeValueAsString(document))
        val snapshot = tree.path("snapshots").get(0)
        val accounts = snapshot.path("accounts")
        val brokerage = accounts.get(0)
        val fixedDeposit = accounts.get(1)
        val cash = accounts.get(2)
        val settings = tree.path("projectionSettings")

        assertThat(brokerage.path("balance").isTextual).isTrue()
        assertThat(brokerage.path("holdings").get(0).path("shares").isTextual).isTrue()
        assertThat(fixedDeposit.path("principal").isTextual).isTrue()
        assertThat(fixedDeposit.path("annualRate").isTextual).isTrue()
        assertThat(cash.path("balance").isTextual).isTrue()
        assertThat(cash.path("annualRate").isTextual).isTrue()
        assertThat(tree.path("assumptions").path("brokerageAnnualReturn").isTextual).isTrue()
        assertThat(tree.path("assumptions").path("fixedDepositAnnualReturn").isTextual).isTrue()
        assertThat(tree.path("assumptions").path("cashAnnualReturn").isTextual).isTrue()
        assertThat(settings.path("monthlyContribution").isTextual).isTrue()
        assertThat(settings.path("fiTarget").isTextual).isTrue()
    }

    @Test
    fun `domain invariants reject invalid values matching the frontend schema`() {
        assertThatThrownBy { Holding(ticker = " ", shares = BigDecimal.ONE) }
            .isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { Holding(ticker = "VOO", shares = BigDecimal("-1")) }
            .isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { Brokerage(name = "", balance = BigDecimal.ZERO) }
            .isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy { Brokerage(name = "Brokerage", balance = BigDecimal("-0.01")) }
            .isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy {
            FixedDeposit(name = "CD", principal = BigDecimal.ZERO, annualRate = BigDecimal("100.1"))
        }.isInstanceOf(IllegalArgumentException::class.java)
        FixedDeposit(name = "CD", principal = BigDecimal.ZERO, annualRate = BigDecimal("1.5"))
        assertThatThrownBy { Cash(name = "Cash", balance = BigDecimal.ZERO, annualRate = BigDecimal("-1.1")) }
            .isInstanceOf(IllegalArgumentException::class.java)
        Cash(name = "Cash", balance = BigDecimal.ZERO, annualRate = BigDecimal("1.5"))
        assertThatThrownBy {
            Custom(name = "Custom", balance = BigDecimal.ZERO, annualRate = BigDecimal("-1.1"))
        }.isInstanceOf(IllegalArgumentException::class.java)
        Custom(name = "Custom", balance = BigDecimal.ZERO, annualRate = BigDecimal("1.5"))
        assertThatThrownBy {
            ReturnAssumptions(
                brokerageAnnualReturn = BigDecimal("100.1"),
                fixedDepositAnnualReturn = BigDecimal("0.04"),
                cashAnnualReturn = BigDecimal("0.01"),
            )
        }.isInstanceOf(IllegalArgumentException::class.java)
        ReturnAssumptions(
            brokerageAnnualReturn = BigDecimal("1.5"),
            fixedDepositAnnualReturn = BigDecimal("0.04"),
            cashAnnualReturn = BigDecimal("0.01"),
        )
        assertThatThrownBy {
            ProjectionSettings(
                monthlyContribution = BigDecimal.ZERO,
                fiTarget = BigDecimal.ZERO,
                allocations = mapOf("cash" to 101),
            )
        }.isInstanceOf(IllegalArgumentException::class.java)
        assertThatThrownBy {
            UserDocument(
                schemaVersion = 0,
                currency = Currency.USD,
                assumptions = ReturnAssumptions(
                    brokerageAnnualReturn = BigDecimal("0.07"),
                    fixedDepositAnnualReturn = BigDecimal("0.04"),
                    cashAnnualReturn = BigDecimal("0.01"),
                ),
                snapshots = emptyList(),
            )
        }.isInstanceOf(IllegalArgumentException::class.java)
    }

    private fun fixtureJson(): String = Files.readString(fixturePath)

    companion object {
        val fixturePath: Path =
            Path.of(System.getProperty("user.dir")).resolve("../fixtures/sample-user-document.json").normalize()
    }
}
