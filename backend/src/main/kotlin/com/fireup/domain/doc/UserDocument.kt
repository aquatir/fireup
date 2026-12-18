package com.fireup.domain.doc

import com.fasterxml.jackson.annotation.JsonSubTypes
import com.fasterxml.jackson.annotation.JsonTypeInfo
import com.fireup.domain.Currency
import java.math.BigDecimal
import java.time.LocalDate

data class Holding(
    val ticker: String,
    val shares: BigDecimal,
)

@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, property = "type")
@JsonSubTypes(
    JsonSubTypes.Type(value = Brokerage::class, name = "Brokerage"),
    JsonSubTypes.Type(value = FixedDeposit::class, name = "FixedDeposit"),
    JsonSubTypes.Type(value = Cash::class, name = "Cash"),
    JsonSubTypes.Type(value = Custom::class, name = "Custom"),
)
sealed interface Account {
    val name: String
}

data class Brokerage(
    override val name: String,
    val balance: BigDecimal,
    val holdings: List<Holding> = emptyList(),
) : Account

data class FixedDeposit(
    override val name: String,
    val principal: BigDecimal,
    val annualRate: BigDecimal,
    val maturityDate: LocalDate? = null,
) : Account

data class Cash(
    override val name: String,
    val balance: BigDecimal,
    val annualRate: BigDecimal? = null,
) : Account

data class Custom(
    override val name: String,
    val balance: BigDecimal,
    val annualRate: BigDecimal,
) : Account

data class ReturnAssumptions(
    val brokerageAnnualReturn: BigDecimal,
    val fixedDepositAnnualReturn: BigDecimal,
    val cashAnnualReturn: BigDecimal,
)

data class ProjectionSettings(
    val monthlyContribution: BigDecimal,
    val fiTarget: BigDecimal,
    val allocations: Map<String, Int> = emptyMap(),
)

data class PortfolioSnapshot(
    val date: LocalDate,
    val accounts: List<Account>,
)

data class UserDocument(
    val schemaVersion: Int,
    val currency: Currency,
    val assumptions: ReturnAssumptions,
    val snapshots: List<PortfolioSnapshot>,
    val projectionSettings: ProjectionSettings? = null,
)
