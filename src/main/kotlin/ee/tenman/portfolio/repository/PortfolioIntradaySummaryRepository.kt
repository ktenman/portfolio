package ee.tenman.portfolio.repository

import ee.tenman.portfolio.domain.PortfolioIntradaySummary
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.stereotype.Repository
import java.math.BigDecimal
import java.time.Instant

@Repository
interface PortfolioIntradaySummaryRepository : JpaRepository<PortfolioIntradaySummary, Long> {
  @Modifying
  @Query(
    """
    INSERT INTO portfolio_intraday_summary
      (captured_at, platform_key, total_value, xirr_annual_return, total_profit, created_at, updated_at, version)
    VALUES (:capturedAt, :platformKey, :totalValue, :xirrAnnualReturn, :totalProfit, NOW(), NOW(), 0)
    ON CONFLICT (captured_at, platform_key)
    DO UPDATE SET
      total_value = :totalValue,
      xirr_annual_return = :xirrAnnualReturn,
      total_profit = :totalProfit,
      updated_at = NOW(),
      version = portfolio_intraday_summary.version + 1
    """,
    nativeQuery = true,
  )
  fun upsert(
    capturedAt: Instant,
    platformKey: String,
    totalValue: BigDecimal,
    xirrAnnualReturn: BigDecimal,
    totalProfit: BigDecimal,
  )

  @Query(
    """
    SELECT s.*
    FROM generate_series(
      date_bin(:bucketSeconds * INTERVAL '1 second', :from, TIMESTAMPTZ 'epoch'), :until, :bucketSeconds * INTERVAL '1 second'
    ) AS b(start)
    JOIN LATERAL (
      SELECT *
      FROM portfolio_intraday_summary
      WHERE platform_key = :platformKey
        AND captured_at >= greatest(b.start, :from)
        AND captured_at < b.start + :bucketSeconds * INTERVAL '1 second'
      ORDER BY captured_at DESC
      LIMIT 1
    ) s ON true
    ORDER BY s.captured_at
    """,
    nativeQuery = true,
  )
  fun findBucketed(
    from: Instant,
    until: Instant,
    bucketSeconds: Long,
    platformKey: String,
  ): List<PortfolioIntradaySummary>

  @Modifying
  @Query("DELETE FROM portfolio_intraday_summary WHERE captured_at < :cutoff", nativeQuery = true)
  fun deleteOlderThan(cutoff: Instant)
}
