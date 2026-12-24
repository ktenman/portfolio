package ee.tenman.portfolio.dto

import ee.tenman.portfolio.domain.SettingName
import ee.tenman.portfolio.domain.Theme

data class UserPreferenceDto(
  val owner: String,
  val theme: Theme,
  val settings: Map<SettingName, Any>,
)

data class ThemeDto(
  val theme: Theme,
)
