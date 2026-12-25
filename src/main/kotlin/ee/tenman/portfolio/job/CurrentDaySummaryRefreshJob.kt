package ee.tenman.portfolio.job

import ee.tenman.portfolio.domain.LiveUpdate
import ee.tenman.portfolio.domain.Platform
import ee.tenman.portfolio.domain.PortfolioDailySummary
import ee.tenman.portfolio.domain.PortfolioTransaction
import ee.tenman.portfolio.service.infrastructure.LiveUpdateService
import ee.tenman.portfolio.service.pricing.InstrumentMinutePriceService
import ee.tenman.portfolio.service.summary.CurrentDaySummaryCacheService
import ee.tenman.portfolio.service.summary.IntradaySummaryService
import ee.tenman.portfolio.service.summary.PlatformSummaryCacheService
import ee.tenman.portfolio.service.summary.SummaryService
import ee.tenman.portfolio.service.transaction.TransactionService
import org.slf4j.LoggerFactory
import org.springframework.scheduling.annotation.Scheduled

@ScheduledJob
class CurrentDaySummaryRefreshJob(
  private val summaryService: SummaryService,
  private val currentDaySummaryCacheService: CurrentDaySummaryCacheService,
  private val platformSummaryCacheService: PlatformSummaryCacheService,
  private val intradaySummaryService: IntradaySummaryService,
  private val transactionService: TransactionService,
  private val instrumentMinutePriceService: InstrumentMinutePriceService,
  private val liveUpdates: LiveUpdateService,
) {
  private val log = LoggerFactory.getLogger(javaClass)

  @Scheduled(fixedDelayString = "\${scheduling.jobs.summary-interval:60000}")
  fun refresh() {
    runCatching { instrumentMinutePriceService.record() }
      .onFailure { log.warn("Failed to record instrument minute prices", it) }
    val (transactions, summary) =
      runCatching { transactionService.getAllTransactions().let { it to currentDaySummaryCacheService.refreshCurrentDaySummary(it) } }
        .onFailure { log.warn("Failed to refresh current day summary cache", it) }
        .getOrNull() ?: return
    runCatching { intradaySummaryService.record(summary) }
      .onFailure { log.warn("Failed to record intraday summary snapshot", it) }
    runCatching { refreshPlatforms(transactions.groupBy { it.platform }, summary) }
      .onFailure { log.warn("Failed to refresh platform current day summaries", it) }
    liveUpdates.publish(LiveUpdate.SUMMARY)
  }

  private fun refreshPlatforms(
    transactions: Map<Platform, List<PortfolioTransaction>>,
    summary: PortfolioDailySummary,
  ) {
    if (transactions.isEmpty()) return
    platformSummaryCacheService.putCurrentDaySummaryForPlatforms(transactions.keys.toList(), summary)
    transactions.forEach { (platform, own) ->
      runCatching { record(platform, summaryService.summarizeToday(own)) }
        .onFailure { log.warn("Failed to record intraday summary for platform $platform", it) }
    }
  }

  private fun record(
    platform: Platform,
    summary: PortfolioDailySummary,
  ) {
    platformSummaryCacheService.putCurrentDaySummaryForPlatforms(listOf(platform), summary)
    intradaySummaryService.record(summary, platform)
  }
}
