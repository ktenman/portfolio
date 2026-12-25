package ee.tenman.portfolio.controller

import ee.tenman.portfolio.configuration.IntegrationTest
import jakarta.annotation.Resource
import org.junit.jupiter.params.ParameterizedTest
import org.junit.jupiter.params.provider.ValueSource
import org.springframework.test.web.servlet.MockMvc
import org.springframework.test.web.servlet.request.MockMvcRequestBuilders.get
import org.springframework.test.web.servlet.result.MockMvcResultMatchers.status

@IntegrationTest
class EtfBreakdownControllerIT {
  @Resource
  private lateinit var mockMvc: MockMvc

  @ParameterizedTest
  @ValueSource(strings = ["/api/etf-breakdown", "/api/etf-breakdown/benchmark?symbol=ÕUN:GER:EUR"])
  fun `should answer not modified when the holdings are unchanged since the last request`(url: String) {
    val etag =
      mockMvc
        .perform(get(url))
        .andReturn()
        .response
        .getHeader("ETag")
        .orEmpty()
    mockMvc.perform(get(url).header("If-None-Match", etag)).andExpect(status().isNotModified)
  }
}
