package ee.tenman.portfolio.service.summary

import ee.tenman.portfolio.common.percentOf
import ee.tenman.portfolio.domain.PortfolioDailySummary
import ee.tenman.portfolio.domain.PortfolioIntradaySummary
import ee.tenman.portfolio.dto.IntradaySummaryPointDto
import ee.tenman.portfolio.dto.PortfolioSummaryDto
import ee.tenman.portfolio.model.FinancialConstants.CALCULATION_SCALE
import java.math.BigDecimal
import java.time.Instant

private val DAYS_PER_MONTH = BigDecimal(365.25 / 12)

fun PortfolioDailySummary.toSummaryDto(previous: PortfolioDailySummary? = null) =
  PortfolioSummaryDto(
    date = entryDate,
    totalValue = totalValue,
    xirrAnnualReturn = xirrAnnualReturn,
    realizedProfit = realizedProfit,
    unrealizedProfit = unrealizedProfit,
    totalProfit = totalProfit,
    earningsPerDay = earningsPerDay,
    earningsPerMonth = earningsPerDay.multiply(DAYS_PER_MONTH),
    totalProfitChange24h = previous?.let { totalProfit.subtract(it.totalProfit) },
    totalProfitChange24hPercent = previous?.let { dayPercent(it) },
  )

private fun PortfolioDailySummary.dayPercent(previous: PortfolioDailySummary): BigDecimal? {
  val change = totalProfit.subtract(previous.totalProfit)
  val base = previous.totalValue.max(totalValue.subtract(change))
  if (base <= BigDecimal.ZERO) return null
  return change.percentOf(base, CALCULATION_SCALE)
}

fun PortfolioIntradaySummary.toIntradayPointDto() =
  IntradaySummaryPointDto(
    date = capturedAt,
    totalValue = totalValue,
    xirrAnnualReturn = xirrAnnualReturn,
    totalProfit = totalProfit,
    earningsPerMonth = earningsPerDay.multiply(DAYS_PER_MONTH),
  )

fun PortfolioDailySummary.toIntradayPointDto(capturedAt: Instant) =
  IntradaySummaryPointDto(
    date = capturedAt,
    totalValue = totalValue,
    xirrAnnualReturn = xirrAnnualReturn,
    totalProfit = totalProfit,
    earningsPerMonth = earningsPerDay.multiply(DAYS_PER_MONTH),
  )
