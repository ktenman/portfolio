package ee.tenman.portfolio.repository

import ee.tenman.portfolio.domain.EtfHolding
import jakarta.persistence.LockModeType
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Lock
import org.springframework.data.jpa.repository.Query
import org.springframework.data.repository.query.Param
import org.springframework.stereotype.Repository
import java.time.Instant
import java.util.Optional
import java.util.UUID

@Repository
interface EtfHoldingRepository : JpaRepository<EtfHolding, Long> {
  fun findByUuid(uuid: UUID): EtfHolding?

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("SELECT h FROM EtfHolding h WHERE h.id = :id")
  fun findByIdForUpdate(
    @Param("id") id: Long,
  ): Optional<EtfHolding>

  @Lock(LockModeType.PESSIMISTIC_WRITE)
  @Query("SELECT h FROM EtfHolding h WHERE h.uuid IN :uuids ORDER BY h.uuid")
  fun findAllByUuidForUpdate(
    @Param("uuids") uuids: Collection<UUID>,
  ): List<EtfHolding>

  @Query("SELECT h FROM EtfHolding h WHERE LOWER(h.name) = LOWER(:name) ORDER BY h.id ASC")
  fun findByNameIgnoreCase(
    @Param("name") name: String,
  ): EtfHolding?

  @Query("SELECT h FROM EtfHolding h WHERE LOWER(h.name) IN :foldedNames")
  fun findByFoldedNameIn(
    @Param("foldedNames") foldedNames: Collection<String>,
  ): List<EtfHolding>

  fun findByNameBlockKey(nameBlockKey: String): List<EtfHolding>

  @Query(
    """
    SELECT h.nameBlockKey FROM EtfHolding h
    WHERE h.nameBlockKey IS NOT NULL AND h.nameBlockKey <> ''
    GROUP BY h.nameBlockKey
    HAVING COUNT(h.id) > 1
  """,
  )
  fun findDuplicateBlockKeys(): List<String>

  fun findByTickerInOrNameBlockKeyIn(
    tickers: Collection<String>,
    nameBlockKeys: Collection<String>,
  ): List<EtfHolding>

  @Query(
    """
    SELECT h FROM EtfHolding h
    JOIN EtfPosition ep ON ep.holding.id = h.id
    WHERE h.sector IS NULL
      AND h.sectorFetchAttempts < :maxAttempts
    GROUP BY h.id
    ORDER BY MAX(ep.weightPercentage) DESC
  """,
  )
  fun findUnclassifiedSectorHoldings(
    @Param("maxAttempts") maxAttempts: Int,
  ): List<EtfHolding>

  @Query(
    """
    SELECT h FROM EtfHolding h
    JOIN EtfPosition ep ON ep.holding.id = h.id
    WHERE h.industry IS NULL
      AND h.industryFetchAttempts < :maxAttempts
    GROUP BY h.id
    ORDER BY MAX(ep.weightPercentage) DESC
  """,
  )
  fun findUnclassifiedIndustryHoldings(
    @Param("maxAttempts") maxAttempts: Int,
  ): List<EtfHolding>

  @Query(
    """
    SELECT h FROM EtfHolding h
    JOIN EtfPosition ep ON ep.holding.id = h.id
    WHERE (h.countryCode IS NULL OR h.countryCode = '')
      AND h.countryFetchAttempts < :maxAttempts
    GROUP BY h.id
    ORDER BY MAX(ep.weightPercentage) DESC
  """,
  )
  fun findUnclassifiedCountryHoldings(
    @Param("maxAttempts") maxAttempts: Int = 3,
  ): List<EtfHolding>

  @Query(
    """
    SELECT DISTINCT ep.etfInstrument.name
    FROM EtfPosition ep
    WHERE ep.holding.id = :holdingId
  """,
  )
  fun findEtfNamesForHolding(
    @Param("holdingId") holdingId: Long,
  ): List<String>

  @Query(
    """
    SELECT ep.holding.id, ep.etfInstrument.name
    FROM EtfPosition ep
    WHERE ep.holding.id IN :holdingIds
  """,
  )
  fun findEtfNamesForHoldings(
    @Param("holdingIds") holdingIds: List<Long>,
  ): List<Array<Any>>

  @Query(
    """
    WITH balances AS MATERIALIZED (
      SELECT pt.instrument.id AS instrumentId,
        SUM(CASE WHEN pt.transactionType = ee.tenman.portfolio.domain.TransactionType.BUY THEN pt.quantity ELSE -pt.quantity END) AS quantity
      FROM PortfolioTransaction pt
      GROUP BY pt.instrument.id
    )
    SELECT h FROM EtfHolding h
    JOIN EtfPosition ep ON ep.holding.id = h.id
    JOIN balances b ON b.instrumentId = ep.etfInstrument.id
    WHERE h.logoSource IS NULL
      AND (h.logoFetchAttempts < :maxAttempts OR h.logoSearchedAt < :retryBefore)
    GROUP BY h.id
    HAVING SUM(b.quantity) > 0.01
    ORDER BY MAX(ep.weightPercentage) DESC
  """,
  )
  fun findHoldingsWithoutLogosForCurrentPortfolio(
    @Param("maxAttempts") maxAttempts: Int,
    @Param("retryBefore") retryBefore: Instant,
  ): List<EtfHolding>

  @Query(
    """
    SELECT h FROM EtfHolding h
    WHERE h.industry IS NOT NULL
      AND (h.sector IS NULL OR h.industrySource = ee.tenman.portfolio.domain.IndustrySource.VANGUARD)
  """,
  )
  fun findHoldingsForSectorDerivation(): List<EtfHolding>
}
