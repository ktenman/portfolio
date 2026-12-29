package ee.tenman.portfolio.service.monitoring

import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.configuration.CollectionMonitoringProperties
import ee.tenman.portfolio.domain.CollectionKey
import ee.tenman.portfolio.job.ImdbRatingJob
import ee.tenman.portfolio.job.Job
import ee.tenman.portfolio.model.CollectionSchedules
import ee.tenman.portfolio.model.CollectionSnapshot
import io.mockk.every
import io.mockk.mockk
import org.junit.jupiter.api.Test
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.CsvSource
import org.springframework.beans.factory.ObjectProvider
import org.springframework.beans.factory.support.StaticListableBeanFactory
import org.springframework.context.ApplicationContext
import org.springframework.scheduling.support.CronExpression
import java.time.Clock
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId

class CollectionScheduleServiceTest {
  @Test
  fun `should disable a collection whose job is not scheduled`() {
    val service = service(clock("2026-09-25T10:00:00Z"), CollectionMetricsService.JOBS.values - ImdbRatingJob::class.java.simpleName)
    expect(service.expectation(snapshot(CollectionKey.IMDB_RATINGS)).enabled).toEqual(false)
  }

  @Test
  fun `should distinguish an empty configuration from a failed collection`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    val snapshot = snapshot(CollectionKey.BINANCE_PRICES).copy(expected = emptySet())
    expect(service.expectation(snapshot).expectedNow).toEqual(false)
  }

  @Test
  fun `should keep waiting for Lightyear prices through the startup delay and its grace`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    every { clock.instant() } returns Instant.parse("2026-09-25T10:05:59Z")
    expect(service.expectation(snapshot(CollectionKey.LIGHTYEAR_PRICES)).expectedNow).toEqual(false)
  }

  @Test
  fun `should expect Lightyear prices once the startup delay and its grace have passed`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    every { clock.instant() } returns Instant.parse("2026-09-25T10:06:00Z")
    expect(service.expectation(snapshot(CollectionKey.LIGHTYEAR_PRICES)).expectedNow).toEqual(true)
  }

  @Test
  fun `should stop expecting Lightyear prices on weekends`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    every { clock.instant() } returns Instant.parse("2026-09-26T10:00:00Z")
    expect(service.expectation(snapshot(CollectionKey.LIGHTYEAR_PRICES)).expectedNow).toEqual(false)
  }

  @Test
  fun `should stop expecting Lightyear prices overnight`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    every { clock.instant() } returns Instant.parse("2026-09-27T22:30:00Z")
    expect(service.expectation(snapshot(CollectionKey.LIGHTYEAR_PRICES)).expectedNow).toEqual(false)
  }

  @Test
  fun `should start a fresh collection window on Monday morning`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    every { clock.instant() } returns Instant.parse("2026-09-28T05:00:00Z")
    expect(service.expectation(snapshot(CollectionKey.LIGHTYEAR_PRICES)).windowStart)
      .toEqual(Instant.parse("2026-09-28T05:00:00Z"))
  }

  @Test
  fun `should not expect Lightyear prices before the first run of the morning`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    every { clock.instant() } returns Instant.parse("2026-09-28T04:59:59Z")
    expect(service.expectation(snapshot(CollectionKey.LIGHTYEAR_PRICES)).expectedNow).toEqual(false)
  }

  @Test
  fun `should still collect Lightyear prices when the US market closes`() {
    val close = LocalDateTime.parse("2026-12-24T23:00:00")
    expect(CronExpression.parse(CollectionSchedules.LIGHTYEAR_PRICE_CRON).next(close.minusSeconds(1))).toEqual(close)
  }

  @Test
  fun `should wait for the morning before collecting Lightyear prices again`() {
    val night = LocalDateTime.parse("2026-12-24T23:59:30")
    expect(CronExpression.parse(CollectionSchedules.LIGHTYEAR_PRICE_CRON).next(night)).toEqual(LocalDateTime.parse("2026-12-25T08:00:00"))
  }

  @ParameterizedTest
  @CsvSource(
    "2026-12-29T05:35:00,2026-12-29T14:35:00",
    "2026-12-29T14:35:00,2026-12-29T16:35:00",
    "2026-12-29T16:35:00,2026-12-29T17:35:00",
    "2026-12-29T17:35:00,2026-12-29T19:35:00",
    "2026-12-29T19:35:00,2026-12-30T05:35:00",
  )
  fun `should check Tuleva prices in the morning, before publication and three times after it`(
    run: LocalDateTime,
    next: LocalDateTime,
  ) {
    expect(CronExpression.parse(CollectionSchedules.TULEVA_HISTORY_CRON).next(run)).toEqual(next)
  }

  @Test
  fun `should preserve a missed completion deadline while a new run is hung`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    val snapshot =
      snapshot(CollectionKey.BINANCE_PRICES).copy(
      lastCompletion = Instant.parse("2026-09-25T09:50:00Z"),
      lastAttempt = Instant.parse("2026-09-25T10:00:00Z"),
    )
    every { clock.instant() } returns Instant.parse("2026-09-25T10:10:00Z")
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-09-25T09:54:00Z"))
  }

  @Test
  fun `should preserve collection age across application restarts`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    every { clock.instant() } returns Instant.parse("2026-09-25T10:02:00Z")
    expect(service.expectation(snapshot(CollectionKey.BINANCE_PRICES)).windowStart)
      .toEqual(Instant.parse("2026-09-24T00:00:00Z"))
  }

  @Test
  fun `should give a previously empty price provider time to collect newly configured items`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    val configured = Instant.parse("2026-09-25T10:05:00Z")
    val snapshot = snapshot(CollectionKey.BINANCE_PRICES).copy(itemInitializedAt = mapOf("VGLA:GER:EUR" to configured))
    expect(service.expectation(snapshot).windowStart).toEqual(configured)
  }

  @Test
  fun `should wait for the next cron when a long empty provider receives its first instrument`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    val configured = Instant.parse("2026-09-25T10:05:00Z")
    every { clock.instant() } returns Instant.parse("2026-09-25T10:36:00Z")
    val snapshot = snapshot(CollectionKey.FT_HISTORY).copy(itemInitializedAt = mapOf("VGLA:GER:EUR" to configured))
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-09-26T02:30:00Z"))
  }

  @Test
  fun `should wait for the next cron for an item added to a successful daily provider`() {
    val clock = clock("2026-09-25T00:00:00Z")
    val service = service(clock)
    val success = Instant.parse("2026-09-25T02:05:00Z")
    val snapshot =
      snapshot(CollectionKey.FT_HISTORY).copy(
      expected = setOf("VGLA:GER:EUR", "NEW:GER:EUR"),
      lastFullSuccess = success,
      itemSuccesses = mapOf("VGLA:GER:EUR" to success, "NEW:GER:EUR" to null),
      itemInitializedAt =
        mapOf(
        "VGLA:GER:EUR" to Instant.parse("2026-09-24T00:00:00Z"),
        "NEW:GER:EUR" to Instant.parse("2026-09-25T10:05:00Z"),
      ),
        )
    every { clock.instant() } returns Instant.parse("2026-09-25T10:36:00Z")
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-09-26T02:30:00Z"))
  }

  @ParameterizedTest
  @CsvSource(
    "2026-09-25T00:00:00Z, 2026-09-25T10:05:00Z, 2026-09-25T10:36:00Z, 2026-09-26T02:30:00Z",
    "2026-09-25T11:00:00Z, 2026-09-25T10:05:00Z, 2026-09-25T11:05:00Z, 2026-09-26T02:30:00Z",
    "2026-10-23T10:00:00Z, 2026-10-24T10:05:00Z, 2026-10-24T11:00:00Z, 2026-10-25T03:30:00Z",
  )
  fun `should wait for the next cron when all current items were added after the historical full success`(
    started: String,
    configured: String,
    now: String,
    deadline: String,
  ) {
    val clock = clock(started)
    val service = service(clock)
    val snapshot =
      snapshot(CollectionKey.FT_HISTORY).copy(
      initializedAt = Instant.parse("2026-09-19T00:00:00Z"),
      expected = setOf("NEW:GER:EUR", "NEXT:GER:EUR"),
      lastFullSuccess = Instant.parse("2026-09-20T02:05:00Z"),
      itemSuccesses = mapOf("NEW:GER:EUR" to null, "NEXT:GER:EUR" to null),
      itemInitializedAt =
        mapOf(
        "NEW:GER:EUR" to Instant.parse(configured),
        "NEXT:GER:EUR" to Instant.parse(configured).plusSeconds(60),
      ),
        )
    every { clock.instant() } returns Instant.parse(now)
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse(deadline))
  }

  @Test
  fun `should retain an overdue later configured item when historical full success belongs to removed inventory`() {
    val clock = clock("2026-09-25T11:00:00Z")
    val service = service(clock)
    val snapshot =
      snapshot(CollectionKey.FT_HISTORY).copy(
      initializedAt = Instant.parse("2026-09-19T00:00:00Z"),
      expected = setOf("FAILED:GER:EUR", "NEW:GER:EUR"),
      lastFullSuccess = Instant.parse("2026-09-20T02:05:00Z"),
      itemSuccesses = mapOf("FAILED:GER:EUR" to null, "NEW:GER:EUR" to null),
      itemInitializedAt =
        mapOf(
        "FAILED:GER:EUR" to Instant.parse("2026-09-23T10:05:00Z"),
        "NEW:GER:EUR" to Instant.parse("2026-09-25T10:05:00Z"),
      ),
        )
    every { clock.instant() } returns Instant.parse("2026-09-25T11:05:00Z")
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-09-24T02:30:00Z"))
  }

  @Test
  fun `should preserve an overdue initial deadline when another daily item is added`() {
    val clock = clock("2026-09-24T00:00:00Z")
    val service = service(clock)
    val snapshot =
      snapshot(CollectionKey.FT_HISTORY).copy(
      expected = setOf("VGLA:GER:EUR", "NEW:GER:EUR"),
      itemSuccesses = mapOf("VGLA:GER:EUR" to null, "NEW:GER:EUR" to null),
      itemInitializedAt =
        mapOf(
        "VGLA:GER:EUR" to Instant.parse("2026-09-24T00:00:00Z"),
        "NEW:GER:EUR" to Instant.parse("2026-09-25T10:05:00Z"),
      ),
        )
    every { clock.instant() } returns Instant.parse("2026-09-25T10:36:00Z")
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-09-24T00:30:10Z"))
  }

  @Test
  fun `should preserve a missed cron deadline when another daily item is added`() {
    val clock = clock("2026-09-24T00:00:00Z")
    val service = service(clock)
    val success = Instant.parse("2026-09-24T02:05:00Z")
    val snapshot =
      snapshot(CollectionKey.FT_HISTORY).copy(
      expected = setOf("VGLA:GER:EUR", "NEW:GER:EUR"),
      lastFullSuccess = success,
      itemSuccesses = mapOf("VGLA:GER:EUR" to success, "NEW:GER:EUR" to null),
      itemInitializedAt =
        mapOf(
        "VGLA:GER:EUR" to Instant.parse("2026-09-24T00:00:00Z"),
        "NEW:GER:EUR" to Instant.parse("2026-09-25T10:05:00Z"),
      ),
        )
    every { clock.instant() } returns Instant.parse("2026-09-25T10:36:00Z")
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-09-25T02:30:00Z"))
  }

  @Test
  fun `should preserve the next cron deadline for a later configured daily item across restarts`() {
    val clock = clock("2026-09-25T11:00:00Z")
    val service = service(clock)
    val snapshot =
      snapshot(CollectionKey.FT_HISTORY).copy(
      itemInitializedAt = mapOf("VGLA:GER:EUR" to Instant.parse("2026-09-25T10:05:00Z")),
    )
    every { clock.instant() } returns Instant.parse("2026-09-25T11:05:00Z")
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-09-26T02:30:00Z"))
  }

  @Test
  fun `should preserve an overdue initial daily deadline across restarts`() {
    val clock = clock("2026-09-25T11:00:00Z")
    val service = service(clock)
    val snapshot =
      snapshot(CollectionKey.FT_HISTORY).copy(
      itemInitializedAt = mapOf("VGLA:GER:EUR" to Instant.parse("2026-09-24T00:00:00Z")),
    )
    every { clock.instant() } returns Instant.parse("2026-09-25T11:05:00Z")
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-09-24T00:30:10Z"))
  }

  @Test
  fun `should follow daylight saving for the first cron of a later configured daily item`() {
    val clock = clock("2026-10-23T10:00:00Z")
    val service = service(clock)
    val snapshot =
      snapshot(CollectionKey.FT_HISTORY).copy(
      itemInitializedAt = mapOf("VGLA:GER:EUR" to Instant.parse("2026-10-24T10:05:00Z")),
    )
    every { clock.instant() } returns Instant.parse("2026-10-24T11:00:00Z")
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-10-25T03:30:00Z"))
  }

  @Test
  fun `should use the daily schedule after a successful initial history collection`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    val snapshot = snapshot(CollectionKey.FT_HISTORY).copy(lastFullSuccess = Instant.parse("2026-09-24T10:00:00Z"))
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-09-25T02:30:00Z"))
  }

  @Test
  fun `should expect IMDb ratings after the next nightly download`() {
    val service = service(clock("2026-11-11T10:00:00Z"))
    val snapshot = snapshot(CollectionKey.IMDB_RATINGS).copy(lastFullSuccess = Instant.parse("2026-11-11T02:31:00Z"))
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-11-12T03:00:00Z"))
  }

  @Test
  fun `should not hide a missed daily update behind a partial completion`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    val snapshot =
      snapshot(CollectionKey.LIGHTYEAR_HISTORY).copy(
      lastFullSuccess = Instant.parse("2026-09-24T03:00:00Z"),
      lastCompletion = Instant.parse("2026-09-25T03:00:00Z"),
    )
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-09-25T03:00:00Z"))
  }

  @Test
  fun `should detect a daily job which has never completed after its initial grace`() {
    val clock = clock("2026-09-25T10:00:00Z")
    val service = service(clock)
    val snapshot = snapshot(CollectionKey.VANGUARD_HOLDINGS).copy(initializedAt = Instant.parse("2026-09-25T10:00:00Z"))
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-09-25T10:31:00Z"))
  }

  @Test
  fun `should follow the daily schedule through the daylight saving transition`() {
    val clock = clock("2026-10-24T10:00:00Z")
    val service = service(clock)
    val snapshot = snapshot(CollectionKey.FT_HISTORY).copy(lastFullSuccess = Instant.parse("2026-10-24T02:01:00Z"))
    expect(service.expectation(snapshot).deadline).toEqual(Instant.parse("2026-10-25T03:30:00Z"))
  }

  @Test
  fun `should treat a history collection as current until its next scheduled run`() {
    val service = service(clock("2026-09-25T10:00:00Z"))
    val snapshot = collected(full = "2026-09-25T02:01:00Z", item = "2026-09-25T02:00:40Z")
    expect(service.current(snapshot, listOf("VGLA:GER:EUR"))).toEqual(true)
  }

  @Test
  fun `should treat a history collection as stale once a scheduled run has come due`() {
    val service = service(clock("2026-09-25T10:00:00Z"))
    val snapshot = collected(full = "2026-09-24T02:01:00Z", item = "2026-09-25T02:00:40Z")
    expect(service.current(snapshot, listOf("VGLA:GER:EUR"))).toEqual(false)
  }

  @Test
  fun `should treat a history collection as stale when an instrument has never been collected`() {
    val service = service(clock("2026-09-25T10:00:00Z"))
    val snapshot = collected(full = "2026-09-25T02:01:00Z", item = "2026-09-25T02:00:40Z")
    expect(service.current(snapshot, listOf("VGLA:GER:EUR", "ÕUN:GER:EUR"))).toEqual(false)
  }

  @Test
  fun `should treat a history collection as stale when an instrument last succeeded before the latest scheduled run`() {
    val service = service(clock("2026-09-25T10:00:00Z"))
    val snapshot = collected(full = "2026-09-25T02:01:00Z", item = "2026-09-24T02:00:40Z")
    expect(service.current(snapshot, listOf("VGLA:GER:EUR"))).toEqual(false)
  }

  @Test
  fun `should treat a history collection as stale when it has never fully succeeded`() {
    val service = service(clock("2026-09-25T10:00:00Z"))
    val snapshot = collected(full = null, item = "2026-09-25T02:00:40Z")
    expect(service.current(snapshot, listOf("VGLA:GER:EUR"))).toEqual(false)
  }

  @Test
  fun `should treat a history collection as stale while a later run has not completed`() {
    val service = service(clock("2026-09-25T10:00:00Z"))
    val finished = collected(full = "2026-09-25T02:01:00Z", item = "2026-09-25T02:00:40Z")
    val snapshot = finished.copy(lastAttempt = Instant.parse("2026-09-25T09:00:00Z"), lastCompletion = finished.lastFullSuccess)
    expect(service.current(snapshot, listOf("VGLA:GER:EUR"))).toEqual(false)
  }

  private fun collected(
    full: String?,
    item: String,
  ): CollectionSnapshot =
    snapshot(CollectionKey.FT_HISTORY).copy(
      lastFullSuccess = full?.let(Instant::parse),
      itemSuccesses = mapOf("VGLA:GER:EUR" to Instant.parse(item)),
    )

  private fun service(
    clock: Clock,
    scheduled: Collection<String> = CollectionMetricsService.JOBS.values,
  ): CollectionScheduleService {
    val started = clock.instant().toEpochMilli()
    val context = mockk<ApplicationContext> { every { startupDate } returns started }
    return CollectionScheduleService(clock, CollectionMonitoringProperties(), jobs(scheduled), 120000, 60000, context)
  }

  private fun clock(value: String): Clock =
    mockk {
    every { instant() } returns Instant.parse(value)
    every { zone } returns ZoneId.of("Europe/Tallinn")
  }

  private fun snapshot(key: CollectionKey): CollectionSnapshot =
    CollectionSnapshot(
    key = key,
    initializedAt = Instant.parse("2026-09-24T00:00:00Z"),
    expected = setOf("VGLA:GER:EUR"),
    attempted = 0,
    fetched = 0,
    persisted = 0,
    failed = 0,
    lastAttempt = null,
    lastCompletion = null,
    lastPersistence = null,
    lastFullSuccess = null,
    consecutiveEmptyRuns = 0,
    durationSeconds = 0.0,
    itemSuccesses = mapOf("VGLA:GER:EUR" to null),
  )
}

fun jobs(names: Collection<String> = CollectionMetricsService.JOBS.values): ObjectProvider<Job> =
  StaticListableBeanFactory(names.associateWith { name -> mockk<Job> { every { getName() } returns name } })
    .getBeanProvider(Job::class.java)
