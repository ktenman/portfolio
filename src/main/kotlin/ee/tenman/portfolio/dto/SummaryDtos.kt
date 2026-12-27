package ee.tenman.portfolio.dto

import ee.tenman.portfolio.service.calculation.xirr.CashFlow
import java.io.Serializable
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate

data class PortfolioSummaryDto(
  val date: LocalDate,
  val totalValue: BigDecimal,
  val xirrAnnualReturn: BigDecimal,
  val realizedProfit: BigDecimal,
  val unrealizedProfit: BigDecimal,
  val totalProfit: BigDecimal,
  val earningsPerDay: BigDecimal,
  val earningsPerMonth: BigDecimal,
  val totalProfitChange24h: BigDecimal? = null,
  val totalProfitChange24hPercent: BigDecimal? = null,
)

data class IntradaySummaryPointDto(
  val date: Instant,
  val totalValue: BigDecimal,
  val xirrAnnualReturn: BigDecimal,
  val totalProfit: BigDecimal,
  val earningsPerMonth: BigDecimal,
) : Serializable {
  companion object {
    private const val serialVersionUID: Long = 1L
  }
}

data class RangeChangeDto(
  val changeAmount: BigDecimal,
  val changePercent: BigDecimal,
  val addedAmount: BigDecimal,
  val openingProfit: BigDecimal,
)

data class CalculationResult(
  var cashFlows: List<CashFlow> = mutableListOf(),
  var median: Double = 0.0,
  var average: Double = 0.0,
) : Serializable {
  companion object {
    private const val serialVersionUID: Long = 1L
  }
}

data class BenchmarkPointDto(
  val date: LocalDate,
  val price: BigDecimal,
) : Serializable {
  companion object {
    private const val serialVersionUID: Long = 1L
  }
}
