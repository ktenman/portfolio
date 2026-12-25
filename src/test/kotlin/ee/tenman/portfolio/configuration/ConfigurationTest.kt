package ee.tenman.portfolio.configuration

import ch.tutteli.atrium.api.fluent.en_GB.toEndWith
import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.fluent.en_GB.toStartWith
import ch.tutteli.atrium.api.fluent.en_GB.toThrow
import ch.tutteli.atrium.api.verbs.expect
import com.github.tomakehurst.wiremock.client.WireMock.anyUrl
import com.github.tomakehurst.wiremock.client.WireMock.get
import com.github.tomakehurst.wiremock.client.WireMock.okJson
import com.github.tomakehurst.wiremock.client.WireMock.post
import com.github.tomakehurst.wiremock.client.WireMock.urlEqualTo
import com.github.tomakehurst.wiremock.core.WireMockConfiguration.wireMockConfig
import com.github.tomakehurst.wiremock.junit5.WireMockExtension
import ee.tenman.portfolio.cloudflarebypassproxy.CloudflareBypassProxyProperties
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.INTRADAY_REPLAY_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.LOGO_CANDIDATES_CACHE
import ee.tenman.portfolio.configuration.RedisConfiguration.Companion.PLATFORM_SUMMARY_CACHE
import ee.tenman.portfolio.domain.Currency
import ee.tenman.portfolio.domain.TimeRange
import ee.tenman.portfolio.service.logo.ImageSearchLogoService
import feign.FeignException
import feign.Request
import io.github.resilience4j.circuitbreaker.CircuitBreaker
import org.junit.jupiter.api.Test
import org.junit.jupiter.api.assertThrows
import org.junit.jupiter.api.extension.RegisterExtension
import org.springframework.boot.context.properties.ConfigurationProperties
import org.springframework.boot.context.properties.bind.Binder
import org.springframework.boot.context.properties.source.ConfigurationPropertySources
import org.springframework.boot.env.YamlPropertySourceLoader
import org.springframework.cloud.openfeign.FeignClientProperties
import org.springframework.context.annotation.AnnotationConfigApplicationContext
import org.springframework.core.io.FileSystemResource
import org.springframework.data.redis.connection.lettuce.LettuceConnectionFactory
import org.springframework.web.client.ResourceAccessException
import org.springframework.web.client.RestClient
import java.time.Duration
import java.util.concurrent.TimeUnit

class TimeRangeConverterTest {
  private val converter = TimeRangeConverter()

  @Test
  fun `should convert a range code into its enum constant`() {
    expect(converter.convert("6M")).toEqual(TimeRange.SIX_MONTHS)
  }

  @Test
  fun `should throw when the range code is unknown`() {
    expect { converter.convert("42Y") }.toThrow<IllegalArgumentException>()
  }
}

class RedisConfigurationTest {
  @Test
  fun `should expire replayed intraday points after one minute`() {
    val manager = RedisConfiguration().cacheManager(LettuceConnectionFactory()).apply { initializeCaches() }
    val ttl = manager.cacheConfigurations[INTRADAY_REPLAY_CACHE]?.ttlFunction
    expect(ttl?.getTimeToLive("1:LIGHTYEAR", null)).toEqual(Duration.ofMinutes(1))
  }

  @Test
  fun `should expire platform summaries after ten minutes`() {
    val manager = RedisConfiguration().cacheManager(LettuceConnectionFactory()).apply { initializeCaches() }
    val ttl = manager.cacheConfigurations[PLATFORM_SUMMARY_CACHE]?.ttlFunction
    expect(ttl?.getTimeToLive("platform-series-LHV", null)).toEqual(Duration.ofMinutes(10))
  }

  @Test
  fun `should expire logo candidate images after one hour`() {
    val manager = RedisConfiguration().cacheManager(LettuceConnectionFactory()).apply { initializeCaches() }
    val ttl = manager.cacheConfigurations[LOGO_CANDIDATES_CACHE]?.ttlFunction
    expect(ttl?.getTimeToLive("7c9e6679-7425-40de-944b-e07fc1f90ae7", null)).toEqual(Duration.ofHours(1))
  }
}

class RestClientConfigurationTest {
  @RegisterExtension
  val server: WireMockExtension = WireMockExtension.newInstance().options(wireMockConfig().dynamicPort()).build()

  @Test
  fun `should wait for logo search responses beyond the default timeout`() {
    server.stubFor(
      post(anyUrl()).willReturn(
        okJson(
          """{"success":true,"results":[{"image":"https://example.com/logo.png","thumbnail":"","title":"Äri"}]}""",
        ).withFixedDelay(5500),
      ),
    )
    context().use { context ->
      val result = context.getBean(ImageSearchLogoService::class.java).searchLogoCandidates("Äri AS").map { it.imageUrl }
      expect(result).toEqual(listOf("${server.baseUrl()}/duckduckgo/image?url=https%3A%2F%2Fexample.com%2Flogo.png"))
    }
  }

  @Test
  fun `should preserve the default timeout for unrelated HTTP requests`() {
    server.stubFor(get(urlEqualTo("/slow")).willReturn(okJson("{}").withFixedDelay(5500)))
    context().use { context ->
      val client = context.getBean(RestClient::class.java)
      expect {
        client
          .get()
          .uri("${server.baseUrl()}/slow")
          .retrieve()
          .body(String::class.java)
      }.toThrow<ResourceAccessException>()
    }
  }

  private fun context(): AnnotationConfigApplicationContext =
    AnnotationConfigApplicationContext().apply {
      beanFactory.registerSingleton("cloudflareBypassProxyProperties", CloudflareBypassProxyProperties(server.baseUrl()))
      register(RestClientConfiguration::class.java, ImageSearchLogoService::class.java)
      refresh()
    }
}

class JsonMapperFactoryTest {
  @Test
  fun `should return the full json when the serialized value fits within the limit`() {
    expect(JsonMapperFactory.truncatedJson(mapOf("naam" to "Õäöü"))).toEqual("{\"naam\":\"Õäöü\"}")
  }

  @Test
  fun `should append an ellipsis marker when the serialized value exceeds the limit`() {
    expect(JsonMapperFactory.truncatedJson((1..1000).toList())).toEndWith(" ...")
  }

  @Test
  fun `should keep the head of the json when truncating an oversized value`() {
    expect(JsonMapperFactory.truncatedJson((1..1000).toList())).toStartWith("[1,2,3,")
  }
}

class Trading212ScrapingPropertiesTest {
  @Test
  fun `should return ticker for known symbol`() {
    val properties = Trading212ScrapingProperties()
    properties.symbols.add(Trading212SymbolEntry(symbol = "BNKE:PAR:EUR", ticker = "BNKEp_EQ"))

    val ticker = properties.findTickerBySymbol("BNKE:PAR:EUR")

    expect(ticker).toEqual("BNKEp_EQ")
  }

  @Test
  fun `should return null when symbol is unknown`() {
    val properties = Trading212ScrapingProperties()

    val ticker = properties.findTickerBySymbol("UNKNOWN:SYM:EUR")

    expect(ticker).toEqual(null)
  }
}

class FeignClientTimeoutPropertiesTest {
  @Test
  fun `should bind the openrouter read timeout at the prefix spring cloud openfeign declares`() {
    val prefix = FeignClientProperties::class.java.getAnnotation(ConfigurationProperties::class.java).value
    val yaml = YamlPropertySourceLoader().load("application.yml", FileSystemResource("src/main/resources/application.yml"))

    val bound = Binder(ConfigurationPropertySources.from(yaml)).bind(prefix, FeignClientProperties::class.java).get()

    expect(bound.config["openrouter"]?.readTimeout).toEqual(180000)
  }
}

class Resilience4jConfigurationTest {
  @Test
  fun `cannot retry job execution when job fails with illegal state`() {
    val predicate =
      Resilience4jConfiguration()
        .retryRegistry()
        .retry("job-execution")
        .retryConfig.exceptionPredicate

    expect(predicate.test(IllegalStateException("Sector classification failed for all 3 holdings"))).toEqual(false)
  }

  @Test
  fun `should retry job execution when job fails with generic exception`() {
    val predicate =
      Resilience4jConfiguration()
        .retryRegistry()
        .retry("job-execution")
        .retryConfig.exceptionPredicate

    expect(predicate.test(RuntimeException("connection reset by peer"))).toEqual(true)
  }

  @Test
  fun `cannot retry job execution when the provider rejects the request`() {
    val predicate =
      Resilience4jConfiguration()
        .retryRegistry()
        .retry("job-execution")
        .retryConfig.exceptionPredicate
    val request = Request.create(Request.HttpMethod.GET, "https://example.com/hinnad", emptyMap(), null, Charsets.UTF_8, null)

    expect(predicate.test(FeignException.NotFound("Tundmatu sümbol", request, null, emptyMap()))).toEqual(false)
  }

  @Test
  fun `should keep a job breaker closed through ten successful runs of two minutes`() {
    val breaker = Resilience4jConfiguration().circuitBreakerRegistry().circuitBreaker("job-execution:PoffImportJob")

    repeat(10) { breaker.onSuccess(2, TimeUnit.MINUTES) }

    expect(breaker.state).toEqual(CircuitBreaker.State.CLOSED)
  }
}

class FundCurrencyOverridesPropertiesTest {
  @Test
  fun `returns override for exact symbol match`() {
    val props = FundCurrencyOverridesProperties(overrides = mapOf("VWCE:GER:EUR" to "USD"))
    props.validate()
    expect(props.forSymbol("VWCE:GER:EUR")).toEqual(Currency.USD)
  }

  @Test
  fun `returns null for unknown symbol`() {
    val props = FundCurrencyOverridesProperties(overrides = mapOf("FOO:BAR:EUR" to "EUR"))
    props.validate()
    expect(props.forSymbol("UNKNOWN:XYZ:USD")).toEqual(null)
  }

  @Test
  fun `normalizes currency code to uppercase`() {
    val props = FundCurrencyOverridesProperties(overrides = mapOf("FOO:BAR:EUR" to "usd"))
    props.validate()
    expect(props.forSymbol("FOO:BAR:EUR")).toEqual(Currency.USD)
  }

  @Test
  fun `validate fails fast on non-allowlist currency code`() {
    val props = FundCurrencyOverridesProperties(overrides = mapOf("FOO:BAR:EUR" to "XYZ"))
    val ex = assertThrows<IllegalStateException> { props.validate() }
    expect(ex.message!!.contains("XYZ")).toEqual(true)
    expect(ex.message!!.contains("FOO:BAR:EUR")).toEqual(true)
  }

  @Test
  fun `empty overrides is valid`() {
    val props = FundCurrencyOverridesProperties()
    props.validate()
    expect(props.forSymbol("ANY")).toEqual(null)
  }
}
