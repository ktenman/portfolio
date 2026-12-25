package ee.tenman.portfolio.job

import ch.tutteli.atrium.api.fluent.en_GB.toContainExactly
import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.fluent.en_GB.toThrow
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.configuration.LightyearScrapingProperties
import ee.tenman.portfolio.exception.PriceRefreshException
import ee.tenman.portfolio.lightyear.LightyearPriceService
import ee.tenman.portfolio.model.CollectionRunResult
import ee.tenman.portfolio.repository.SavedPrice
import ee.tenman.portfolio.scheduler.MarketPhaseDetectionService
import ee.tenman.portfolio.service.infrastructure.JobExecutionService
import ee.tenman.portfolio.service.pricing.PriceRunService
import ee.tenman.portfolio.service.pricing.PriceUpdateProcessor
import ee.tenman.portfolio.testing.fixture.monitorForTests
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.jupiter.api.Test
import org.springframework.scheduling.annotation.Scheduled
import org.springframework.scheduling.support.CronExpression
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneOffset

class LightyearPriceRetrievalJobTest {
  @Test
  fun `should collect prices from six in the morning so the daily change finds a recent snapshot`() {
    val schedules = LightyearPriceRetrievalJob::class.java.getMethod("runJob").getAnnotationsByType(Scheduled::class.java)
    val runs = schedules.mapNotNull { CronExpression.parse(it.cron).next(LocalDateTime.parse("2026-12-24T23:59:30")) }
    expect(runs.min()).toEqual(LocalDateTime.parse("2026-12-25T06:00:00"))
  }

  @Test
  fun `should fail when none of the configured instruments return prices`() {
    val job = job(emptyMap())

    expect { job.execute() }.toThrow<PriceRefreshException>()
  }

  @Test
  fun `should finish and record the missing instrument when only some prices arrive`() {
    val runs = mutableListOf<CollectionRunResult>()
    val job = job(mapOf("VGLA:GER:EUR" to BigDecimal("4.36")), runs)

    job.execute()

    expect(runs.single().persisted).toContainExactly("VGLA:GER:EUR")
    expect(runs.single().failed).toContainExactly("WEBN:GER:EUR")
  }

  @Test
  fun `should persist every instrument after a complete collection`() {
    val runs = mutableListOf<CollectionRunResult>()
    val prices = mapOf("VGLA:GER:EUR" to BigDecimal("4.36"), "WEBN:GER:EUR" to BigDecimal("13.47"))

    job(prices, runs).execute()

    expect(runs.single().persisted).toContainExactly("VGLA:GER:EUR", "WEBN:GER:EUR")
  }

  @Test
  fun `should not rethrow a failed run to the scheduler`() {
    val executions = mockk<JobExecutionService>()
    every { executions.executeJob(any()) } throws PriceRefreshException("LIGHTYEAR price refresh incomplete")
    val job = started(executions)

    job.runJob()

    verify(exactly = 1) { executions.executeJob(job) }
  }

  @Test
  fun `should rethrow an unexpected failure to the scheduler`() {
    val executions = mockk<JobExecutionService>()
    every { executions.executeJob(any()) } throws IllegalArgumentException("Job execution record not saved")
    val job = started(executions)

    expect { job.runJob() }.toThrow<IllegalArgumentException>()
  }

  private fun started(executions: JobExecutionService): LightyearPriceRetrievalJob {
    val start = Instant.parse("2026-09-25T13:30:00Z")
    val clock = mockk<Clock>()
    every { clock.instant() } returnsMany listOf(start, start.plusSeconds(600))
    every { clock.withZone(any()) } answers { Clock.fixed(start.plusSeconds(600), firstArg()) }
    return LightyearPriceRetrievalJob(executions, mockk(), mockk(), clock, mockk(), mockk()).also { it.init() }
  }

  private fun job(
    prices: Map<String, BigDecimal>,
    runs: MutableList<CollectionRunResult> = mutableListOf(),
  ): LightyearPriceRetrievalJob {
    val clock = Clock.fixed(Instant.parse("2026-09-25T13:30:00Z"), ZoneOffset.UTC)
    val service = mockk<LightyearPriceService>()
    val saves = mockk<PriceRunService>()
    val market = mockk<MarketPhaseDetectionService>()
    every { service.fetchCurrentPrices(any()) } returns prices
    every { market.isWeekendPhase() } returns false
    every { saves.save(any(), any(), any()) } answers { firstArg<Map<String, BigDecimal>>().keys.map { SavedPrice(it, true) } }
    val processor = PriceUpdateProcessor(market, clock, saves)
    val properties =
      LightyearScrapingProperties(
        listOf(
          LightyearScrapingProperties.EtfConfig("VGLA:GER:EUR", "vgla-uuid"),
          LightyearScrapingProperties.EtfConfig("WEBN:GER:EUR", "webn-uuid"),
        ),
      )
    return LightyearPriceRetrievalJob(mockk<JobExecutionService>(), service, processor, clock, properties, monitorForTests(runs))
  }
}
