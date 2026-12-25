package ee.tenman.portfolio.repository

import ee.tenman.portfolio.domain.ProviderName
import org.springframework.jdbc.core.simple.JdbcClient
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneOffset

data class SavedPrice(
  val symbol: String,
  val changed: Boolean,
)

interface PriceRunQueries {
  fun savePrices(
    prices: Map<String, BigDecimal>,
    provider: ProviderName,
    hour: Instant,
    date: LocalDate?,
  ): List<SavedPrice>
}

class PriceRunQueriesImpl(
  private val jdbcClient: JdbcClient,
) : PriceRunQueries {
  override fun savePrices(
    prices: Map<String, BigDecimal>,
    provider: ProviderName,
    hour: Instant,
    date: LocalDate?,
  ): List<SavedPrice> =
    jdbcClient
      .sql(
        """
        WITH priced AS (
          SELECT i.id, i.symbol, p.price::numeric(22, 12) AS price, p.price::numeric(20, 10) AS hourly_price,
            i.current_price IS DISTINCT FROM p.price::numeric(22, 12) AS changed, :hour::timestamptz AS hour, :date::date AS date
          FROM unnest(ARRAY[:symbols]::text[], ARRAY[:prices]::numeric[]) AS p(symbol, price)
          JOIN instrument i ON i.symbol = p.symbol
        ), repriced AS (
          UPDATE instrument i SET current_price = p.price
          FROM priced p
          WHERE i.id = p.id AND p.changed
        ), hourly AS (
          UPDATE price_snapshot s SET price = p.hourly_price, updated_at = NOW(), version = s.version + 1
          FROM priced p
          WHERE s.instrument_id = p.id AND s.provider_name = :provider AND s.snapshot_hour = p.hour AND s.price <> p.hourly_price
        ), first_hourly AS (
          INSERT INTO price_snapshot (instrument_id, provider_name, snapshot_hour, price, created_at, updated_at, version)
          SELECT p.id, :provider, p.hour, p.hourly_price, NOW(), NOW(), 0
          FROM priced p
          WHERE NOT EXISTS (
            SELECT 1 FROM price_snapshot s WHERE s.instrument_id = p.id AND s.provider_name = :provider AND s.snapshot_hour = p.hour
          )
          ON CONFLICT (instrument_id, provider_name, snapshot_hour) DO NOTHING
        ), daily AS (
          UPDATE daily_price d SET open_price = p.price, high_price = p.price, low_price = p.price, close_price = p.price, volume = NULL,
            updated_at = NOW(), version = d.version + 1
          FROM priced p
          WHERE d.instrument_id = p.id AND d.entry_date = p.date AND d.provider_name = :provider
            AND (d.open_price, d.high_price, d.low_price, d.close_price, d.volume) IS DISTINCT FROM (p.price, p.price, p.price, p.price, NULL)
        ), first_daily AS (
          INSERT INTO daily_price
            (instrument_id, entry_date, provider_name, open_price, high_price, low_price, close_price, created_at, updated_at, version)
          SELECT p.id, p.date, :provider, p.price, p.price, p.price, p.price, NOW(), NOW(), 0
          FROM priced p
          WHERE p.date IS NOT NULL AND NOT EXISTS (
            SELECT 1 FROM daily_price d WHERE d.instrument_id = p.id AND d.entry_date = p.date AND d.provider_name = :provider
          )
          ON CONFLICT (instrument_id, entry_date, provider_name) DO NOTHING
        )
        SELECT symbol, changed FROM priced
        """,
      ).param("symbols", prices.keys)
      .param("prices", prices.values)
      .param("provider", provider.name)
      .param("hour", hour.atOffset(ZoneOffset.UTC))
      .param("date", date)
      .query { row, _ -> SavedPrice(row.getString(1), row.getBoolean(2)) }
      .list()
}
