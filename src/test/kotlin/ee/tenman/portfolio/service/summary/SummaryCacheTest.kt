package ee.tenman.portfolio.service.summary

import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.configuration.CurrentDaySummaryCacheTestConfiguration
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.PLATFORM_SUMMARY_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.SUMMARY_CACHE
import ee.tenman.portfolio.domain.Platform
import ee.tenman.portfolio.domain.PortfolioDailySummary
import ee.tenman.portfolio.domain.TimeRange
import io.mockk.clearMocks
import io.mockk.every
import io.mockk.verify
import jakarta.annotation.Resource
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.extension.ExtendWith
import org.springframework.cache.CacheManager
import org.springframework.test.context.ActiveProfiles
import org.springframework.test.context.ContextConfiguration
import org.springframework.test.context.junit.jupiter.SpringExtension
import java.math.BigDecimal
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZoneOffset

@ExtendWith(SpringExtension::class)
@ContextConfiguration(classes = [CurrentDaySummaryCacheTestConfiguration::class])
@ActiveProfiles("summary-cache-unit-test")
class SummaryCacheTest {
  @Resource
  private lateinit var platformSummaryCacheService: PlatformSummaryCacheService

  @Resource
  private lateinit var currentDaySummaryCacheService: CurrentDaySummaryCacheService

  @Resource
  private lateinit var summaryService: SummaryService

  @Resource
  private lateinit var testCacheManager: CacheManager

  @Resource
  private lateinit var clock: Clock

  private val platforms = listOf(Platform.TRADING212, Platform.TREZOR)

  @BeforeEach
  fun setup() {
    clearMocks(summaryService, clock)
    testCacheManager.getCache(SUMMARY_CACHE)?.clear()
    testCacheManager.getCache(PLATFORM_SUMMARY_CACHE)?.clear()
  }

  @Test
  fun `should serve the refreshed summary from cache so the refresh and the read share a cache key`() {
    every { summaryService.getCurrentDaySummaryForPlatforms(platforms) } returns summaryOn(LocalDate.of(2024, 3, 11))
    platformSummaryCacheService.getCurrentDaySummaryForPlatforms(platforms)
    platformSummaryCacheService.putCurrentDaySummaryForPlatforms(platforms, summaryOn(LocalDate.of(2024, 3, 12)))
    val served = platformSummaryCacheService.getCurrentDaySummaryForPlatforms(platforms)
    expect(served.entryDate).toEqual(LocalDate.of(2024, 3, 12))
  }

  @Test
  fun `should populate the cache from a refresh so a later read cannot recompute`() {
    platformSummaryCacheService.putCurrentDaySummaryForPlatforms(platforms, summaryOn(LocalDate.of(2024, 3, 11)))
    every { summaryService.getCurrentDaySummaryForPlatforms(platforms) } returns summaryOn(LocalDate.of(2024, 3, 12))
    val served = platformSummaryCacheService.getCurrentDaySummaryForPlatforms(platforms)
    expect(served.entryDate).toEqual(LocalDate.of(2024, 3, 11))
  }

  @Test
  fun `should key the refreshed summary by platform so another platform set cannot read it`() {
    platformSummaryCacheService.putCurrentDaySummaryForPlatforms(platforms, summaryOn(LocalDate.of(2024, 3, 11)))
    val other = listOf(Platform.LHV)
    every { summaryService.getCurrentDaySummaryForPlatforms(other) } returns summaryOn(LocalDate.of(2024, 3, 12))
    val served = platformSummaryCacheService.getCurrentDaySummaryForPlatforms(other)
    expect(served.entryDate).toEqual(LocalDate.of(2024, 3, 12))
  }

  @Test
  fun `should serve cached current day summary without recomputing when the day advances`() {
    every { summaryService.getCurrentDaySummary() } returns summaryOn(LocalDate.of(2024, 3, 11))
    currentDaySummaryCacheService.getCurrentDaySummary()
    every { summaryService.getCurrentDaySummary() } returns summaryOn(LocalDate.of(2024, 3, 12))
    val servedFromCache = currentDaySummaryCacheService.getCurrentDaySummary()
    expect(servedFromCache.entryDate).toEqual(LocalDate.of(2024, 3, 11))
  }

  @Test
  fun `should overwrite cached current day summary with the latest day when refresh is invoked`() {
    every { summaryService.getCurrentDaySummary() } returns summaryOn(LocalDate.of(2024, 3, 11))
    currentDaySummaryCacheService.getCurrentDaySummary()
    every { summaryService.summarizeToday(emptyList()) } returns summaryOn(LocalDate.of(2024, 3, 12))
    currentDaySummaryCacheService.refreshCurrentDaySummary(emptyList())
    val servedAfterRefresh = currentDaySummaryCacheService.getCurrentDaySummary()
    expect(servedAfterRefresh.entryDate).toEqual(LocalDate.of(2024, 3, 12))
  }

  @Test
  fun `should keep serving the refreshed day from cache after the clock advances again`() {
    every { summaryService.getCurrentDaySummary() } returns summaryOn(LocalDate.of(2024, 3, 11))
    currentDaySummaryCacheService.getCurrentDaySummary()
    every { summaryService.summarizeToday(emptyList()) } returns summaryOn(LocalDate.of(2024, 3, 12))
    currentDaySummaryCacheService.refreshCurrentDaySummary(emptyList())
    every { summaryService.getCurrentDaySummary() } returns summaryOn(LocalDate.of(2024, 3, 13))
    val servedFromCache = currentDaySummaryCacheService.getCurrentDaySummary()
    expect(servedFromCache.entryDate).toEqual(LocalDate.of(2024, 3, 12))
  }

  @Test
  fun `should recompute the platform summary of today because its price is live`() {
    val today = LocalDate.of(2027, 1, 1)
    every { clock.zone } returns ZoneOffset.UTC
    every { clock.instant() } returns today.atTime(9, 41).toInstant(ZoneOffset.UTC)
    every { summaryService.getSummaryForPlatformsOnDate(platforms, today) } returns summaryOn(today)
    platformSummaryCacheService.getSummaryForPlatformsOnDate(platforms, today)
    platformSummaryCacheService.getSummaryForPlatformsOnDate(platforms, today)
    verify(exactly = 2) { summaryService.getSummaryForPlatformsOnDate(platforms, today) }
  }

  @Test
  fun `should recompute the platform series after midnight so the previous day series cannot be served`() {
    val lightyear = listOf(Platform.LIGHTYEAR)
    val tallinn = ZoneId.of("Europe/Tallinn")
    every { clock.zone } returns tallinn
    every { clock.instant() } returns LocalDateTime.of(2024, 3, 11, 23, 59).atZone(tallinn).toInstant()
    every { summaryService.getSeriesForPlatforms(lightyear, TimeRange.ONE_DAY, any()) } returns listOf(summaryOn(LocalDate.of(2024, 3, 11)))
    platformSummaryCacheService.getSeriesForPlatforms(lightyear, TimeRange.ONE_DAY)
    every { clock.instant() } returns LocalDateTime.of(2024, 3, 12, 0, 1).atZone(tallinn).toInstant()
    platformSummaryCacheService.getSeriesForPlatforms(lightyear, TimeRange.ONE_DAY)
    verify(exactly = 2) { summaryService.getSeriesForPlatforms(lightyear, TimeRange.ONE_DAY, any()) }
  }

  private fun summaryOn(date: LocalDate): PortfolioDailySummary =
    PortfolioDailySummary(
      entryDate = date,
      totalValue = BigDecimal.ZERO,
      xirrAnnualReturn = BigDecimal.ZERO,
      totalProfit = BigDecimal.ZERO,
      earningsPerDay = BigDecimal.ZERO,
    )
}

class PlatformSummaryCacheServiceTest {
  @Test
  fun `should platformKey sort platforms alphabetically`() {
    val service =
      PlatformSummaryCacheService(
        summaryService = io.mockk.mockk(),
        cacheManager = io.mockk.mockk(),
        clock = Clock.fixed(Instant.EPOCH, ZoneOffset.UTC),
      )
    val key = service.platformKey(listOf(Platform.TRADING212, Platform.TREZOR, Platform.LIGHTYEAR))
    expect(key).toEqual("LIGHTYEAR,TRADING212,TREZOR")
  }

  @Test
  fun `should platformKey produce same key regardless of input order`() {
    val service =
      PlatformSummaryCacheService(
        summaryService = io.mockk.mockk(),
        cacheManager = io.mockk.mockk(),
        clock = Clock.fixed(Instant.EPOCH, ZoneOffset.UTC),
      )
    val key1 = service.platformKey(listOf(Platform.LIGHTYEAR, Platform.TRADING212))
    val key2 = service.platformKey(listOf(Platform.TRADING212, Platform.LIGHTYEAR))
    expect(key1).toEqual(key2)
  }

  @Test
  fun `should platformKey handle single platform`() {
    val service =
      PlatformSummaryCacheService(
        summaryService = io.mockk.mockk(),
        cacheManager = io.mockk.mockk(),
        clock = Clock.fixed(Instant.EPOCH, ZoneOffset.UTC),
      )
    val key = service.platformKey(listOf(Platform.LHV))
    expect(key).toEqual("LHV")
  }

  @Test
  fun `should today resolve the date in the clock zone`() {
    val clock = Clock.fixed(Instant.parse("2024-03-11T22:30:00Z"), ZoneId.of("Europe/Tallinn"))
    val service = PlatformSummaryCacheService(summaryService = io.mockk.mockk(), cacheManager = io.mockk.mockk(), clock = clock)
    expect(service.today()).toEqual(LocalDate.of(2024, 3, 12))
  }
}
