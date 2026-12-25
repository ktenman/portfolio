package ee.tenman.portfolio.service.pricing

import ee.tenman.portfolio.domain.ProviderName
import ee.tenman.portfolio.repository.InstrumentRepository
import ee.tenman.portfolio.repository.SavedPrice
import ee.tenman.portfolio.service.infrastructure.CacheInvalidationService
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

class PriceRunServiceTest {
  private val instrumentRepository = mockk<InstrumentRepository>()
  private val cacheInvalidationService = mockk<CacheInvalidationService>(relaxed = true)
  private val clock = Clock.fixed(Instant.parse("2024-01-15T14:35:20Z"), ZoneOffset.UTC)
  private val service = PriceRunService(instrumentRepository, cacheInvalidationService, clock)
  private val prices = mapOf("Tartu" to BigDecimal("150.25"), "Võlta" to BigDecimal("2800.50"))
  private val today = LocalDate.of(2024, 1, 15)

  @Test
  fun `should save the prices of a run under the hour it runs in`() {
    every { instrumentRepository.savePrices(any(), any(), any(), any()) } returns emptyList()

    service.save(prices, ProviderName.LIGHTYEAR, today)

    verify { instrumentRepository.savePrices(prices, ProviderName.LIGHTYEAR, Instant.parse("2024-01-15T14:00:00Z"), today) }
  }

  @Test
  fun `should clear the live price caches when one price of a run changed`() {
    every { instrumentRepository.savePrices(any(), any(), any(), any()) } returns
      listOf(SavedPrice("Tartu", false), SavedPrice("Võlta", true))

    service.save(prices, ProviderName.LIGHTYEAR, today)

    verify { cacheInvalidationService.evictLivePriceCaches() }
  }

  @Test
  fun `should keep the live price caches when no price of a run changed`() {
    every { instrumentRepository.savePrices(any(), any(), any(), any()) } returns
      listOf(SavedPrice("Tartu", false), SavedPrice("Võlta", false))

    service.save(prices, ProviderName.LIGHTYEAR, today)

    verify(exactly = 0) { cacheInvalidationService.evictLivePriceCaches() }
  }
}
