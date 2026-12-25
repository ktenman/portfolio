package ee.tenman.portfolio.job

import ee.tenman.portfolio.service.etf.EtfBreakdownJsonService
import org.springframework.scheduling.annotation.Scheduled
import java.util.concurrent.TimeUnit

private const val BENCHMARK_SYMBOL = "VGLA:GER:EUR"

@ScheduledJob
class EtfBreakdownRefreshJob(
  private val etfBreakdownJsonService: EtfBreakdownJsonService,
) {
  @Scheduled(initialDelay = 5, fixedDelay = 60, timeUnit = TimeUnit.MINUTES)
  fun runJob() {
    etfBreakdownJsonService.refreshHoldingsBreakdown()
    etfBreakdownJsonService.refreshBenchmarkHoldings(BENCHMARK_SYMBOL)
  }
}
