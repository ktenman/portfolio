package ee.tenman.portfolio.job

import ch.tutteli.atrium.api.fluent.en_GB.toContainExactly
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.configuration.LightyearScrapingProperties
import ee.tenman.portfolio.configuration.LightyearScrapingProperties.EtfConfig
import ee.tenman.portfolio.domain.CollectionKey
import ee.tenman.portfolio.dto.HoldingData
import ee.tenman.portfolio.lightyear.LightyearPriceService
import ee.tenman.portfolio.model.CollectionRunResult
import ee.tenman.portfolio.service.etf.EtfBreakdownService
import ee.tenman.portfolio.service.etf.EtfHoldingService
import ee.tenman.portfolio.service.infrastructure.JobTransactionService
import ee.tenman.portfolio.testing.fixture.monitorForTests
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset

class LightyearDataFetchJobTest {
  private val jobTransactionService: JobTransactionService = mockk(relaxed = true)
  private val properties: LightyearScrapingProperties = mockk()
  private val lightyearPriceService: LightyearPriceService = mockk()
  private val etfHoldingService: EtfHoldingService = mockk(relaxed = true)
  private val etfBreakdownService: EtfBreakdownService = mockk(relaxed = true)
  private val clock: Clock = Clock.fixed(Instant.parse("2026-09-22T09:00:00Z"), ZoneOffset.UTC)
  private val runs = mutableListOf<CollectionRunResult>()
  private val monitor = monitorForTests(runs)

  private val job =
    LightyearDataFetchJob(
      jobTransactionService = jobTransactionService,
      properties = properties,
      lightyearPriceService = lightyearPriceService,
      etfHoldingService = etfHoldingService,
      etfBreakdownService = etfBreakdownService,
      clock = clock,
      collectionMonitor = monitor,
    )

  @BeforeEach
  fun setup() {
    every { properties.etfs } returns
      listOf(
        EtfConfig("VGLA:GER:EUR", "1f1a07ba-aa44-690a-bc0c-05e2425f8ab8"),
        EtfConfig("VXUS:GER:EUR", "1f1a5e78-d59c-625c-9dd3-ab6a18f976ac"),
        EtfConfig("VWCE:GER:EUR", "1eda0a07-10b3-63e0-b568-6deedaa217e7"),
        EtfConfig("IUSQ:GER:EUR", "1eda0a07-10b3-63e0-b568-6deedaa217e8"),
      )
    every { properties.getHoldingsSymbols() } returns setOf("IUSQ:GER:EUR")
    every { lightyearPriceService.fetchHoldingsAsDto(any()) } returns
      listOf(HoldingData(name = "Apple Inc", ticker = "AAPL", sector = null, weight = BigDecimal("100"), rank = 1))
  }

  @Test
  fun `cannot fetch Lightyear holdings for funds imported from Vanguard`() {
    job.execute()

    verify(exactly = 0) { lightyearPriceService.fetchHoldingsAsDto("VGLA:GER:EUR") }
  }

  @Test
  fun `cannot save Lightyear holdings for funds imported from Vanguard`() {
    job.execute()

    verify(exactly = 0) { etfHoldingService.saveHoldings("VXUS:GER:EUR", any(), any()) }
  }

  @Test
  fun `should fetch Lightyear holdings for funds that Vanguard does not cover`() {
    job.execute()

    verify(exactly = 1) { lightyearPriceService.fetchHoldingsAsDto("IUSQ:GER:EUR") }
    expect(runs.single().persisted).toContainExactly("IUSQ:GER:EUR")
  }

  @Test
  fun `should skip the startup import when the last full collection is still current`() {
    every { monitor.current(CollectionKey.LIGHTYEAR_HOLDINGS, setOf("IUSQ:GER:EUR")) } returns true
    job.runStartupJob()
    verify(exactly = 0) { lightyearPriceService.fetchHoldingsAsDto(any()) }
  }

  @Test
  fun `should import at startup when the last full collection is outdated`() {
    job.runStartupJob()
    verify(exactly = 1) { lightyearPriceService.fetchHoldingsAsDto("IUSQ:GER:EUR") }
  }

  @Test
  fun `cannot fetch Lightyear holdings for VWCE`() {
    job.execute()
    verify(exactly = 0) { lightyearPriceService.fetchHoldingsAsDto("VWCE:GER:EUR") }
  }

  @Test
  fun `cannot save Lightyear holdings for VWCE`() {
    job.execute()
    verify(exactly = 0) { etfHoldingService.saveHoldings("VWCE:GER:EUR", any(), any()) }
  }

  @Test
  fun `should exclude unsupported equity and synthetic holdings from collection`() {
    every { properties.getHoldingsSymbols() } returns emptySet()

    job.execute()

    verify(exactly = 0) { lightyearPriceService.fetchHoldingsAsDto(any()) }
  }

  @Test
  fun `should evict breakdown cache when holdings are refreshed manually`() {
    job.execute()

    verify(exactly = 1) { etfBreakdownService.evictBreakdownCache() }
  }
}
