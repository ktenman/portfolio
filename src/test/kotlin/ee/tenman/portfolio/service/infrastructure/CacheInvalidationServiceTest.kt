package ee.tenman.portfolio.service.infrastructure

import ch.tutteli.atrium.api.fluent.en_GB.toBeEmpty
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.configuration.IntegrationTest
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.DIVERSIFICATION_ETFS_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.ETF_BREAKDOWN_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.ONE_DAY_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.PLATFORM_SUMMARY_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.SUMMARY_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.TRANSACTION_CACHE
import io.mockk.every
import io.mockk.mockk
import io.mockk.verify
import jakarta.annotation.Resource
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import org.springframework.cache.Cache
import org.springframework.cache.CacheManager
import org.springframework.data.redis.RedisConnectionFailureException
import org.springframework.transaction.support.TransactionSynchronizationManager

class CacheInvalidationServiceTest {
  private val cacheManager = mockk<CacheManager>()
  private val caches = mutableMapOf<String, Cache>()

  private lateinit var cacheInvalidationService: CacheInvalidationService

  @BeforeEach
  fun setup() {
    every { cacheManager.getCache(any()) } answers { cache(firstArg()) }

    cacheInvalidationService = CacheInvalidationService(cacheManager)
  }

  private fun cache(name: String): Cache = caches.getOrPut(name) { mockk(relaxed = true) }

  @Test
  fun `evictTransactionCaches should clear the transaction cache`() {
    cacheInvalidationService.evictTransactionCaches()

    verify { cache(TRANSACTION_CACHE).clear() }
  }

  @Test
  fun `evictSummaryCaches should clear the summary cache`() {
    cacheInvalidationService.evictSummaryCaches()

    verify { cache(SUMMARY_CACHE).clear() }
  }

  @Test
  fun `evictXirrCache should evict xirr key from one day cache`() {
    cacheInvalidationService.evictXirrCache()

    verify { cache(ONE_DAY_CACHE).evict("xirr-v3") }
  }

  @Test
  fun `evictAllRelatedCaches should evict all cache types`() {
    cacheInvalidationService.evictAllRelatedCaches()

    verify { cache(TRANSACTION_CACHE).clear() }
    verify { cache(SUMMARY_CACHE).clear() }
    verify { cache(PLATFORM_SUMMARY_CACHE).clear() }
    verify { cache(ONE_DAY_CACHE).evict("xirr-v3") }
    verify { cache(ONE_DAY_CACHE).evict("platforms") }
  }

  @Test
  fun `evictLivePriceCaches should evict every cache holding a live price`() {
    cacheInvalidationService.evictLivePriceCaches()

    verify { cache(TRANSACTION_CACHE).clear() }
    verify { cache(SUMMARY_CACHE).clear() }
    verify { cache(ONE_DAY_CACHE).evict("xirr-v3") }
  }

  @Test
  fun `evictLivePriceCaches should keep the platform summaries of past days`() {
    cacheInvalidationService.evictLivePriceCaches()

    verify(exactly = 0) { cache(PLATFORM_SUMMARY_CACHE).clear() }
  }

  @Test
  fun `evictLivePriceCaches should keep the platform names`() {
    cacheInvalidationService.evictLivePriceCaches()

    verify(exactly = 0) { cache(ONE_DAY_CACHE).evict("platforms") }
  }

  @Test
  fun `evictAllRelatedCaches should wait for the commit inside a transaction`() {
    TransactionSynchronizationManager.initSynchronization()
    cacheInvalidationService.evictAllRelatedCaches()
    TransactionSynchronizationManager.clearSynchronization()

    verify(exactly = 0) { cache(SUMMARY_CACHE).clear() }
  }

  @Test
  fun `evictAllRelatedCaches should evict once the transaction commits`() {
    TransactionSynchronizationManager.initSynchronization()
    cacheInvalidationService.evictAllRelatedCaches()
    val synchronizations = TransactionSynchronizationManager.getSynchronizations()
    TransactionSynchronizationManager.clearSynchronization()
    synchronizations.forEach { it.afterCommit() }

    verify(exactly = 1) { cache(SUMMARY_CACHE).clear() }
  }

  @Test
  fun `evictAllRelatedCaches should keep evicting the other caches when Redis rejects one`() {
    every { cache(TRANSACTION_CACHE).clear() } throws RedisConnectionFailureException("Redis ühendus katkes")

    cacheInvalidationService.evictAllRelatedCaches()

    verify { cache(SUMMARY_CACHE).clear() }
  }

  @Test
  fun `evictEtfBreakdownCache should clear the etf breakdown cache`() {
    cacheInvalidationService.evictEtfBreakdownCache()

    verify { cache(ETF_BREAKDOWN_CACHE).clear() }
  }

  @Test
  fun `evictPortfolioCaches should clear every cache built from the portfolio`() {
    cacheInvalidationService.evictPortfolioCaches()

    verify { cache(TRANSACTION_CACHE).clear() }
    verify { cache(SUMMARY_CACHE).clear() }
    verify { cache(PLATFORM_SUMMARY_CACHE).clear() }
    verify { cache(ETF_BREAKDOWN_CACHE).clear() }
    verify { cache(DIVERSIFICATION_ETFS_CACHE).clear() }
  }

  @Test
  fun `evictAllRelatedCaches should not fail when a cache is missing`() {
    every { cacheManager.getCache(TRANSACTION_CACHE) } returns null

    cacheInvalidationService.evictAllRelatedCaches()

    verify { cache(SUMMARY_CACHE).clear() }
  }
}

@IntegrationTest
class CacheInvalidationServiceIT {
  @Resource
  private lateinit var cacheInvalidationService: CacheInvalidationService

  @Resource
  private lateinit var cacheManager: CacheManager

  @Test
  fun `evictSummaryCaches should remove every cached summary from Redis`() {
    val cache = cacheManager.getCache(SUMMARY_CACHE)!!
    val keys = listOf("Ülevaade", "kokkuvõte")
    keys.forEach { cache.put(it, "väärtus") }

    cacheInvalidationService.evictSummaryCaches()

    expect(keys.mapNotNull { cache.get(it) }).toBeEmpty()
  }
}
