package ee.tenman.portfolio.service.pricing

import ch.tutteli.atrium.api.fluent.en_GB.messageToContain
import ch.tutteli.atrium.api.fluent.en_GB.toBeAnInstanceOf
import ch.tutteli.atrium.api.fluent.en_GB.toContainExactly
import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.fluent.en_GB.toThrow
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.domain.ProviderName
import ee.tenman.portfolio.exception.EntityNotFoundException
import ee.tenman.portfolio.exception.PriceRefreshException
import ee.tenman.portfolio.model.CollectionRun
import ee.tenman.portfolio.model.CollectionRunResult
import ee.tenman.portfolio.repository.SavedPrice
import ee.tenman.portfolio.scheduler.MarketPhaseDetectionService
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.jupiter.api.Test
import org.slf4j.Logger
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

class PriceUpdateProcessorTest {
  private val marketPhaseDetectionService = mockk<MarketPhaseDetectionService>()
  private val priceRunService = mockk<PriceRunService>()
  private val clock = Clock.fixed(Instant.parse("2024-01-15T12:00:00Z"), ZoneOffset.UTC)
  private val today = LocalDate.of(2024, 1, 15)
  private val tartu = "Tartu" to BigDecimal("150.00")
  private val volta = "Võlta" to BigDecimal("2800.00")

  private val processor = PriceUpdateProcessor(marketPhaseDetectionService, clock, priceRunService)

  @Test
  fun `should save every price of a run in one call`() {
    every { priceRunService.save(any(), any(), any()) } returns listOf(saved("Tartu"), saved("Võlta"))

    refresh(mapOf(tartu, volta))

    verify(exactly = 1) { priceRunService.save(mapOf(tartu, volta), ProviderName.LIGHTYEAR, today) }
  }

  @Test
  fun `should save no daily price on a weekend`() {
    every { priceRunService.save(any(), any(), null) } returns listOf(saved("Tartu"))

    expect(refresh(mapOf(tartu), weekend = true).persisted).toContainExactly("Tartu")
  }

  @Test
  fun `should leave a nonpositive price out of the saved run`() {
    every { priceRunService.save(mapOf(tartu), any(), any()) } returns listOf(saved("Tartu"))

    expect(refresh(mapOf(tartu, "Null" to BigDecimal("0.00"))).persisted).toContainExactly("Tartu")
  }

  @Test
  fun `should save the other prices one by one after the whole run fails`() {
    every { priceRunService.save(any(), any(), any()) } throws IllegalStateException("numeric field overflow")
    every { priceRunService.save(mapOf(volta), any(), any()) } returns listOf(saved("Võlta"))

    expect(refresh(mapOf(tartu, volta)).persisted).toContainExactly("Võlta")
  }

  @Test
  fun `should record why a price could not be saved`() {
    val error = IllegalStateException("numeric field overflow")
    every { priceRunService.save(any(), any(), any()) } throws error
    every { priceRunService.save(mapOf(volta), any(), any()) } returns listOf(saved("Võlta"))

    expect(refresh(mapOf(tartu, volta)).failures).toEqual(mapOf("Tartu" to error))
  }

  @Test
  fun `should count only positive prices as fetched`() {
    every { priceRunService.save(any(), any(), any()) } returns listOf(saved("Tartu"))

    expect(refresh(mapOf(tartu, "Null" to BigDecimal.ZERO)).fetched).toContainExactly("Tartu")
  }

  @Test
  fun `should fail nonpositive and missing prices`() {
    every { priceRunService.save(any(), any(), any()) } returns listOf(saved("Tartu"))

    val result = refresh(mapOf(tartu, "Null" to BigDecimal.ZERO), expected = setOf("Tartu", "Null", "Puudub"))

    expect(result.failed).toContainExactly("Null", "Puudub")
  }

  @Test
  fun `should fail a price without an instrument`() {
    every { priceRunService.save(any(), any(), any()) } returns listOf(saved("Tartu"))

    expect(refresh(mapOf(tartu, volta)).failures["Võlta"]).toBeAnInstanceOf<EntityNotFoundException>()
  }

  @Test
  fun `should count an unchanged price as persisted`() {
    every { priceRunService.save(any(), any(), any()) } returns listOf(saved("Tartu", changed = false))

    expect(refresh(mapOf(tartu)).persisted).toContainExactly("Tartu")
  }

  @Test
  fun `should record only changed prices as changed`() {
    every { priceRunService.save(any(), any(), any()) } returns listOf(saved("Tartu", changed = false), saved("Võlta"))

    expect(refresh(mapOf(tartu, volta)).changed).toContainExactly("Võlta")
  }

  @Test
  fun `should count every failed price when nothing persists`() {
    every { priceRunService.save(any(), any(), any()) } throws IllegalStateException("Price persistence failed")

    expect { refresh(mapOf(tartu, volta, "Null" to BigDecimal.ZERO)) }
      .toThrow<PriceRefreshException>()
      .messageToContain("LIGHTYEAR price refresh incomplete: requested=3, fetched=3, persisted=0, failed=3")
  }

  private fun saved(
    symbol: String,
    changed: Boolean = true,
  ): SavedPrice = SavedPrice(symbol, changed)

  private fun refresh(
    prices: Map<String, BigDecimal>,
    expected: Set<String> = prices.keys,
    weekend: Boolean = false,
  ): CollectionRunResult {
    every { marketPhaseDetectionService.isWeekendPhase() } returns weekend
    val run = CollectionRun(expected)
    processor.processPriceUpdates(ProviderName.LIGHTYEAR, mockk<Logger>(relaxed = true), { prices }, run)
    return run.result()
  }
}
