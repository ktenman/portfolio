package ee.tenman.portfolio.job

import ch.tutteli.atrium.api.fluent.en_GB.toBeGreaterThan
import ch.tutteli.atrium.api.fluent.en_GB.toBeLessThan
import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.domain.DailyPrice
import ee.tenman.portfolio.domain.Instrument
import ee.tenman.portfolio.domain.LiveUpdate
import ee.tenman.portfolio.domain.Platform
import ee.tenman.portfolio.domain.PortfolioDailySummary
import ee.tenman.portfolio.domain.ProviderName
import ee.tenman.portfolio.service.calculation.XirrCalculationService
import ee.tenman.portfolio.service.infrastructure.JobExecutionService
import ee.tenman.portfolio.service.infrastructure.LiveUpdateService
import ee.tenman.portfolio.service.instrument.InstrumentService
import ee.tenman.portfolio.service.pricing.DailyPriceService
import ee.tenman.portfolio.service.pricing.InstrumentMinutePriceService
import ee.tenman.portfolio.service.summary.CurrentDaySummaryCacheService
import ee.tenman.portfolio.service.summary.IntradaySummaryService
import ee.tenman.portfolio.service.summary.PlatformSummaryCacheService
import ee.tenman.portfolio.service.summary.SummaryService
import ee.tenman.portfolio.service.transaction.TransactionService
import ee.tenman.portfolio.testing.fixture.TransactionFixtures
import io.mockk.Runs
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.slot
import io.mockk.verify
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

class CurrentDaySummaryRefreshJobTest {
  private val summaryService = mockk<SummaryService>(relaxed = true)
  private val currentDayCache = mockk<CurrentDaySummaryCacheService>(relaxed = true)
  private val platformCache = mockk<PlatformSummaryCacheService>(relaxed = true)
  private val transactionService = mockk<TransactionService>()
  private val intradaySummaryService = mockk<IntradaySummaryService>(relaxed = true)
  private val instrumentMinutePriceService = mockk<InstrumentMinutePriceService>(relaxed = true)
  private val liveUpdates = mockk<LiveUpdateService>(relaxed = true)
  private val job =
    CurrentDaySummaryRefreshJob(
      summaryService,
      currentDayCache,
      platformCache,
      intradaySummaryService,
      transactionService,
      instrumentMinutePriceService,
      liveUpdates,
    )

  @Test
  fun `should refresh current day summary cache when scheduled refresh runs`() {
    every { transactionService.getAllTransactions() } returns listOf(tradeOn(Platform.LHV))
    job.refresh()
    verify { currentDayCache.refreshCurrentDaySummary(any()) }
  }

  @Test
  fun `should capture instrument prices before refreshing summaries`() {
    every { transactionService.getAllTransactions() } returns emptyList()
    every { currentDayCache.refreshCurrentDaySummary(any()) } throws RuntimeException("summary unavailable")

    job.refresh()

    verify { instrumentMinutePriceService.record() }
  }

  @Test
  fun `should refresh summaries when instrument price capture fails`() {
    every { instrumentMinutePriceService.record() } throws RuntimeException("capture unavailable")
    every { transactionService.getAllTransactions() } returns emptyList()

    job.refresh()

    verify { currentDayCache.refreshCurrentDaySummary(any()) }
  }

  @Test
  fun `should reuse the unfiltered summary for every known platform so it cannot be computed twice`() {
    val summary = summaryOn(LocalDate.of(2024, 3, 11))
    every { currentDayCache.refreshCurrentDaySummary(any()) } returns summary
    every { transactionService.getAllTransactions() } returns listOf(tradeOn(Platform.TRADING212), tradeOn(Platform.TREZOR))
    job.refresh()
    verify { platformCache.putCurrentDaySummaryForPlatforms(listOf(Platform.TRADING212, Platform.TREZOR), summary) }
  }

  @Test
  fun `should dont cache any platform summary when no transactions exist`() {
    every { transactionService.getAllTransactions() } returns emptyList()
    job.refresh()
    verify(exactly = 0) { platformCache.putCurrentDaySummaryForPlatforms(any(), any()) }
  }

  @Test
  fun `should record an intraday snapshot of the refreshed summary`() {
    val summary = summaryOn(LocalDate.of(2024, 3, 11))
    every { currentDayCache.refreshCurrentDaySummary(any()) } returns summary
    every { transactionService.getAllTransactions() } returns listOf(tradeOn(Platform.LHV))
    job.refresh()
    verify { intradaySummaryService.record(summary) }
  }

  @Test
  fun `should record an intraday snapshot for every platform holding transactions`() {
    val lhv = summaryOn(LocalDate.of(2024, 3, 12))
    val lightyear = summaryOn(LocalDate.of(2024, 3, 13))
    val trades = listOf(tradeOn(Platform.LHV), tradeOn(Platform.LIGHTYEAR))
    every { currentDayCache.refreshCurrentDaySummary(any()) } returns summaryOn(LocalDate.of(2024, 3, 11))
    every { transactionService.getAllTransactions() } returns trades
    every { summaryService.summarizeToday(trades.take(1)) } returns lhv
    every { summaryService.summarizeToday(trades.takeLast(1)) } returns lightyear
    job.refresh()
    verify(exactly = 1) { intradaySummaryService.record(lhv, Platform.LHV) }
    verify(exactly = 1) { intradaySummaryService.record(lightyear, Platform.LIGHTYEAR) }
  }

  @Test
  fun `should cache the summary of a single platform holding transactions`() {
    val lhv = summaryOn(LocalDate.of(2024, 3, 12))
    val trades = listOf(tradeOn(Platform.LHV), tradeOn(Platform.LIGHTYEAR))
    every { transactionService.getAllTransactions() } returns trades
    every { summaryService.summarizeToday(trades.take(1)) } returns lhv
    job.refresh()
    verify { platformCache.putCurrentDaySummaryForPlatforms(listOf(Platform.LHV), lhv) }
  }

  @Test
  fun `should record the second platform when the first platform summary throws`() {
    val binance = summaryOn(LocalDate.of(2024, 3, 13))
    val trades = listOf(tradeOn(Platform.LHV), tradeOn(Platform.TREZOR))
    every { currentDayCache.refreshCurrentDaySummary(any()) } returns summaryOn(LocalDate.of(2024, 3, 11))
    every { transactionService.getAllTransactions() } returns trades
    every { summaryService.summarizeToday(trades.take(1)) } throws RuntimeException("price provider unavailable")
    every { summaryService.summarizeToday(trades.takeLast(1)) } returns binance
    job.refresh()
    verify { intradaySummaryService.record(binance, Platform.TREZOR) }
  }

  @Test
  fun `should still record an intraday snapshot when caching platform summaries throws`() {
    val summary = summaryOn(LocalDate.of(2024, 3, 11))
    every { currentDayCache.refreshCurrentDaySummary(any()) } returns summary
    every { transactionService.getAllTransactions() } returns listOf(tradeOn(Platform.LHV))
    every { platformCache.putCurrentDaySummaryForPlatforms(any(), any()) } throws RuntimeException("cache unavailable")
    job.refresh()
    verify { intradaySummaryService.record(summary) }
  }

  @Test
  fun `should dont propagate failures when recording the intraday snapshot throws`() {
    every { transactionService.getAllTransactions() } returns listOf(tradeOn(Platform.LHV))
    every { intradaySummaryService.record(any()) } throws RuntimeException("database unavailable")
    job.refresh()
    verify { currentDayCache.refreshCurrentDaySummary(any()) }
  }

  @Test
  fun `should not propagate failures when the cache refresh throws`() {
    every { transactionService.getAllTransactions() } returns emptyList()
    every { currentDayCache.refreshCurrentDaySummary(any()) } throws RuntimeException("price provider unavailable")
    job.refresh()
    verify { currentDayCache.refreshCurrentDaySummary(any()) }
  }

  @Test
  fun `should not announce a summary when loading the transactions throws`() {
    every { transactionService.getAllTransactions() } throws RuntimeException("database unavailable")
    job.refresh()
    verify(exactly = 0) { liveUpdates.publish(any()) }
  }

  @Test
  fun `should announce the refreshed summary to live update subscribers`() {
    every { currentDayCache.refreshCurrentDaySummary(any()) } returns summaryOn(LocalDate.of(2026, 9, 27))
    every { transactionService.getAllTransactions() } returns emptyList()
    job.refresh()
    verify { liveUpdates.publish(LiveUpdate.SUMMARY) }
  }

  @Test
  fun `should not announce a summary that failed to refresh`() {
    every { transactionService.getAllTransactions() } returns emptyList()
    every { currentDayCache.refreshCurrentDaySummary(any()) } throws IllegalStateException("cache unavailable")
    job.refresh()
    verify(exactly = 0) { liveUpdates.publish(any()) }
  }

  private fun tradeOn(platform: Platform) =
    TransactionFixtures.createBuyTransaction(
      TransactionFixtures.createInstrument(),
      BigDecimal("3.5"),
      BigDecimal("41"),
      platform = platform,
    )

  private fun summaryOn(date: LocalDate): PortfolioDailySummary =
    PortfolioDailySummary(
      entryDate = date,
      totalValue = BigDecimal.ZERO,
      xirrAnnualReturn = BigDecimal.ZERO,
      totalProfit = BigDecimal.ZERO,
      earningsPerDay = BigDecimal.ZERO,
    )
}

class InstrumentXirrJobTest {
  private val fixedInstant: Instant = Instant.parse("2025-06-15T10:00:00Z")
  private val clock: Clock = Clock.fixed(fixedInstant, ZoneOffset.UTC)
  private val instrumentService: InstrumentService = mockk(relaxed = true)
  private val dailyPriceService: DailyPriceService = mockk()
  private val xirrCalculationService: XirrCalculationService = XirrCalculationService(clock)
  private val jobExecutionService: JobExecutionService = mockk(relaxed = true)

  private val job =
    InstrumentXirrJob(
    instrumentService = instrumentService,
    dailyPriceService = dailyPriceService,
    xirrCalculationService = xirrCalculationService,
    jobExecutionService = jobExecutionService,
    clock = clock,
  )

  @Test
  fun `should calculate xirr using synthetic monthly investments`() {
    val instrument = createInstrument("AAPL", 1L, BigDecimal("150"))
    val dailyPrices = createMonthlyPrices(instrument, "2024-10-01", "2025-06-01")
    every { instrumentService.getAllInstrumentsWithoutFiltering() } returns listOf(instrument)
    every { dailyPriceService.findAllByInstrument(instrument) } returns dailyPrices
    val xirrSlot = slot<BigDecimal>()
    every { instrumentService.updateXirrAnnualReturn(1L, capture(xirrSlot)) } just Runs

    job.execute()

    verify(exactly = 1) { instrumentService.updateXirrAnnualReturn(1L, any()) }
    val capturedXirr = xirrSlot.captured
    expect(capturedXirr).toBeGreaterThan(BigDecimal("-10"))
    expect(capturedXirr).toBeLessThan(BigDecimal("10"))
  }

  @Test
  fun `should skip instruments with no price history`() {
    val instrument = createInstrument("AAPL", 1L, null)
    every { instrumentService.getAllInstrumentsWithoutFiltering() } returns listOf(instrument)
    every { dailyPriceService.findAllByInstrument(instrument) } returns emptyList()

    job.execute()

    verify(exactly = 0) { instrumentService.updateXirrAnnualReturn(any(), any()) }
  }

  @Test
  fun `should skip when no instruments exist`() {
    every { instrumentService.getAllInstrumentsWithoutFiltering() } returns emptyList()

    job.execute()

    verify(exactly = 0) { dailyPriceService.findAllByInstrument(any()) }
  }

  @Test
  fun `should set null when price data starts after calculation date`() {
    val instrument = createInstrument("AAPL", 1L, BigDecimal("100"))
    val futurePrice = createDailyPrice(instrument, "2025-07-01", BigDecimal("100"))
    every { instrumentService.getAllInstrumentsWithoutFiltering() } returns listOf(instrument)
    every { dailyPriceService.findAllByInstrument(instrument) } returns listOf(futurePrice)

    job.execute()

    verify(exactly = 1) { instrumentService.updateXirrAnnualReturn(1L, null) }
  }

  @Test
  fun `should handle errors gracefully and continue processing`() {
    val instrument1 = createInstrument("AAPL", 1L, BigDecimal("150"))
    val instrument2 = createInstrument("GOOGL", 2L, BigDecimal("180"))
    val prices2 = createMonthlyPrices(instrument2, "2024-10-01", "2025-06-01")
    every { instrumentService.getAllInstrumentsWithoutFiltering() } returns listOf(instrument1, instrument2)
    every { dailyPriceService.findAllByInstrument(instrument1) } throws RuntimeException("API error")
    every { dailyPriceService.findAllByInstrument(instrument2) } returns prices2

    job.execute()

    verify(exactly = 0) { instrumentService.updateXirrAnnualReturn(1L, any()) }
    verify(exactly = 1) { instrumentService.updateXirrAnnualReturn(2L, any()) }
  }

  @Test
  fun `should have correct job name`() {
    expect(job.getName()).toEqual("InstrumentXirrJob")
  }

  @Test
  fun `should calculate positive xirr for appreciating asset`() {
    val instrument = createInstrument("GROWTH", 1L, BigDecimal("200"))
    val prices =
      listOf(
      createDailyPrice(instrument, "2024-10-01", BigDecimal("80")),
      createDailyPrice(instrument, "2024-11-01", BigDecimal("85")),
      createDailyPrice(instrument, "2024-12-01", BigDecimal("90")),
      createDailyPrice(instrument, "2025-01-01", BigDecimal("100")),
      createDailyPrice(instrument, "2025-02-01", BigDecimal("110")),
      createDailyPrice(instrument, "2025-03-01", BigDecimal("120")),
      createDailyPrice(instrument, "2025-04-01", BigDecimal("140")),
      createDailyPrice(instrument, "2025-05-01", BigDecimal("160")),
      createDailyPrice(instrument, "2025-06-01", BigDecimal("180")),
    )
    every { instrumentService.getAllInstrumentsWithoutFiltering() } returns listOf(instrument)
    every { dailyPriceService.findAllByInstrument(instrument) } returns prices
    val xirrSlot = slot<BigDecimal>()
    every { instrumentService.updateXirrAnnualReturn(1L, capture(xirrSlot)) } just Runs

    job.execute()

    val capturedXirr = xirrSlot.captured
    expect(capturedXirr).toBeGreaterThan(BigDecimal.ZERO)
  }

  private fun createInstrument(
    symbol: String,
    id: Long,
    currentPrice: BigDecimal?,
  ): Instrument =
    mockk {
    every { this@mockk.id } returns id
    every { this@mockk.symbol } returns symbol
    every { this@mockk.currentPrice } returns currentPrice
  }

  private fun createDailyPrice(
    instrument: Instrument,
    date: String,
    price: BigDecimal,
  ): DailyPrice =
    mockk {
    every { this@mockk.instrument } returns instrument
    every { this@mockk.entryDate } returns LocalDate.parse(date)
    every { this@mockk.closePrice } returns price
    every { this@mockk.providerName } returns ProviderName.FT
  }

  private fun createMonthlyPrices(
    instrument: Instrument,
    startDate: String,
    endDate: String,
  ): List<DailyPrice> {
    val prices = mutableListOf<DailyPrice>()
    var current = LocalDate.parse(startDate)
    val end = LocalDate.parse(endDate)
    var price = BigDecimal("100")
    while (!current.isAfter(end)) {
      prices.add(createDailyPrice(instrument, current.toString(), price))
      current = current.plusMonths(1)
      price = price.add(BigDecimal("5"))
    }
    return prices
  }
}
