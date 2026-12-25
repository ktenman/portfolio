package ee.tenman.portfolio.repository

import ch.tutteli.atrium.api.fluent.en_GB.toContainExactly
import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.fluent.en_GB.toEqualNumerically
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.configuration.IntegrationTest
import ee.tenman.portfolio.domain.Instrument
import ee.tenman.portfolio.domain.ProviderName
import jakarta.annotation.Resource
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.JdbcTemplate
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate

@IntegrationTest
class PriceRunQueriesIT {
  @Resource
  private lateinit var instruments: InstrumentRepository

  @Resource
  private lateinit var snapshots: PriceSnapshotRepository

  @Resource
  private lateinit var dailyPrices: DailyPriceRepository

  @Resource
  private lateinit var jdbc: JdbcTemplate

  @Test
  fun `should store the current price of every instrument in the run`() {
    fund("ÕUN", "PIRN")
    save("ÕUN" to "12.34", "PIRN" to "56.78")
    expect(instruments.findAll().associate { it.symbol to it.currentPrice?.stripTrailingZeros()?.toPlainString() })
      .toEqual(mapOf("ÕUN" to "12.34", "PIRN" to "56.78"))
  }

  @Test
  fun `should report which prices changed`() {
    fund("ÕUN", "PIRN")
    save("ÕUN" to "12.34", "PIRN" to "56.78")
    val saved = save("ÕUN" to "12.3400", "PIRN" to "56.79")
    expect(saved.associate { it.symbol to it.changed }).toEqual(mapOf("ÕUN" to false, "PIRN" to true))
  }

  @Test
  fun `should leave out a symbol without an instrument`() {
    fund("ÕUN")
    expect(save("ÕUN" to "12.34", "PUUDU" to "1.00").map { it.symbol }).toContainExactly("ÕUN")
  }

  @Test
  fun `should store the hourly price`() {
    fund("ÕUN")
    save("ÕUN" to "12.34")
    expect(snapshots.findAll().single().price).toEqualNumerically(BigDecimal("12.34"))
  }

  @Test
  fun `should replace the hourly price within the hour`() {
    fund("ÕUN")
    save("ÕUN" to "12.34")
    save("ÕUN" to "12.35")
    expect(snapshots.findAll().single().price).toEqualNumerically(BigDecimal("12.35"))
  }

  @Test
  fun `should store the daily price`() {
    fund("ÕUN")
    save("ÕUN" to "12.34")
    expect(dailyPrices.findAll().single().openPrice!!).toEqualNumerically(BigDecimal("12.34"))
  }

  @Test
  fun `should replace the daily price within the day`() {
    fund("ÕUN")
    save("ÕUN" to "12.34")
    save("ÕUN" to "12.35")
    expect(dailyPrices.findAll().single().closePrice).toEqualNumerically(BigDecimal("12.35"))
  }

  @Test
  fun `should store no daily price without a date`() {
    fund("ÕUN")
    instruments.savePrices(mapOf("ÕUN" to BigDecimal("12.34")), ProviderName.LIGHTYEAR, HOUR, null)
    expect(dailyPrices.findAll()).toEqual(emptyList())
  }

  @Test
  fun `should leave every row untouched when finer prices round to the stored ones`() {
    fund("ÕUN")
    save("ÕUN" to "12.34567890123456")
    save("ÕUN" to "12.34567890123456")
    expect(versions()).toEqual(listOf(0L, 0L))
  }

  @Test
  fun `should leave the rows unlocked when the same prices are saved again`() {
    fund("ÕUN")
    save("ÕUN" to "12.34")
    save("ÕUN" to "12.34")
    expect(TABLES.map { xmax(jdbc, it) }).toEqual(listOf(0L, 0L))
  }

  @Test
  fun `should not consume ids when the same prices are saved again`() {
    fund("ÕUN")
    save("ÕUN" to "12.34")
    val ids = lastIds()
    save("ÕUN" to "12.34")
    expect(lastIds()).toEqual(ids)
  }

  private fun fund(vararg symbols: String) {
    instruments.saveAll(symbols.map { Instrument(symbol = it, name = "Fond $it", category = "ETF", baseCurrency = "EUR") })
  }

  private fun save(vararg prices: Pair<String, String>): List<SavedPrice> =
    instruments.savePrices(
      prices.associate { (symbol, price) -> symbol to BigDecimal(price) },
      ProviderName.LIGHTYEAR,
      HOUR,
      LocalDate.of(2026, 10, 2),
    )

  private fun versions(): List<Long?> = TABLES.map { jdbc.queryForObject("SELECT version FROM $it", Long::class.java) }

  private fun lastIds(): List<Long?> = TABLES.map { lastId(jdbc, it) }

  companion object {
    private val HOUR = Instant.parse("2026-10-02T14:00:00Z")
    private val TABLES = listOf("price_snapshot", "daily_price")
  }
}
