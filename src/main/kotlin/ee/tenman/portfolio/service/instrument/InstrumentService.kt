package ee.tenman.portfolio.service.instrument

import ee.tenman.portfolio.common.orNotFound
import ee.tenman.portfolio.common.orNull
import ee.tenman.portfolio.domain.Currency
import ee.tenman.portfolio.domain.Instrument
import ee.tenman.portfolio.domain.LogoSource
import ee.tenman.portfolio.domain.ProviderName
import ee.tenman.portfolio.domain.TimeRange
import ee.tenman.portfolio.model.InstrumentSnapshot
import ee.tenman.portfolio.model.InstrumentSnapshotsWithPortfolioXirr
import ee.tenman.portfolio.repository.InstrumentRepository
import ee.tenman.portfolio.service.infrastructure.CacheInvalidationService
import ee.tenman.portfolio.service.transaction.TransactionProfitService
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant

@Service
class InstrumentService(
  private val instrumentRepository: InstrumentRepository,
  private val transactionProfitService: TransactionProfitService,
  private val instrumentSnapshotService: InstrumentSnapshotService,
  private val cacheInvalidationService: CacheInvalidationService,
  private val clock: Clock,
) {
  @Transactional(readOnly = true)
  fun getInstrumentById(id: Long): Instrument = instrumentRepository.findById(id).orNotFound(id)

  @Transactional
  fun saveInstrument(instrument: Instrument): Instrument {
    val saved = instrumentRepository.save(instrument)
    transactionProfitService.recalculateProfitsForInstrument(saved.id)
    cacheInvalidationService.evictAllRelatedCaches()
    return saved
  }

  @Transactional
  fun deleteInstrument(id: Long) = instrumentRepository.deleteById(id)

  @Transactional(readOnly = true)
  fun getAllInstrumentsWithoutFiltering(): List<Instrument> = instrumentRepository.findAll()

  @Transactional(readOnly = true)
  fun getInstrumentsByProvider(provider: ProviderName): List<Instrument> = instrumentRepository.findByProviderName(provider)

  @Transactional(readOnly = true)
  fun getAllInstrumentSnapshots(): List<InstrumentSnapshot> = instrumentSnapshotService.getAllSnapshots()

  @Transactional(readOnly = true)
  fun getAllInstrumentSnapshots(platforms: List<String>?): List<InstrumentSnapshot> = instrumentSnapshotService.getAllSnapshots(platforms)

  @Transactional(readOnly = true)
  fun getAllInstrumentSnapshots(
    platforms: List<String>?,
    period: TimeRange?,
  ): List<InstrumentSnapshot> = instrumentSnapshotService.getAllSnapshots(platforms, period)

  @Transactional(readOnly = true)
  fun getAllInstrumentSnapshotsWithPortfolioXirr(
    platforms: List<String>?,
    period: TimeRange?,
  ): InstrumentSnapshotsWithPortfolioXirr = instrumentSnapshotService.getAllSnapshotsWithPortfolioXirr(platforms, period)

  @Transactional
  fun updateCurrentPrice(
    instrumentId: Long,
    price: BigDecimal?,
  ) {
    val instrument = instrumentRepository.findById(instrumentId).orNull() ?: return
    if (compareValues(instrument.currentPrice, price) == 0) return
    instrumentRepository.updateCurrentPrice(instrumentId, price)
    cacheInvalidationService.evictLivePriceCaches()
  }

  @Transactional
  fun updateProviderExternalId(
    symbol: String,
    providerExternalId: String,
  ) {
    instrumentRepository.updateProviderExternalId(symbol, providerExternalId)
  }

  @Transactional
  fun updateLogoSource(
    instrumentId: Long,
    logoSource: LogoSource,
  ) {
    instrumentRepository.updateLogoSource(instrumentId, logoSource, Instant.now(clock))
  }

  @Transactional
  fun updateTer(
    instrumentId: Long,
    ter: BigDecimal?,
  ) {
    instrumentRepository.updateTer(instrumentId, ter)
  }

  @Transactional
  fun updateFundCurrency(
    instrumentId: Long,
    fundCurrency: Currency?,
  ) {
    instrumentRepository.updateFundCurrency(instrumentId, fundCurrency)
    cacheInvalidationService.evictDiversificationEtfsCache()
  }

  @Transactional
  fun updateXirrAnnualReturn(
    instrumentId: Long,
    xirr: BigDecimal?,
  ) {
    instrumentRepository.updateXirrAnnualReturn(instrumentId, xirr)
  }
}
