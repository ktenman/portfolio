package ee.tenman.portfolio.service.summary

import ee.tenman.portfolio.domain.PortfolioDailySummary
import ee.tenman.portfolio.domain.PortfolioTransaction
import ee.tenman.portfolio.model.metrics.PortfolioMetrics
import ee.tenman.portfolio.model.metrics.PreparedDay
import ee.tenman.portfolio.model.metrics.PreparedHolding
import ee.tenman.portfolio.service.calculation.InvestmentMath
import ee.tenman.portfolio.service.calculation.InvestmentMetricsService
import ee.tenman.portfolio.service.calculation.XirrCalculationService
import ee.tenman.portfolio.service.pricing.PriceLookup
import org.springframework.stereotype.Component
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.LocalDate

@Component
class DailySummaryCalculator(
  private val investmentMetricsService: InvestmentMetricsService,
  private val xirrCalculationService: XirrCalculationService,
) {
  fun calculateFromTransactions(
    transactions: List<PortfolioTransaction>,
    date: LocalDate,
    priceLookup: PriceLookup? = null,
  ): PortfolioDailySummary = calculateFromPrepared(PreparedDay(date, prepareHoldings(transactions)), priceLookup)

  fun holdingsByPrefix(sortedTransactions: List<PortfolioTransaction>): (List<PortfolioTransaction>) -> List<PreparedHolding> {
    val prepared =
      object : LinkedHashMap<Int, List<PreparedHolding>>(RECENT_PREFIXES * 2, LOAD_FACTOR, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<Int, List<PreparedHolding>>): Boolean = size > RECENT_PREFIXES
      }
    val prefixes =
      sortedTransactions.groupBy { it.instrument }.mapValues { (instrument, history) ->
        investmentMetricsService.prepareHoldingPrefixes(instrument, history)
      }
    return { prefix ->
      prepared.getOrPut(prefix.size) {
        prefix.groupingBy { it.instrument }.eachCount().map { (instrument, count) -> prefixes.getValue(instrument)[count - 1] }
      }
    }
  }

  fun calculateFromPrepared(
    day: PreparedDay,
    priceLookup: PriceLookup?,
  ): PortfolioDailySummary {
    if (day.holdings.isEmpty()) return createEmptySummary(day.date)
    val metrics = investmentMetricsService.valuePortfolio(day.holdings, day.date, priceLookup)
    return buildSummary(day, metrics)
  }

  fun shouldReuseYesterday(
    yesterdaySummary: PortfolioDailySummary,
    todaySummary: PortfolioDailySummary,
  ): Boolean = yesterdaySummary.totalValue.compareTo(todaySummary.totalValue) == 0

  fun createEmptySummary(date: LocalDate): PortfolioDailySummary =
    PortfolioDailySummary(
      entryDate = date,
      totalValue = BigDecimal.ZERO,
      xirrAnnualReturn = BigDecimal.ZERO,
      realizedProfit = BigDecimal.ZERO,
      unrealizedProfit = BigDecimal.ZERO,
      totalProfit = BigDecimal.ZERO,
      earningsPerDay = BigDecimal.ZERO,
    )

  private fun prepareHoldings(transactions: List<PortfolioTransaction>): List<PreparedHolding> =
    investmentMetricsService.prepareHoldings(transactions.groupBy { it.instrument })

  private fun buildSummary(
    day: PreparedDay,
    metrics: PortfolioMetrics,
  ): PortfolioDailySummary {
    val date = day.date
    val xirr = xirrCalculationService.calculateAdjustedXirr(metrics.xirrCashFlows, date, day::xirrSchedule)
    val xirrBigDecimal = (xirr?.let { BigDecimal(it) } ?: BigDecimal.ZERO).setScale(CALCULATION_SCALE, RoundingMode.HALF_UP)
    val totalValue = metrics.totalValue.setScale(CALCULATION_SCALE, RoundingMode.HALF_UP)
    return PortfolioDailySummary(
      entryDate = date,
      totalValue = totalValue,
      xirrAnnualReturn = xirrBigDecimal,
      realizedProfit = metrics.realizedProfit.setScale(CALCULATION_SCALE, RoundingMode.HALF_UP),
      unrealizedProfit = metrics.unrealizedProfit.setScale(CALCULATION_SCALE, RoundingMode.HALF_UP),
      totalProfit = metrics.totalProfit.setScale(CALCULATION_SCALE, RoundingMode.HALF_UP),
      earningsPerDay = InvestmentMath.earnings(totalValue, xirrBigDecimal, DAYS_PER_YEAR).setScale(CALCULATION_SCALE, RoundingMode.HALF_UP),
    )
  }

  companion object {
    private const val DAYS_PER_YEAR = 365.25
    private const val CALCULATION_SCALE = 10
    private const val RECENT_PREFIXES = 2
    private const val LOAD_FACTOR = 0.75f
  }
}
