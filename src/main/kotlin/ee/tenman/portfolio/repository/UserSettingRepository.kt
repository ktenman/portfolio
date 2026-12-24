package ee.tenman.portfolio.repository

import ee.tenman.portfolio.domain.UserSetting
import org.springframework.data.jpa.repository.JpaRepository
import org.springframework.data.jpa.repository.Modifying
import org.springframework.data.jpa.repository.Query
import org.springframework.stereotype.Repository

@Repository
interface UserSettingRepository : JpaRepository<UserSetting, Long> {
  fun findAllByUserId(userId: String): List<UserSetting>

  @Modifying
  @Query(
    """
    INSERT INTO user_setting (user_id, name, value)
    VALUES (:userId, :name, :value)
    ON CONFLICT (user_id, name)
    DO UPDATE SET value = EXCLUDED.value,
      updated_at = NOW(), version = user_setting.version + 1
    """,
    nativeQuery = true,
  )
  fun upsert(
    userId: String,
    name: String,
    value: String,
  )
}
