package ee.tenman.portfolio.repository

import ee.tenman.portfolio.domain.CollectionItem
import ee.tenman.portfolio.domain.CollectionKey
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.stereotype.Repository
import java.time.Instant

@Repository
interface CollectionItemRepository : JpaRepository<CollectionItem, Long> {
  fun findAllByKey(key: CollectionKey): List<CollectionItem>

  @Modifying
  @Query(
    """
    UPDATE CollectionItem i
    SET i.lastSuccess = :now, i.lastError = NULL, i.updatedAt = :now, i.version = i.version + 1
    WHERE i.key = :key AND i.symbol IN :symbols AND i.active
    """,
  )
  fun updateSuccess(
    key: CollectionKey,
    symbols: Set<String>,
    now: Instant,
  )
}
