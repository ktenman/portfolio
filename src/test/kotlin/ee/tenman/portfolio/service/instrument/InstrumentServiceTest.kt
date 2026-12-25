package ee.tenman.portfolio.service.instrument

import ch.tutteli.atrium.api.fluent.en_GB.messageToContain
import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.fluent.en_GB.toThrow
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.domain.Instrument
import ee.tenman.portfolio.domain.LogoSource
import ee.tenman.portfolio.domain.ProviderName
import ee.tenman.portfolio.domain.TimeRange
import ee.tenman.portfolio.model.InstrumentSnapshot
import ee.tenman.portfolio.repository.InstrumentRepository
import ee.tenman.portfolio.service.infrastructure.CacheInvalidationService
import ee.tenman.portfolio.service.transaction.TransactionProfitService
import io.mockk.every
import io.mockk.just
import io.mockk.mockk
import io.mockk.runs
import io.mockk.verify
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.ZoneOffset
import java.util.*

class InstrumentServiceTest {
  private val instrumentRepository = mockk<InstrumentRepository>()
  private val transactionProfitService = mockk<TransactionProfitService>(relaxed = true)
  private val instrumentSnapshotService = mockk<InstrumentSnapshotService>()
  private val cacheInvalidationService = mockk<CacheInvalidationService>(relaxed = true)

  private lateinit var instrumentService: InstrumentService
  private lateinit var testInstrument: Instrument

  @BeforeEach
  fun setUp() {
    testInstrument =
      Instrument(
        symbol = "AAPL",
        name = "Apple Inc.",
        category = "Stock",
        baseCurrency = "USD",
        currentPrice = BigDecimal("150.00"),
        providerName = ProviderName.FT,
      ).apply { id = 1L }

    instrumentService =
      InstrumentService(
        instrumentRepository,
        transactionProfitService,
        instrumentSnapshotService,
        cacheInvalidationService,
        Clock.fixed(NOW, ZoneOffset.UTC),
      )
  }

  @Test
  fun `should return instrument when found by id`() {
    every { instrumentRepository.findById(1L) } returns Optional.of(testInstrument)

    val result = instrumentService.getInstrumentById(1L)

    expect(result).toEqual(testInstrument)
    expect(result.symbol).toEqual("AAPL")
    verify { instrumentRepository.findById(1L) }
  }

  @Test
  fun `should throw exception when instrument not found by id`() {
    every { instrumentRepository.findById(999L) } returns Optional.empty()

    expect {
      instrumentService.getInstrumentById(999L)
    }.toThrow<RuntimeException> {
      messageToContain("Instrument not found with id: 999")
    }
  }

  @Test
  fun `should save instrument and recalculate profits`() {
    every { instrumentRepository.save(testInstrument) } returns testInstrument

    val result = instrumentService.saveInstrument(testInstrument)

    expect(result).toEqual(testInstrument)
    verify { instrumentRepository.save(testInstrument) }
    verify { transactionProfitService.recalculateProfitsForInstrument(1L) }
    verify { cacheInvalidationService.evictAllRelatedCaches() }
  }

  @Test
  fun `should delete instrument`() {
    every { instrumentRepository.deleteById(1L) } returns Unit

    instrumentService.deleteInstrument(1L)

    verify { instrumentRepository.deleteById(1L) }
  }

  @Test
  fun `should return all instruments without filtering`() {
    every { instrumentRepository.findAll() } returns listOf(testInstrument)

    val result = instrumentService.getAllInstrumentsWithoutFiltering()

    expect(result).toEqual(listOf(testInstrument))
    verify { instrumentRepository.findAll() }
  }

  @Test
  fun `should read only the instruments of the requested provider`() {
    every { instrumentRepository.findByProviderName(ProviderName.BINANCE) } returns listOf(testInstrument)

    val result = instrumentService.getInstrumentsByProvider(ProviderName.BINANCE)

    expect(result).toEqual(listOf(testInstrument))
  }

  @Test
  fun `should delegate to snapshot service for getAllInstrumentSnapshots`() {
    val snapshot = InstrumentSnapshot(testInstrument)
    every { instrumentSnapshotService.getAllSnapshots() } returns listOf(snapshot)

    val result = instrumentService.getAllInstrumentSnapshots()

    expect(result).toEqual(listOf(snapshot))
    verify { instrumentSnapshotService.getAllSnapshots() }
  }

  @Test
  fun `should delegate to snapshot service for getAllInstrumentSnapshots with platforms`() {
    val snapshot = InstrumentSnapshot(testInstrument)
    every { instrumentSnapshotService.getAllSnapshots(listOf("LHV")) } returns listOf(snapshot)

    val result = instrumentService.getAllInstrumentSnapshots(listOf("LHV"))

    expect(result).toEqual(listOf(snapshot))
    verify { instrumentSnapshotService.getAllSnapshots(listOf("LHV")) }
  }

  @Test
  fun `should delegate to snapshot service for getAllInstrumentSnapshots with platforms and period`() {
    val snapshot = InstrumentSnapshot(testInstrument)
    every { instrumentSnapshotService.getAllSnapshots(listOf("LHV"), TimeRange.ONE_WEEK) } returns listOf(snapshot)

    val result = instrumentService.getAllInstrumentSnapshots(listOf("LHV"), TimeRange.ONE_WEEK)

    expect(result).toEqual(listOf(snapshot))
    verify { instrumentSnapshotService.getAllSnapshots(listOf("LHV"), TimeRange.ONE_WEEK) }
  }

  @Test
  fun `should update current price using direct query and evict caches`() {
    val newPrice = BigDecimal("175.50")
    every { instrumentRepository.updateCurrentPrice(1L, newPrice) } returns Unit
    every { instrumentRepository.findById(1L) } returns Optional.of(testInstrument)

    instrumentService.updateCurrentPrice(1L, newPrice)

    verify { instrumentRepository.updateCurrentPrice(1L, newPrice) }
    verify { cacheInvalidationService.evictLivePriceCaches() }
  }

  @Test
  fun `should update current price to null and evict caches`() {
    every { instrumentRepository.updateCurrentPrice(1L, null) } returns Unit
    every { instrumentRepository.findById(1L) } returns Optional.of(testInstrument)

    instrumentService.updateCurrentPrice(1L, null)

    verify { instrumentRepository.updateCurrentPrice(1L, null) }
    verify { cacheInvalidationService.evictLivePriceCaches() }
  }

  @Test
  fun `should not rewrite transaction profits when the current price changes`() {
    every { instrumentRepository.updateCurrentPrice(1L, any()) } returns Unit
    every { instrumentRepository.findById(1L) } returns Optional.of(testInstrument)

    instrumentService.updateCurrentPrice(1L, BigDecimal("175.50"))

    verify(exactly = 0) { transactionProfitService.recalculateProfitsForInstrument(any()) }
  }

  @Test
  fun `should leave the stored price untouched when the new price differs only in scale`() {
    every { instrumentRepository.findById(1L) } returns Optional.of(testInstrument)

    instrumentService.updateCurrentPrice(1L, BigDecimal("150.0"))

    verify(exactly = 0) { instrumentRepository.updateCurrentPrice(any(), any()) }
    verify(exactly = 0) { cacheInvalidationService.evictLivePriceCaches() }
  }

  @Test
  fun `should leave a missing price untouched when none is stored`() {
    testInstrument.currentPrice = null
    every { instrumentRepository.findById(1L) } returns Optional.of(testInstrument)

    instrumentService.updateCurrentPrice(1L, null)

    verify(exactly = 0) { instrumentRepository.updateCurrentPrice(any(), any()) }
  }

  @Test
  fun `should evict nothing when the instrument is not found`() {
    every { instrumentRepository.findById(999L) } returns Optional.empty()

    instrumentService.updateCurrentPrice(999L, BigDecimal("175.50"))

    verify(exactly = 0) { cacheInvalidationService.evictLivePriceCaches() }
  }

  @Test
  fun `records the logo source with the time it changed`() {
    every { instrumentRepository.updateLogoSource(7L, LogoSource.LIGHTYEAR, NOW) } just runs

    instrumentService.updateLogoSource(7L, LogoSource.LIGHTYEAR)

    verify { instrumentRepository.updateLogoSource(7L, LogoSource.LIGHTYEAR, NOW) }
  }

  companion object {
    private val NOW = Instant.parse("2026-10-29T09:15:00Z")
  }
}
