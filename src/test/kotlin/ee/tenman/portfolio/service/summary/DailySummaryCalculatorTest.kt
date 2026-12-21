package ee.tenman.portfolio.service.summary

import ch.tutteli.atrium.api.fluent.en_GB.toEqualNumerically
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.model.metrics.PortfolioMetrics
import ee.tenman.portfolio.model.metrics.PreparedDay
import ee.tenman.portfolio.model.metrics.PreparedHolding
import ee.tenman.portfolio.service.calculation.InvestmentMetricsService
import ee.tenman.portfolio.service.calculation.XirrCalculationService
import ee.tenman.portfolio.testing.fixture.TransactionFixtures
import io.mockk.every
import io.mockk.mockk
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

class DailySummaryCalculatorTest {
  private val investmentMetricsService = mockk<InvestmentMetricsService>()
  private val xirrCalculationService = mockk<XirrCalculationService>(relaxed = true)
  private val calculator = DailySummaryCalculator(investmentMetricsService, xirrCalculationService)
  private val date = LocalDate.of(2026, 9, 13)
  private val holding = PreparedHolding(TransactionFixtures.createInstrument(), emptyList(), null, BigDecimal.ZERO, emptyList())
  private val day = PreparedDay(date, listOf(holding))

  @Test
  fun `compounds the xirr into one day of earnings on the total value`() {
    every { investmentMetricsService.valuePortfolio(any(), date, null) } returns PortfolioMetrics(totalValue = BigDecimal("1200"))
    every { xirrCalculationService.calculateAdjustedXirr(any(), date, any()) } returns 0.08

    val summary = calculator.calculateFromPrepared(day, null)

    expect(summary.earningsPerDay).toEqualNumerically(BigDecimal("0.2528760570"))
  }

  @Test
  fun `earns nothing when the xirr cannot be solved`() {
    every { investmentMetricsService.valuePortfolio(any(), date, null) } returns PortfolioMetrics(totalValue = BigDecimal("1200"))
    every { xirrCalculationService.calculateAdjustedXirr(any(), date, any()) } returns null

    val summary = calculator.calculateFromPrepared(day, null)

    expect(summary.earningsPerDay).toEqualNumerically(BigDecimal.ZERO)
  }
}
