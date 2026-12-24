package ee.tenman.portfolio.service.common

import ee.tenman.portfolio.configuration.JsonMapperFactory
import ee.tenman.portfolio.domain.SettingName
import ee.tenman.portfolio.domain.Theme
import ee.tenman.portfolio.dto.UserPreferenceDto
import ee.tenman.portfolio.repository.UserPreferenceRepository
import ee.tenman.portfolio.repository.UserSettingRepository
import org.springframework.stereotype.Service
import org.springframework.transaction.annotation.Transactional
import tools.jackson.databind.JsonNode
import java.util.UUID

private const val MAX_SETTING_LENGTH = 4000

@Service
class UserPreferenceService(
  private val userPreferenceRepository: UserPreferenceRepository,
  private val userSettingRepository: UserSettingRepository,
) {
  fun find(user: String): UserPreferenceDto =
    UserPreferenceDto(
      owner = UUID.nameUUIDFromBytes(user.toByteArray()).toString(),
      theme = userPreferenceRepository.findByUserId(user)?.theme ?: Theme.AUTO,
      settings = findSettings(user),
    )

  @Transactional
  fun saveTheme(
    user: String,
    theme: Theme,
  ) = userPreferenceRepository.upsertTheme(user, theme.name)

  @Transactional
  fun saveSetting(
    user: String,
    name: SettingName,
    value: JsonNode,
  ) {
    require(!value.isNull) { "Setting $name cannot be null" }
    val json = value.toString()
    require(json.length <= MAX_SETTING_LENGTH) { "Setting $name has ${json.length} characters, over the limit of $MAX_SETTING_LENGTH" }
    userSettingRepository.upsert(user, name.name, json)
  }

  private fun findSettings(user: String): Map<SettingName, Any> {
    val saved = userSettingRepository.findAllByUserId(user).associate { it.name to it.value }
    return SettingName.entries
      .filter { it.name in saved }
      .associateWith { JsonMapperFactory.instance.readValue(saved.getValue(it.name), Any::class.java) }
  }
}
