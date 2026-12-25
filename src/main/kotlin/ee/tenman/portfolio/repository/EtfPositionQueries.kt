package ee.tenman.portfolio.repository

import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.time.LocalDate

data class WeightedPosition(
  val holdingId: Long,
  val weight: BigDecimal,
  val rank: Int,
)

interface EtfPositionQueries {
  fun upsertPositions(
    etfInstrumentId: Long,
    snapshotDate: LocalDate,
    positions: List<WeightedPosition>,
  )
}

class EtfPositionQueriesImpl(
  private val jdbcClient: JdbcClient,
) : EtfPositionQueries {
  override fun upsertPositions(
    etfInstrumentId: Long,
    snapshotDate: LocalDate,
    positions: List<WeightedPosition>,
  ) {
    jdbcClient
      .sql(
        """
        INSERT INTO etf_position AS stored (etf_instrument_id, holding_id, snapshot_date, weight_percentage, position_rank)
        SELECT :etfInstrumentId, p.holding_id, :snapshotDate, p.weight, p.rank
        FROM unnest(ARRAY[:holdingIds]::bigint[], ARRAY[:weights]::numeric[], ARRAY[:ranks]::integer[]) AS p(holding_id, weight, rank)
        ON CONFLICT (etf_instrument_id, holding_id, snapshot_date) DO UPDATE
        SET weight_percentage = EXCLUDED.weight_percentage, position_rank = EXCLUDED.position_rank, updated_at = NOW(), version = stored.version + 1
        WHERE (stored.weight_percentage, stored.position_rank) IS DISTINCT FROM (EXCLUDED.weight_percentage, EXCLUDED.position_rank)
        """,
      ).param("etfInstrumentId", etfInstrumentId)
      .param("snapshotDate", snapshotDate)
      .param("holdingIds", positions.map { it.holdingId })
      .param("weights", positions.map { it.weight })
      .param("ranks", positions.map { it.rank })
      .update()
  }
}
