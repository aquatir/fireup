package com.fireup.domain.doc

import com.fasterxml.jackson.annotation.JsonProperty
import com.fasterxml.jackson.annotation.JsonSubTypes
import com.fasterxml.jackson.annotation.JsonTypeInfo
import com.fireup.domain.Currency
import java.math.BigDecimal
import java.time.LocalDate

data class Holding(
    val ticker: String,
    val shares: BigDecimal,
) {
    init {
        require(ticker.isNotBlank()) { "Holding ticker must not be blank" }
        require(shares >= BigDecimal.ZERO) { "Holding shares must be non-negative" }
    }
}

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
) : Account {
    init {
        require(name.isNotBlank()) { "Brokerage name must not be blank" }
        require(balance >= BigDecimal.ZERO) { "Brokerage balance must be non-negative" }
    }
}

data class FixedDeposit(
    override val name: String,
    val principal: BigDecimal,
    val annualRate: BigDecimal,
    val maturityDate: LocalDate? = null,
) : Account {
    init {
        require(name.isNotBlank()) { "FixedDeposit name must not be blank" }
        require(principal >= BigDecimal.ZERO) { "FixedDeposit principal must be non-negative" }
        require(annualRate.abs() <= BigDecimal.ONE) { "FixedDeposit annualRate must be between -1 and 1" }
    }
}

data class Cash(
    override val name: String,
    val balance: BigDecimal,
    val annualRate: BigDecimal? = null,
) : Account {
    init {
        require(name.isNotBlank()) { "Cash name must not be blank" }
        require(balance >= BigDecimal.ZERO) { "Cash balance must be non-negative" }
        require(annualRate == null || annualRate.abs() <= BigDecimal.ONE) {
            "Cash annualRate must be between -1 and 1"
        }
    }
}

data class Custom(
    override val name: String,
    val balance: BigDecimal,
    val annualRate: BigDecimal,
) : Account {
    init {
        require(name.isNotBlank()) { "Custom name must not be blank" }
        require(balance >= BigDecimal.ZERO) { "Custom balance must be non-negative" }
        require(annualRate.abs() <= BigDecimal.ONE) { "Custom annualRate must be between -1 and 1" }
    }
}

data class ReturnAssumptions(
    val brokerageAnnualReturn: BigDecimal,
    val fixedDepositAnnualReturn: BigDecimal,
    val cashAnnualReturn: BigDecimal,
) {
    init {
        require(brokerageAnnualReturn.abs() <= BigDecimal.ONE) {
            "brokerageAnnualReturn must be between -1 and 1"
        }
        require(fixedDepositAnnualReturn.abs() <= BigDecimal.ONE) {
            "fixedDepositAnnualReturn must be between -1 and 1"
        }
        require(cashAnnualReturn.abs() <= BigDecimal.ONE) {
            "cashAnnualReturn must be between -1 and 1"
        }
    }
}

enum class ReturnMode {
    @JsonProperty("30y")
    THIRTY_YEAR,

    @JsonProperty("10y")
    TEN_YEAR,

    @JsonProperty("allTime")
    ALL_TIME,

    @JsonProperty("custom")
    CUSTOM,
}

data class ExpectedReturnSetting(
    val mode: ReturnMode,
    val annualRate: BigDecimal? = null,
) {
    init {
        if (mode == ReturnMode.CUSTOM) {
            require(annualRate != null) { "annualRate is required when mode is custom" }
        }
        require(annualRate == null || annualRate.abs() <= BigDecimal.ONE) {
            "ExpectedReturnSetting annualRate must be between -1 and 1"
        }
    }
}

data class ProjectionSettings(
    val monthlyContribution: BigDecimal,
    val fiTarget: BigDecimal,
    val allocations: Map<String, Int> = emptyMap(),
    val expectedReturns: Map<String, ExpectedReturnSetting> = emptyMap(),
) {
    init {
        require(monthlyContribution >= BigDecimal.ZERO) {
            "monthlyContribution must be non-negative"
        }
        require(fiTarget >= BigDecimal.ZERO) { "fiTarget must be non-negative" }
        require(allocations.values.all { it in 0..100 }) {
            "allocations must be between 0 and 100"
        }
    }
}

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
) {
    init {
        require(schemaVersion >= 1) { "schemaVersion must be at least 1" }
    }
}
