package ee.tenman.portfolio.job

import ch.tutteli.atrium.api.fluent.en_GB.toContainExactly
import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.blackrock.BlackRockFund
import ee.tenman.portfolio.blackrock.BlackRockHoldingsService
import ee.tenman.portfolio.configuration.HoldingReconciliationProperties
import ee.tenman.portfolio.domain.CollectionKey
import ee.tenman.portfolio.dto.HoldingData
import ee.tenman.portfolio.model.CollectionRunResult
import ee.tenman.portfolio.model.ReconciliationResult
import ee.tenman.portfolio.service.etf.EtfBreakdownJsonService
import ee.tenman.portfolio.service.etf.EtfBreakdownService
import ee.tenman.portfolio.service.etf.EtfHoldingService
import ee.tenman.portfolio.service.etf.HoldingImportService
import ee.tenman.portfolio.service.etf.HoldingReconciliationService
import ee.tenman.portfolio.service.infrastructure.JobExecutionService
import ee.tenman.portfolio.service.infrastructure.JobTransactionService
import ee.tenman.portfolio.testing.fixture.monitorForTests
import io.mockk.Runs
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.verify
import org.junit.jupiter.api.Test
import org.springframework.scheduling.annotation.Scheduled
import java.math.BigDecimal
import java.time.Clock
import java.time.LocalDate
import java.time.ZoneOffset

class HoldingReconciliationJobTest {
  private val holdingReconciliationService: HoldingReconciliationService = mockk(relaxed = true)

  private fun job(
    enabled: Boolean,
    dryRun: Boolean,
  ): HoldingReconciliationJob =
    HoldingReconciliationJob(
      holdingReconciliationService,
      HoldingReconciliationProperties(enabled = enabled, dryRun = dryRun),
    )

  @Test
  fun `cannot reconcile when reconciliation is disabled`() {
    job(enabled = false, dryRun = false).runJob()

    verify(exactly = 0) { holdingReconciliationService.reconcile(any()) }
  }

  @Test
  fun `should reconcile in dry run mode when enabled and dry run is on`() {
    every { holdingReconciliationService.reconcile(true) } returns ReconciliationResult(mergedGroups = 0, mergedDuplicates = 0)

    job(enabled = true, dryRun = true).runJob()

    verify(exactly = 1) { holdingReconciliationService.reconcile(true) }
  }

  @Test
  fun `should reconcile with mutations when enabled and dry run is off`() {
    every { holdingReconciliationService.reconcile(false) } returns ReconciliationResult(mergedGroups = 1, mergedDuplicates = 2)

    job(enabled = true, dryRun = false).runJob()

    verify(exactly = 1) { holdingReconciliationService.reconcile(false) }
  }

  @Test
  fun `should schedule a single startup run after fifteen minutes`() {
    val startup =
      HoldingReconciliationJob::class.java
        .getMethod("runJob")
        .getAnnotationsByType(Scheduled::class.java)
        .single { it.cron.isEmpty() }
    expect(startup.timeUnit.toMinutes(startup.initialDelay) to startup.fixedDelay).toEqual(15L to -1L)
  }
}

class EtfBreakdownRefreshJobTest {
  private val etfBreakdownJsonService = mockk<EtfBreakdownJsonService>(relaxed = true)

  @Test
  fun `should refresh both answers the ETF page opens with`() {
    EtfBreakdownRefreshJob(etfBreakdownJsonService).runJob()
    verify {
      etfBreakdownJsonService.refreshHoldingsBreakdown()
      etfBreakdownJsonService.refreshBenchmarkHoldings("VGLA:GER:EUR")
    }
  }
}

class CsusHoldingsRetrievalJobTest {
  private val collections = mutableListOf<CollectionRunResult>()
  private val monitor = monitorForTests(collections)
  private val jobTransactionService = mockk<JobTransactionService>(relaxed = true)
  private val blackRockHoldingsService = mockk<BlackRockHoldingsService>()
  private val etfHoldingService = mockk<EtfHoldingService>()
  private val etfBreakdownService = mockk<EtfBreakdownService>(relaxed = true)
  private val clock = Clock.fixed(LocalDate.of(2026, 6, 13).atStartOfDay(ZoneOffset.UTC).toInstant(), ZoneOffset.UTC)
  private val job =
    CsusHoldingsRetrievalJob(
      jobTransactionService,
      blackRockHoldingsService,
      etfHoldingService,
      etfBreakdownService,
      clock,
      monitor,
    )

  private val today = LocalDate.of(2026, 6, 13)
  private val symbol = "GB00B0ZDNB53:GBP"

  @Test
  fun `should save fetched holdings against aviva symbol when none exist for today`() {
    val holdings =
      listOf(
        HoldingData(name = "NVIDIA CORP", ticker = "NVDA", sector = "Information Technology", weight = BigDecimal("7.42"), rank = 1),
      )
    every { blackRockHoldingsService.fetchHoldings(BlackRockFund.CSUS) } returns holdings
    every { etfHoldingService.saveHoldings(symbol, today, holdings) } just Runs

    job.execute()

    verify(exactly = 1) { etfHoldingService.saveHoldings(symbol, today, holdings) }
    expect(collections.single().persisted).toContainExactly(symbol)
  }

  @Test
  fun `should skip the startup import when the last full collection is still current`() {
    every { monitor.current(CollectionKey.BLACKROCK_HOLDINGS, listOf(symbol)) } returns true
    job.runStartupJob()
    verify(exactly = 0) { blackRockHoldingsService.fetchHoldings(any()) }
  }

  @Test
  fun `should import at startup when the last full collection is outdated`() {
    every { blackRockHoldingsService.fetchHoldings(BlackRockFund.CSUS) } returns emptyList()
    job.runStartupJob()
    verify(exactly = 1) { blackRockHoldingsService.fetchHoldings(BlackRockFund.CSUS) }
  }

  @Test
  fun `should refresh holdings when they already exist for today`() {
    every { etfHoldingService.hasHoldingsForDate(symbol, today) } returns true
    every { blackRockHoldingsService.fetchHoldings(BlackRockFund.CSUS) } returns
      listOf(HoldingData(name = "NVIDIA CORP", ticker = "NVDA", sector = null, weight = BigDecimal.ONE, rank = 1))
    every { etfHoldingService.saveHoldings(symbol, today, any()) } just Runs

    job.execute()

    verify(exactly = 1) { blackRockHoldingsService.fetchHoldings(BlackRockFund.CSUS) }
    verify(exactly = 1) { etfHoldingService.saveHoldings(symbol, today, any()) }
  }

  @Test
  fun `should evict breakdown cache when holdings are refreshed manually`() {
    every { blackRockHoldingsService.fetchHoldings(BlackRockFund.CSUS) } returns
      listOf(HoldingData(name = "Škoda Auto", ticker = "SKODA", sector = null, weight = BigDecimal.ONE, rank = 1))
    every { etfHoldingService.saveHoldings(symbol, today, any()) } just Runs

    job.execute()

    verify(exactly = 1) { etfBreakdownService.evictBreakdownCache() }
  }
}

class HoldingImportJobTest {
  private val holdingImportService = mockk<HoldingImportService>(relaxed = true)
  private val jobExecutionService = mockk<JobExecutionService>(relaxed = true)
  private val job = HoldingImportJob(holdingImportService, jobExecutionService)

  @Test
  fun `should skip the execution when no snapshot is pending`() {
    every { holdingImportService.hasPending() } returns false
    job.runJob()
    verify(exactly = 0) { jobExecutionService.executeJob(any()) }
  }

  @Test
  fun `should execute the job when a snapshot is pending`() {
    every { holdingImportService.hasPending() } returns true
    job.runJob()
    verify { jobExecutionService.executeJob(job) }
  }

  @Test
  fun `should import pending snapshots when executed`() {
    job.execute()
    verify { holdingImportService.importPending() }
  }
}
