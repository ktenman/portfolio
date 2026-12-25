package ee.tenman.portfolio.service.pricing

import ee.tenman.portfolio.domain.ProviderName
import ee.tenman.portfolio.exception.EntityNotFoundException
import ee.tenman.portfolio.exception.PriceRefreshException
import ee.tenman.portfolio.model.CollectionRun
import ee.tenman.portfolio.repository.SavedPrice
import ee.tenman.portfolio.scheduler.MarketPhaseDetectionService
import org.slf4j.Logger
import org.springframework.stereotype.Component
import java.math.BigDecimal
import java.time.Clock
import java.time.LocalDate

@Component
class PriceUpdateProcessor(
  private val marketPhaseDetectionService: MarketPhaseDetectionService,
  private val clock: Clock,
  private val priceRunService: PriceRunService,
) {
  fun processPriceUpdates(
    provider: ProviderName,
    log: Logger,
    fetchPrices: () -> Map<String, BigDecimal>,
    run: CollectionRun,
  ) {
    log.info("Starting $provider price update execution")
    val isWeekend = marketPhaseDetectionService.isWeekendPhase()
    if (isWeekend) log.info("Skipping daily price save - weekend detected")
    run.expected.forEach { run.attempted(it) }
    val fetched = fetchPrices()
    val requested = run.expected.size
    val prices = fetched.filterValues { it > BigDecimal.ZERO }
    (fetched.keys - prices.keys).forEach { run.failed(it, IllegalArgumentException("Nonpositive price for $it")) }
    prices.keys.forEach { run.fetched(it) }
    val saved =
      save(prices, provider, LocalDate.now(clock).takeUnless { isWeekend }, log) { symbol, error ->
        log.warn("Failed to persist $provider price for $symbol: ${error.message}")
        run.failed(symbol, error)
      }
    saved.forEach { run.persisted(it.symbol, it.changed) }
    if (saved.size == requested && saved.size == fetched.size) {
      log.info("Successfully Updated current prices for ${saved.size}/${fetched.size} instruments")
      return
    }
    val summary =
      "$provider price refresh incomplete: requested=$requested, fetched=${fetched.size}, " +
        "persisted=${saved.size}, failed=${requested - saved.size}"
    if (saved.isEmpty()) throw PriceRefreshException(summary)
    log.warn(summary)
  }

  private fun save(
    prices: Map<String, BigDecimal>,
    provider: ProviderName,
    date: LocalDate?,
    log: Logger,
    fail: (String, Throwable) -> Unit,
  ): List<SavedPrice> {
    if (prices.isEmpty()) return emptyList()
    val saved =
      runCatching { priceRunService.save(prices, provider, date) }.getOrElse { error ->
        if (prices.size == 1) {
          fail(prices.keys.single(), error)
          return emptyList()
        }
        log.warn("Failed to persist ${prices.size} $provider prices together, saving them one by one", error)
        return prices.toList().flatMap { save(mapOf(it), provider, date, log, fail) }
      }
    val missing = prices.keys - saved.map { it.symbol }.toSet()
    missing.forEach { fail(it, EntityNotFoundException("Instrument not found with symbol: $it")) }
    return saved
  }
}
