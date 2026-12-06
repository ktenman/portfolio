package ee.tenman.portfolio.service.summary

import ee.tenman.portfolio.domain.Platform
import ee.tenman.portfolio.dto.PortfolioSummaryDto
import org.springframework.stereotype.Service

@Service
class PortfolioCurrentSummaryService(
  private val summaryCacheService: SummaryCacheService,
  private val currentDaySummaryCacheService: CurrentDaySummaryCacheService,
  private val platformSummaryCacheService: PlatformSummaryCacheService,
) {
  fun getCurrent(platforms: List<Platform>?): PortfolioSummaryDto {
    if (platforms != null) return forPlatforms(platforms)
    val summary = currentDaySummaryCacheService.getCurrentDaySummary()
    return summary.toSummaryDto(summaryCacheService.findByEntryDate(summary.entryDate.minusDays(1)))
  }

  private fun forPlatforms(platforms: List<Platform>): PortfolioSummaryDto {
    val summary = platformSummaryCacheService.getCurrentDaySummaryForPlatforms(platforms)
    val yesterdaySummary =
      platformSummaryCacheService.getSummaryForPlatformsOnDate(platforms, summary.entryDate.minusDays(1))
    return summary.toSummaryDto(yesterdaySummary)
  }
}
