package ee.tenman.portfolio.service.summary

import ee.tenman.portfolio.domain.DailyPricePoint
import ee.tenman.portfolio.domain.Platform
import ee.tenman.portfolio.dto.AnnualWindowDto
import ee.tenman.portfolio.dto.AnnualWindowsDto
import ee.tenman.portfolio.model.InstrumentSnapshot
import ee.tenman.portfolio.repository.DailyPriceRepository
import ee.tenman.portfolio.service.instrument.InstrumentSnapshotService
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.math.RoundingMode
import java.time.Clock
import java.time.LocalDate
import java.time.temporal.ChronoUnit
import kotlin.math.pow

@Service
class PortfolioAnnualWindowService(
  private val instrumentSnapshotService: InstrumentSnapshotService,
  private val dailyPriceRepository: DailyPriceRepository,
  private val clock: Clock,
) {
  @Transactional(readOnly = true)
  fun calculate(platforms: List<Platform>?): AnnualWindowsDto {
    val today = LocalDate.now(clock)
    val windows = XirrWindowDefinition.entries
    val held =
      instrumentSnapshotService
        .getAllSnapshots(platforms?.map { it.name })
        .filter { it.quantity > BigDecimal.ZERO && (it.instrument.currentPrice ?: BigDecimal.ZERO) > BigDecimal.ZERO }
    val totalCurrentValue = held.sumOf { it.currentValue }
    if (held.isEmpty() || totalCurrentValue <= BigDecimal.ZERO) {
      return AnnualWindowsDto(windows.map { notAvailable(it.label) })
    }
    val prices = findOpeningPrices(held, today)
    val rows = windows.map { window -> calculateWindow(window, today, held, totalCurrentValue, prices) }
    return AnnualWindowsDto(rows)
  }

  private fun findOpeningPrices(
    held: List<InstrumentSnapshot>,
    today: LocalDate,
  ): Map<Long, List<DailyPricePoint>> =
    dailyPriceRepository
      .findLatestPricePointsOnDates(held.map { it.instrument.id }, XirrWindowDefinition.entries.map { it.start(today) })
      .groupBy { it.instrumentId }

  private fun calculateWindow(
    window: XirrWindowDefinition,
    today: LocalDate,
    held: List<InstrumentSnapshot>,
    totalCurrentValue: BigDecimal,
    prices: Map<Long, List<DailyPricePoint>>,
  ): AnnualWindowDto {
    val targetStart = window.start(today)
    val perInstrument =
      held.mapNotNull { snapshot ->
        prices[snapshot.instrument.id]
          .orEmpty()
          .filter { it.entryDate <= targetStart }
          .maxByOrNull { it.entryDate }
          ?.let { AnnualOpeningQuote(snapshot, it.entryDate, it.closePrice) }
      }
    val effectiveStart = perInstrument.maxOfOrNull { it.priceDate }
    if (perInstrument.size != held.size ||
      effectiveStart == null ||
      !effectiveStart.isBefore(today)
    ) {
      return notAvailable(window.label)
    }
    val portfolioValueAtStart =
      perInstrument.sumOf { quote -> quote.snapshot.quantity.multiply(quote.price) }
    val days = ChronoUnit.DAYS.between(effectiveStart, today).toDouble()
    val totalReturn =
      if (portfolioValueAtStart > BigDecimal.ZERO) {
        totalCurrentValue.toDouble() / portfolioValueAtStart.toDouble()
      } else {
        0.0
      }
    if (days < MIN_DAYS || totalReturn <= 0.0) return notAvailable(window.label)
    val annualized = totalReturn.pow(DAYS_PER_YEAR / days) - 1.0
    return AnnualWindowDto(
      period = window.label,
      fromDate = effectiveStart,
      annualReturn = BigDecimal(annualized).setScale(SCALE, RoundingMode.HALF_UP),
    )
  }

  private fun notAvailable(label: String) = AnnualWindowDto(period = label, fromDate = null, annualReturn = null)

  companion object {
    private const val SCALE = 6
    private const val DAYS_PER_YEAR = 365.25
    private const val MIN_DAYS = 7L
  }
}
