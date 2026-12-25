package ee.tenman.portfolio.service.pricing

import ee.tenman.portfolio.domain.ProviderName
import ee.tenman.portfolio.repository.InstrumentRepository
import ee.tenman.portfolio.repository.SavedPrice
import ee.tenman.portfolio.service.infrastructure.CacheInvalidationService
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.temporal.ChronoUnit

@Service
class PriceRunService(
  private val instrumentRepository: InstrumentRepository,
  private val cacheInvalidationService: CacheInvalidationService,
  private val clock: Clock,
) {
  @Transactional(propagation = Propagation.REQUIRES_NEW)
  fun save(
    prices: Map<String, BigDecimal>,
    provider: ProviderName,
    date: LocalDate?,
  ): List<SavedPrice> {
    val saved = instrumentRepository.savePrices(prices, provider, Instant.now(clock).truncatedTo(ChronoUnit.HOURS), date)
    if (saved.any { it.changed }) cacheInvalidationService.evictLivePriceCaches()
    return saved
  }
}
