package ee.tenman.portfolio.service.summary

import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.domain.Platform
import ee.tenman.portfolio.domain.PortfolioDailySummary
import io.mockk.every
import io.mockk.mockk
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

class PortfolioCurrentSummaryServiceTest {
  private val summaryCacheService = mockk<SummaryCacheService>()
  private val currentDaySummaryCacheService = mockk<CurrentDaySummaryCacheService>()
  private val platformSummaryCacheService = mockk<PlatformSummaryCacheService>()
  private val service =
    PortfolioCurrentSummaryService(
      summaryCacheService = summaryCacheService,
      currentDaySummaryCacheService = currentDaySummaryCacheService,
      platformSummaryCacheService = platformSummaryCacheService,
    )

  private fun summary(
    date: LocalDate,
    totalValue: String,
    totalProfit: String,
  ): PortfolioDailySummary =
    PortfolioDailySummary(
      entryDate = date,
      totalValue = BigDecimal(totalValue),
      xirrAnnualReturn = BigDecimal.ZERO,
      realizedProfit = BigDecimal.ZERO,
      unrealizedProfit = BigDecimal.ZERO,
      totalProfit = BigDecimal(totalProfit),
      earningsPerDay = BigDecimal.ZERO,
    )

  @Test
  fun `should measure the current day against the stored previous day`() {
    val current = summary(LocalDate.of(2025, 1, 2), "20", "10")
    val previous = summary(LocalDate.of(2025, 1, 1), "1000", "0")
    every { currentDaySummaryCacheService.getCurrentDaySummary() } returns current
    every { summaryCacheService.findByEntryDate(previous.entryDate) } returns previous
    expect(service.getCurrent(null)).toEqual(current.toSummaryDto(previous))
  }

  @Test
  fun `should measure the selected platforms against their own previous day`() {
    val platforms = listOf(Platform.SWEDBANK, Platform.LHV)
    val current = summary(LocalDate.of(2025, 1, 2), "20", "10")
    val previous = summary(LocalDate.of(2025, 1, 1), "1000", "0")
    every { platformSummaryCacheService.getCurrentDaySummaryForPlatforms(platforms) } returns current
    every { platformSummaryCacheService.getSummaryForPlatformsOnDate(platforms, previous.entryDate) } returns previous
    expect(service.getCurrent(platforms)).toEqual(current.toSummaryDto(previous))
  }
}
