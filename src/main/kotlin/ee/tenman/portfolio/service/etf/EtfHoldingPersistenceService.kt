package ee.tenman.portfolio.service.etf

import ee.tenman.portfolio.common.orNotFound
import ee.tenman.portfolio.common.orNull
import ee.tenman.portfolio.domain.AiModel
import ee.tenman.portfolio.domain.EtfHolding
import ee.tenman.portfolio.domain.GicsIndustry
import ee.tenman.portfolio.domain.HoldingBlockKey
import ee.tenman.portfolio.domain.IndustrySector
import ee.tenman.portfolio.domain.Instrument
import ee.tenman.portfolio.domain.SectorSource
import ee.tenman.portfolio.domain.foldCase
import ee.tenman.portfolio.dto.HoldingData
import ee.tenman.portfolio.dto.requireImportable
import ee.tenman.portfolio.repository.EtfHoldingRepository
import ee.tenman.portfolio.repository.EtfPositionRepository
import ee.tenman.portfolio.repository.InstrumentRepository
import ee.tenman.portfolio.repository.WeightedPosition
import org.slf4j.LoggerFactory
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Propagation
import org.springframework.transaction.annotation.Transactional
import java.time.Instant
import java.time.LocalDate

@Service
class EtfHoldingPersistenceService(
  private val instrumentRepository: InstrumentRepository,
  private val etfHoldingRepository: EtfHoldingRepository,
  private val etfPositionRepository: EtfPositionRepository,
) {
  private val log = LoggerFactory.getLogger(javaClass)

  @Transactional
  fun saveHoldings(
    etfSymbol: String,
    date: LocalDate,
    holdings: List<HoldingData>,
    reuseHints: Map<Int, Long> = emptyMap(),
  ): Map<String, EtfHolding> {
    holdings.requireImportable(etfSymbol, date)
    val etf = findOrCreateEtf(etfSymbol)
    log.info("Saving ${holdings.size} holdings for ETF $etfSymbol on $date")
    val resolved = resolveHoldings(holdings, reuseHints)
    val positions = sumPositions(resolved)
    etfPositionRepository.upsertPositions(etf.id, date, positions)
    etfPositionRepository.deleteMissingHoldings(etf.id, date, positions.map { it.holdingId }.toSet())
    log.info("Saved ${holdings.size} holdings as ${positions.size} positions for ETF $etfSymbol on $date")
    return resolved.associate { (holdingData, holding) -> holdingData.name to holding }
  }

  private fun resolveHoldings(
    holdings: List<HoldingData>,
    reuseHints: Map<Int, Long>,
  ): List<Pair<HoldingData, EtfHolding>> {
    val hinted = etfHoldingRepository.findAllById(reuseHints.values).associateBy { it.id }
    val named = etfHoldingRepository.findByFoldedNameIn(holdings.map { foldCase(it.name) }).associateBy { foldCase(it.name) }
    return holdings.mapIndexed { index, holdingData ->
      holdingData to resolveHolding(holdingData, hinted[reuseHints[index]] ?: named[foldCase(holdingData.name)])
    }
  }

  private fun sumPositions(resolved: List<Pair<HoldingData, EtfHolding>>): List<WeightedPosition> =
    resolved
      .groupBy({ (_, holding) -> holding.id }, { (holdingData, _) -> holdingData })
      .map { (holdingId, rows) -> WeightedPosition(holdingId, rows.sumOf { it.weight }, rows.minOf { it.rank }) }

  private fun resolveHolding(
    holdingData: HoldingData,
    existing: EtfHolding?,
  ): EtfHolding {
    if (existing != null) {
      applySourceFields(
        existing,
        holdingData.ticker,
        holdingData.sector,
        holdingData.countryCode,
        holdingData.countryName,
        holdingData.sectorSource,
        holdingData.industry,
      )
      return existing
    }
    return findOrCreateHolding(
      holdingData.name,
      holdingData.ticker,
      holdingData.sector,
      holdingData.countryCode,
      holdingData.countryName,
      holdingData.sectorSource,
      holdingData.industry,
    )
  }

  @Transactional
  fun findOrCreateHolding(
    name: String,
    ticker: String?,
    sector: String? = null,
    countryCode: String? = null,
    countryName: String? = null,
    sectorSource: SectorSource? = null,
    industry: GicsIndustry? = null,
  ): EtfHolding {
    val existing = etfHoldingRepository.findByNameIgnoreCase(name)
    if (existing != null) {
      applySourceFields(existing, ticker, sector, countryCode, countryName, sectorSource, industry)
      return existing
    }
    log.debug("Creating new holding: name='$name', ticker='$ticker'")
    val holding = EtfHolding(name = name, ticker = ticker, countryCode = countryCode, countryName = countryName, industry = industry)
    updateSectorFromSource(holding, sector, sectorSource)
    return etfHoldingRepository.save(holding)
  }

  @Transactional(readOnly = true)
  fun findCandidates(holdings: List<HoldingData>): List<EtfHolding> =
    etfHoldingRepository.findByTickerInOrNameBlockKeyIn(
      holdings.mapNotNull { it.ticker }.filter { it.isNotBlank() }.toSet(),
      holdings.map { HoldingBlockKey.of(it.name) }.filter { it.isNotEmpty() }.toSet(),
    )

  private fun applySourceFields(
    holding: EtfHolding,
    ticker: String?,
    sector: String?,
    countryCode: String?,
    countryName: String?,
    sectorSource: SectorSource?,
    industry: GicsIndustry?,
  ) {
    updateTickerIfMissing(holding, ticker)
    updateSectorFromSource(holding, sector, sectorSource)
    updateCountryFromSourceIfMissing(holding, countryCode, countryName)
    updateIndustryIfMissing(holding, industry)
  }

  fun hasHoldingsForDate(
    etfSymbol: String,
    date: LocalDate,
  ): Boolean =
    instrumentRepository
      .findBySymbol(etfSymbol)
      .map { etfPositionRepository.countByEtfInstrumentIdAndDate(it.id, date) > 0 }
      .orElse(false)

  @Transactional
  fun saveHolding(holding: EtfHolding): EtfHolding = etfHoldingRepository.save(holding)

  @Transactional(readOnly = true)
  fun findUnclassifiedHoldingIds(): List<Long> =
    etfHoldingRepository
      .findUnclassifiedSectorHoldings(MAX_SECTOR_FETCH_ATTEMPTS)
      .map { it.id }

  @Transactional(readOnly = true)
  fun findUnclassifiedByCountryHoldingIds(maxAttempts: Int = MAX_COUNTRY_FETCH_ATTEMPTS): List<Long> =
    etfHoldingRepository
      .findUnclassifiedCountryHoldings(maxAttempts)
      .map { it.id }

  companion object {
    const val MAX_COUNTRY_FETCH_ATTEMPTS = 3
    const val MAX_SECTOR_FETCH_ATTEMPTS = 3
  }

  @Transactional(readOnly = true)
  fun findById(id: Long): EtfHolding? = etfHoldingRepository.findById(id).orNull()

  @Transactional(readOnly = true)
  fun findEtfNamesForHolding(holdingId: Long): List<String> = etfHoldingRepository.findEtfNamesForHolding(holdingId)

  @Transactional(readOnly = true)
  fun findEtfNamesForHoldings(holdingIds: List<Long>): Map<Long, List<String>> {
    if (holdingIds.isEmpty()) return emptyMap()
    return etfHoldingRepository
      .findEtfNamesForHoldings(holdingIds)
      .groupBy({ (it[0] as Long) }, { it[1] as String })
      .mapValues { it.value.distinct() }
  }

  @Transactional(readOnly = true)
  fun findAllByIds(ids: List<Long>): List<EtfHolding> = etfHoldingRepository.findAllById(ids)

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  fun updateSector(
    holdingId: Long,
    sector: IndustrySector,
    classifiedByModel: AiModel? = null,
  ) {
    val holding = etfHoldingRepository.findById(holdingId).orNotFound(holdingId)
    if (!holding.acceptsSectorFrom(SectorSource.LLM)) return
    holding.sector = sector
    holding.classifiedByModel = classifiedByModel
    holding.sectorSource = SectorSource.LLM
    etfHoldingRepository.save(holding)
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  fun incrementCountryFetchAttempts(holdingId: Long) {
    val holding = etfHoldingRepository.findById(holdingId).orNotFound(holdingId)
    holding.countryFetchAttempts++
    etfHoldingRepository.save(holding)
    log.info("Incremented country fetch attempts for holding id=$holdingId to ${holding.countryFetchAttempts}")
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  fun incrementSectorFetchAttempts(holdingId: Long) {
    val holding = etfHoldingRepository.findById(holdingId).orNotFound(holdingId)
    holding.sectorFetchAttempts++
    etfHoldingRepository.save(holding)
    log.info("Incremented sector fetch attempts for holding id=$holdingId to ${holding.sectorFetchAttempts}")
  }

  @Transactional(propagation = Propagation.REQUIRES_NEW)
  fun incrementLogoFetchAttempts(
    holdingId: Long,
    searchedAt: Instant,
  ) {
    val holding = etfHoldingRepository.findById(holdingId).orNotFound(holdingId)
    holding.logoFetchAttempts++
    holding.logoSearchedAt = searchedAt
    etfHoldingRepository.save(holding)
    log.info("Incremented logo fetch attempts for holding id=$holdingId to ${holding.logoFetchAttempts}")
  }

  private fun findOrCreateEtf(symbol: String): Instrument =
    instrumentRepository.findBySymbol(symbol).orElseGet {
      val matches = instrumentRepository.findBySymbolContaining(symbol)
      check(matches.isNotEmpty()) { "Instrument $symbol not found in database" }
      if (matches.size > 1) log.warn("Multiple instruments found for symbol $symbol: ${matches.map { it.symbol }}")
      matches.first()
    }

  private fun updateSectorFromSource(
    holding: EtfHolding,
    sourceSector: String?,
    sourceType: SectorSource?,
  ) {
    if (sourceType != SectorSource.LIGHTYEAR) return
    if (!holding.acceptsSectorFrom(sourceType)) return
    val canonicalSector = sourceSector?.let { IndustrySector.fromDisplayName(it) } ?: return
    log.info("Updating sector from source for '${holding.name}': ${canonicalSector.displayName}")
    holding.sector = canonicalSector
    holding.sectorSource = SectorSource.LIGHTYEAR
    holding.classifiedByModel = null
  }

  private fun updateCountryFromSourceIfMissing(
    holding: EtfHolding,
    sourceCountryCode: String?,
    sourceCountryName: String?,
  ) {
    if (!holding.countryCode.isNullOrBlank()) return
    if (sourceCountryCode.isNullOrBlank() || sourceCountryName.isNullOrBlank()) return
    log.info("Updating country from source for '${holding.name}': $sourceCountryCode ($sourceCountryName)")
    holding.countryCode = sourceCountryCode
    holding.countryName = sourceCountryName
  }

  private fun updateTickerIfMissing(
    holding: EtfHolding,
    ticker: String?,
  ) {
    if (ticker.isNullOrBlank()) return
    if (!holding.ticker.isNullOrBlank()) return
    log.info("Updating ticker for '${holding.name}': $ticker")
    holding.ticker = ticker
  }

  private fun updateIndustryIfMissing(
    holding: EtfHolding,
    industry: GicsIndustry?,
  ) {
    if (industry == null) return
    if (holding.industry != null) return
    holding.industry = industry
  }
}
