package ee.tenman.portfolio.repository

import ch.tutteli.atrium.api.fluent.en_GB.notToEqualNull
import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.fluent.en_GB.toEqualNumerically
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.configuration.IntegrationTest
import ee.tenman.portfolio.domain.Instrument
import ee.tenman.portfolio.job.TransactionRunner
import jakarta.annotation.Resource
import org.junit.jupiter.api.Test
import org.springframework.jdbc.core.JdbcTemplate
import java.math.BigDecimal
import java.time.Instant
import java.time.LocalDate

@IntegrationTest
class DailyPriceRepositoryIT {
  @Resource
  private lateinit var repository: DailyPriceRepository

  @Resource
  private lateinit var instruments: InstrumentRepository

  @Resource
  private lateinit var runner: TransactionRunner

  @Resource
  private lateinit var jdbc: JdbcTemplate

  @Test
  fun `should keep the version when the same prices are written again`() {
    val fund = fund(instruments)
    repeat(2) { upsert(fund, null, "12.34") }
    expect(repository.findAll().single().version).toEqual(0L)
  }

  @Test
  fun `should leave the row unlocked when the same prices are written again`() {
    val fund = fund(instruments)
    repeat(2) { upsert(fund, null, "12.34") }
    expect(xmax(jdbc, "daily_price")).toEqual(0L)
  }

  @Test
  fun `should not consume an id when the same prices are written again`() {
    val fund = fund(instruments)
    upsert(fund, null, "12.34")
    val id = lastId(jdbc, "daily_price")
    upsert(fund, null, "12.34")
    expect(lastId(jdbc, "daily_price")).toEqual(id)
  }

  @Test
  fun `should keep the version when prices finer than the column scale are written again`() {
    val fund = fund(instruments)
    repeat(2) { upsert(fund, "12.3456789012345", "12.3456789012345") }
    expect(repository.findAll().single().version).toEqual(0L)
  }

  @Test
  fun `should raise the version when the close price changes`() {
    val fund = fund(instruments)
    upsert(fund, null, "12.34")
    upsert(fund, null, "12.35")
    expect(repository.findAll().single().version).toEqual(1L)
  }

  @Test
  fun `should store a changed close price for the same day`() {
    val fund = fund(instruments)
    upsert(fund, null, "12.34")
    upsert(fund, null, "12.35")
    expect(repository.findAll().single().closePrice).toEqualNumerically(BigDecimal("12.35"))
  }

  @Test
  fun `should store an open price that arrives after the close price`() {
    val fund = fund(instruments)
    upsert(fund, null, "12.34")
    upsert(fund, "12.10", "12.34")
    expect(repository.findAll().single().openPrice).notToEqualNull().toEqualNumerically(BigDecimal("12.10"))
  }

  @Test
  fun `should clear the open price when a later write has none`() {
    val fund = fund(instruments)
    upsert(fund, "12.10", "12.34")
    upsert(fund, null, "12.34")
    expect(repository.findAll().single().openPrice).toEqual(null)
  }

  @Test
  fun `should store a changed volume for the same day`() {
    val fund = fund(instruments)
    upsert(fund, null, "12.34", 100)
    upsert(fund, null, "12.34", 250)
    expect(repository.findAll().single().volume).toEqual(250L)
  }

  @Test
  fun `should return only the latest price point on or before the date`() {
    val fund = fund(instruments)
    upsert(fund, null, "11.00", date = LocalDate.of(2026, 10, 1))
    upsert(fund, null, "12.00", date = LocalDate.of(2026, 10, 2))
    upsert(fund, null, "13.00", date = LocalDate.of(2026, 10, 3))
    val points = repository.findLatestPricePointsOnDates(listOf(fund.id), listOf(LocalDate.of(2026, 10, 2)))
    expect(points.single().closePrice).toEqualNumerically(BigDecimal("12.00"))
  }

  @Test
  fun `should return the latest price on or before each requested date`() {
    val fund = fund(instruments)
    upsert(fund, null, "12.00", date = LocalDate.of(2026, 10, 2))
    upsert(fund, null, "13.00", date = LocalDate.of(2026, 10, 3))
    val points = repository.findLatestPricePointsOnDates(listOf(fund.id), listOf(LocalDate.of(2026, 10, 2), LocalDate.of(2026, 10, 6)))
    expect(points.map { it.entryDate to it.closePrice.toInt() }.toSet()).toEqual(
      setOf(LocalDate.of(2026, 10, 2) to 12, LocalDate.of(2026, 10, 3) to 13),
    )
  }

  @Test
  fun `should return one price a day from the provider that sorts last`() {
    val fund = fund(instruments)
    upsert(fund, null, "13.00", date = LocalDate.of(2026, 10, 3))
    upsert(fund, null, "12.00", date = LocalDate.of(2026, 10, 2), provider = "LIGHTYEAR")
    upsert(fund, null, "11.00", date = LocalDate.of(2026, 10, 2))
    expect(repository.findDailyPricePoints(fund.id).map { it.entryDate to it.closePrice.toInt() }).toEqual(
      listOf(LocalDate.of(2026, 10, 2) to 12, LocalDate.of(2026, 10, 3) to 13),
    )
  }

  @Test
  fun `should read prices from the last one before the holding started until the holding ended`() {
    val fund = fund(instruments)
    upsert(fund, null, "11.00", date = LocalDate.of(2026, 10, 1))
    upsert(fund, null, "13.00", date = LocalDate.of(2026, 10, 3))
    upsert(fund, null, "14.00", date = LocalDate.of(2026, 10, 4))
    upsert(fund, null, "15.00", date = LocalDate.of(2026, 10, 5))
    val held = mapOf(fund.id to LocalDate.of(2026, 10, 2)..LocalDate.of(2026, 10, 4))
    val points = repository.findPricePointsSince(held, LocalDate.of(2026, 9, 1))
    expect(points.map { it.entryDate.dayOfMonth }.sorted()).toEqual(listOf(1, 3, 4))
  }

  @Test
  fun `should seed the price window with the last price before it opens`() {
    val fund = fund(instruments)
    upsert(fund, null, "11.00", date = LocalDate.of(2026, 9, 20))
    upsert(fund, null, "12.00", date = LocalDate.of(2026, 10, 3))
    val held = mapOf(fund.id to LocalDate.of(2026, 9, 1)..LocalDate.of(2026, 10, 31))
    val points = repository.findPricePointsSince(held, LocalDate.of(2026, 10, 1))
    expect(points.map { it.entryDate }.sorted()).toEqual(listOf(LocalDate.of(2026, 9, 20), LocalDate.of(2026, 10, 3)))
  }

  private fun upsert(
    fund: Instrument,
    open: String?,
    close: String,
    volume: Long? = null,
    date: LocalDate = LocalDate.of(2026, 10, 2),
    provider: String = "FT",
  ) = runner.runInTransaction {
    repository.upsert(fund.id, date, provider, open?.let(::BigDecimal), null, null, BigDecimal(close), volume)
  }
}

@IntegrationTest
class PriceSnapshotRepositoryIT {
  @Resource
  private lateinit var repository: PriceSnapshotRepository

  @Resource
  private lateinit var instruments: InstrumentRepository

  @Resource
  private lateinit var runner: TransactionRunner

  @Resource
  private lateinit var jdbc: JdbcTemplate

  @Test
  fun `should keep the version when the same price is written again`() {
    val fund = fund(instruments)
    repeat(2) { upsert(fund, "45.67") }
    expect(repository.findAll().single().version).toEqual(0L)
  }

  @Test
  fun `should leave the row unlocked when the same price is written again`() {
    val fund = fund(instruments)
    repeat(2) { upsert(fund, "45.67") }
    expect(xmax(jdbc, "price_snapshot")).toEqual(0L)
  }

  @Test
  fun `should not consume an id when the same price is written again`() {
    val fund = fund(instruments)
    upsert(fund, "45.67")
    val id = lastId(jdbc, "price_snapshot")
    upsert(fund, "45.67")
    expect(lastId(jdbc, "price_snapshot")).toEqual(id)
  }

  @Test
  fun `should keep the version when a price finer than the column scale is written again`() {
    val fund = fund(instruments)
    repeat(2) { upsert(fund, "45.678901234567") }
    expect(repository.findAll().single().version).toEqual(0L)
  }

  @Test
  fun `should store a changed price for the same hour`() {
    val fund = fund(instruments)
    upsert(fund, "45.67")
    upsert(fund, "45.68")
    expect(repository.findAll().single().price).toEqualNumerically(BigDecimal("45.68"))
  }

  @Test
  fun `should raise the version when the price changes`() {
    val fund = fund(instruments)
    upsert(fund, "45.67")
    upsert(fund, "45.68")
    expect(repository.findAll().single().version).toEqual(1L)
  }

  @Test
  fun `should return the newest price before each requested time`() {
    val fund = fund(instruments)
    upsert(fund, "41.13", "2026-10-01T09:00:00Z")
    upsert(fund, "42.17", "2026-10-01T14:00:00Z")
    upsert(fund, "43.19", "2026-10-01T15:00:00Z")
    upsert(fund, "44.23", "2026-10-02T12:00:00Z")
    upsert(fund, "45.29", "2026-10-02T14:00:00Z")
    expect(freshPrices(fund, "2026-10-02T14:23:00Z", "2026-10-01T14:23:00Z")).toEqual(
      mapOf("2026-10-02T14:23:00Z" to 45, "2026-10-01T14:23:00Z" to 42),
    )
  }

  @Test
  fun `should return a price that is exactly six hours old`() {
    val fund = fund(instruments)
    upsert(fund, "45.67", "2026-10-02T08:00:00Z")
    expect(freshPrices(fund, "2026-10-02T14:00:00Z")).toEqual(mapOf("2026-10-02T14:00:00Z" to 45))
  }

  @Test
  fun `should leave out the times whose newest price is older than six hours`() {
    val fund = fund(instruments)
    upsert(fund, "41.13", "2026-10-01T08:00:00Z")
    upsert(fund, "45.67", "2026-10-02T09:00:00Z")
    expect(freshPrices(fund, "2026-10-02T14:23:00Z", "2026-10-01T14:23:00Z")).toEqual(mapOf("2026-10-02T14:23:00Z" to 45))
  }

  @Test
  fun `should ignore a newer price from a provider the instrument does not use`() {
    val fund = fund(instruments)
    upsert(fund, "45.67", "2026-10-02T13:00:00Z")
    upsert(fund, "46.71", "2026-10-02T14:00:00Z", "LIGHTYEAR")
    expect(freshPrices(fund, "2026-10-02T14:23:00Z")).toEqual(mapOf("2026-10-02T14:23:00Z" to 45))
  }

  private fun freshPrices(
    fund: Instrument,
    vararg times: String,
  ): Map<String, Int> =
    repository
      .findFreshPricesAt(listOf(fund.id), times.map(Instant::parse))
      .associate { it.capturedAt.toString() to it.price.toInt() }

  private fun upsert(
    fund: Instrument,
    price: String,
    hour: String = "2026-10-02T14:00:00Z",
    provider: String = "FT",
  ) = runner.runInTransaction {
    repository.upsert(fund.id, provider, Instant.parse(hour), BigDecimal(price))
  }
}

private fun fund(instruments: InstrumentRepository): Instrument =
  instruments.save(Instrument(symbol = "ÕUN", name = "Õunake fond", category = "ETF", baseCurrency = "EUR"))

internal fun lastId(
  jdbc: JdbcTemplate,
  table: String,
): Long? = jdbc.queryForObject("SELECT last_value FROM ${table}_id_seq", Long::class.java)

internal fun xmax(
  jdbc: JdbcTemplate,
  table: String,
): Long? = jdbc.queryForObject("SELECT xmax::text::bigint FROM $table", Long::class.java)
