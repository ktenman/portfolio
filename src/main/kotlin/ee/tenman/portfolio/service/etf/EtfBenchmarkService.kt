package ee.tenman.portfolio.service.etf

import ee.tenman.portfolio.dto.BenchmarkHoldingDto
import ee.tenman.portfolio.model.holding.HoldingKey
import ee.tenman.portfolio.model.holding.HoldingValue
import ee.tenman.portfolio.model.holding.toHoldingData
import ee.tenman.portfolio.repository.EtfPositionRepository
import ee.tenman.portfolio.repository.InstrumentRepository
import ee.tenman.portfolio.util.LogSanitizerUtil
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.math.RoundingMode

@Service
class EtfBenchmarkService(
  private val instrumentRepository: InstrumentRepository,
  private val etfPositionRepository: EtfPositionRepository,
  private val holdingAggregationService: HoldingAggregationService,
) {
  private val log = LoggerFactory.getLogger(javaClass)

  @Transactional(readOnly = true)
  fun getBenchmarkHoldings(symbol: String): List<BenchmarkHoldingDto> {
    val benchmark = instrumentRepository.findBySymbol(symbol).orElse(null)
    if (benchmark == null) {
      log.warn("Benchmark instrument not found for symbol ${LogSanitizerUtil.sanitize(symbol)}")
      return emptyList()
    }
    val positions =
      etfPositionRepository
        .findLatestHoldingRowsByEtfIds(listOf(benchmark.id))
        .sortedByDescending { it.weightPercentage }
        .filter { it.weightPercentage > BigDecimal.ZERO }
    if (positions.isEmpty()) {
      log.warn("Benchmark ${LogSanitizerUtil.sanitize(symbol)} has no weighted positions to compare against")
      return emptyList()
    }
    val holdings =
      holdingAggregationService.aggregateHoldings(
        positions.map { it.toHoldingData(it.weightPercentage, symbol, emptySet()) },
      )
    val capturedWeight = holdings.values.sumOf { it.totalValue }
    log.info("Benchmark ${LogSanitizerUtil.sanitize(symbol)} captures $capturedWeight% of fund weight across ${holdings.size} holdings")
    return holdings
      .map { (key, value) -> toBenchmarkDto(key, value, capturedWeight) }
      .sortedByDescending { it.percentageOfTotal }
  }

  private fun toBenchmarkDto(
    key: HoldingKey,
    value: HoldingValue,
    capturedWeight: BigDecimal,
  ) = BenchmarkHoldingDto(
    holdingName = key.name,
    percentageOfTotal =
      value.totalValue
        .multiply(BigDecimal(100))
        .divide(capturedWeight, 4, RoundingMode.HALF_UP),
    holdingSector = key.sector,
    holdingIndustry = key.industry,
    holdingCountryCode = key.countryCode,
    holdingCountryName = key.countryName,
  )
}
