package ee.tenman.portfolio.controller

import ee.tenman.portfolio.configuration.IntegrationTest
import jakarta.annotation.Resource
import org.hamcrest.Matchers.allOf
import org.hamcrest.Matchers.containsString
import org.hamcrest.Matchers.emptyString
import org.hamcrest.Matchers.not
import org.junit.jupiter.api.Test
import org.springframework.http.MediaType.APPLICATION_JSON
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.put
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.jsonPath
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

@IntegrationTest
class UserPreferenceControllerIT {
  @Resource
  private lateinit var mockMvc: MockMvc

  @Test
  fun `should answer AUTO for a user without a saved preference`() {
    find("uus.kasutaja@example.ee").andExpect(status().isOk).andExpect(jsonPath("$.theme").value("AUTO"))
  }

  @Test
  fun `should return the theme a user saved`() {
    choose("tiit.eelistus@näide.ee", "DARK")
    find("tiit.eelistus@näide.ee").andExpect(jsonPath("$.theme").value("DARK"))
  }

  @Test
  fun `should keep the last of two saved themes`() {
    choose("mari.eelistus@example.ee", "DARK")
    choose("mari.eelistus@example.ee", "LIGHT")
    find("mari.eelistus@example.ee").andExpect(jsonPath("$.theme").value("LIGHT"))
  }

  @Test
  fun `should keep one users theme apart from anothers`() {
    choose("jaan.eelistus@example.ee", "DARK")
    choose("liis.eelistus@example.ee", "LIGHT")
    find("jaan.eelistus@example.ee").andExpect(jsonPath("$.theme").value("DARK"))
  }

  @Test
  fun `should refuse an unknown theme`() {
    save("peeter.eelistus@example.ee", """{"theme":"SEPIA"}""").andExpect(status().is4xxClientError)
    find("peeter.eelistus@example.ee").andExpect(jsonPath("$.theme").value("AUTO"))
  }

  @Test
  fun `should refuse a request without a user`() {
    mockMvc.perform(get("/api/preferences")).andExpect(status().is4xxClientError)
  }

  @Test
  fun `should return the settings a user saved`() {
    set("õie.seaded@example.ee", "SUMMARY_PLATFORMS", """["LHV"]""").andExpect(status().isNoContent)
    set("õie.seaded@example.ee", "BENCHMARK_COMPARE", "false").andExpect(status().isNoContent)
    find("õie.seaded@example.ee")
      .andExpect(jsonPath("$.settings").value(mapOf("SUMMARY_PLATFORMS" to listOf("LHV"), "BENCHMARK_COMPARE" to false)))
  }

  @Test
  fun `should keep the last of two values saved for one setting`() {
    set("ülo.seaded@example.ee", "SUMMARY_INTERVAL", """"weekly"""")
    set("ülo.seaded@example.ee", "SUMMARY_INTERVAL", """"monthly"""")
    find("ülo.seaded@example.ee").andExpect(jsonPath("$.settings.SUMMARY_INTERVAL").value("monthly"))
  }

  @Test
  fun `should keep one users settings apart from anothers`() {
    set("jüri.seaded@example.ee", "POFF_CITY", """"Tartu"""")
    set("anu.seaded@example.ee", "POFF_CITY", """"Tallinn"""")
    find("jüri.seaded@example.ee").andExpect(jsonPath("$.settings.POFF_CITY").value("Tartu"))
  }

  @Test
  fun `should answer no settings for a new user`() {
    find("uus.seaded@example.ee").andExpect(jsonPath("$.settings").isEmpty)
  }

  @Test
  fun `should return an empty list and an empty text a user saved`() {
    set("tühi.seaded@example.ee", "ETF_FUNDS", "[]")
    set("tühi.seaded@example.ee", "TRANSACTION_FROM_DATE", "\"\"")
    find("tühi.seaded@example.ee")
      .andExpect(jsonPath("$.settings").value(mapOf("ETF_FUNDS" to emptyList<String>(), "TRANSACTION_FROM_DATE" to "")))
  }

  @Test
  fun `should refuse an unknown setting`() {
    set("kai.seaded@example.ee", "FAVOURITE_COLOUR", """"sinine"""").andExpect(status().isBadRequest)
  }

  @Test
  fun `should refuse a null setting`() {
    set("kai.seaded@example.ee", "POFF_CITY", "null").andExpect(status().isBadRequest)
  }

  @Test
  fun `should refuse a setting over 4000 characters`() {
    set("kai.seaded@example.ee", "POFF_CITY", """"${"õ".repeat(3999)}"""").andExpect(status().isBadRequest)
  }

  @Test
  fun `should not reveal the email as the owner`() {
    find("salajane@example.ee")
      .andExpect(jsonPath("$.owner").value(allOf(not(emptyString()), not(containsString("salajane")))))
  }

  private fun find(user: String) = mockMvc.perform(get("/api/preferences").header(USER, user))

  private fun save(
    user: String,
    body: String,
  ) = mockMvc.perform(put("/api/preferences").header(USER, user).contentType(APPLICATION_JSON).content(body))

  private fun set(
    user: String,
    name: String,
    json: String,
  ) = mockMvc.perform(put("/api/preferences/settings/$name").header(USER, user).contentType(APPLICATION_JSON).content(json))

  private fun choose(
    user: String,
    theme: String,
  ) {
    save(user, """{"theme":"$theme"}""").andExpect(status().isNoContent)
  }
}

private const val USER = "X-User-Id"
