package ee.tenman.portfolio.service.infrastructure

import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.DIVERSIFICATION_ETFS_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.ETF_BREAKDOWN_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.ONE_DAY_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.PLATFORM_SUMMARY_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.SUMMARY_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.TRANSACTION_CACHE
import org.slf4j.LoggerFactory
import org.springframework.cache.Cache
import org.springframework.cache.CacheManager
import org.springframework.stereotype.Service
import org.springframework.transaction.support.TransactionSynchronization
import org.springframework.transaction.support.TransactionSynchronizationManager

@Service
class CacheInvalidationService(
  private val cacheManager: CacheManager,
) {
  private val log = LoggerFactory.getLogger(javaClass)

  fun evictTransactionCaches() = evict(TRANSACTION_CACHE, Cache::clear)

  fun evictSummaryCaches() {
    evict(SUMMARY_CACHE, Cache::clear)
    evict(PLATFORM_SUMMARY_CACHE, Cache::clear)
  }

  fun evictXirrCache() = evict(ONE_DAY_CACHE) { it.evict(XIRR_KEY) }

  fun evictAllRelatedCaches() {
    evictLivePriceCaches()
    afterCommit {
      evict(PLATFORM_SUMMARY_CACHE, Cache::clear)
      evict(ONE_DAY_CACHE) { it.evict(PLATFORMS_KEY) }
    }
  }

  fun evictLivePriceCaches() =
    afterCommit {
      evictTransactionCaches()
      evict(SUMMARY_CACHE, Cache::clear)
      evictXirrCache()
    }

  fun evictEtfBreakdownCache() = evict(ETF_BREAKDOWN_CACHE, Cache::clear)

  fun evictDiversificationEtfsCache() = evict(DIVERSIFICATION_ETFS_CACHE, Cache::clear)

  fun evictPortfolioCaches() {
    evictAllRelatedCaches()
    evictEtfBreakdownCache()
    evictDiversificationEtfsCache()
  }

  private fun afterCommit(eviction: () -> Unit) {
    if (!TransactionSynchronizationManager.isSynchronizationActive()) return eviction()
    TransactionSynchronizationManager.registerSynchronization(
      object : TransactionSynchronization {
        override fun afterCommit() = eviction()
      },
    )
  }

  private fun evict(
    cacheName: String,
    eviction: (Cache) -> Unit,
  ) {
    val cache = cacheManager.getCache(cacheName) ?: return
    runCatching { eviction(cache) }
      .onSuccess { log.debug("Evicted cache $cacheName") }
      .onFailure { log.warn("Failed to evict cache $cacheName", it) }
  }

  companion object {
    private const val XIRR_KEY = "xirr-v3"
    private const val PLATFORMS_KEY = "platforms"
  }
}
