# Backend Rules (Kotlin / Spring Boot)

- Dependencies: Gradle Version Catalog `gradle/libs.versions.toml`, used as `alias(libs.library.name)` in `build.gradle.kts`
- Config: `src/main/resources/application.yml`; several Compose files for the different environments; CI/CD in `.github/workflows/`, which deploys with a health check
- Silence "A restricted method in java.lang.System has been called" with `export GRADLE_OPTS="--enable-native-access=ALL-UNNAMED"`

## Kotlin Style

- No blank lines and no comments inside method bodies
- Names: variables single-word nouns, methods single-word verbs when possible, except Kotlin idioms like `findBySymbol`
- Log and error messages: one sentence, no final period; exception messages carry as much context as possible
- Fail fast, not fail safe: throw early, use domain-specific exceptions, never swallow an exception silently
- `runCatching { }.getOrElse { }` instead of try-catch
- Constructors contain only assignments
- `val` over `var`; data classes for DTOs and value objects
- Guard clauses: check the null or negative case first and return early (`val content = response.content ?: return null`), keep the happy path last and unnested, never `if (ok) { … } else { … }` around a body
- Extract a large method into private methods with one purpose each, named for what they do, not how
- Prefer return values over mutated parameters
- Extension functions for domain operations, `when` over if-else chains, `?.let { }` and `?: return` for nulls, `also`/`apply`/`let`/`run`/`with` where they fit
- `map`, `filter`, `fold` over imperative loops; `generateSequence` over while loops with mutable state
- Never write fully qualified names in code: import the type or function (`Method`, not `java.lang.reflect.Method`; `nullValue()` or `Matchers.nullValue()`, not `org.hamcrest.Matchers.nullValue()`) and alias a clash with `import ... as ...`
- Write the UTC zone as `ZoneOffset.UTC`, never `ZoneId.of("UTC")`, in main code and tests: the constant can't be misspelled, and the two are different zones, so a `ZonedDateTime` in one never equals the same instant in the other
- **Never nest data classes inside service classes**: a DTO declared there is not reusable or testable. Declare it at the top level
- **Group related top-level declarations in one file**: DTOs, enums, exceptions, value objects and `@ConfigurationProperties` of one cluster live together (`DiversificationDtos.kt`, `LightyearResponses.kt`), named for the cluster. Only Spring stereotypes (`@Service`, `@Component`, `@RestController`, `@Configuration`, `@RestControllerAdvice`) and JPA `@Entity` classes need a file each; ArchUnit enforces it

## Clean Architecture

**Mandatory for all new features**; non-compliance is rejected in review. Dependencies flow inward: Controllers → Services → Repositories.

- **Controllers are thin**: HTTP mapping and delegation only, 1-2 lines per method (`fun getSummary(): SummaryDto = summaryService.getSummaryDto()`), with no calculation or data transformation
- **Services hold all business logic**: one service, one domain concern. They orchestrate, own transactions and caching, and return DTOs when the mapping involves business logic. Under 300 lines; split a larger one by domain and compose the parts
- **Repositories only access data**: simple CRUD, no business logic
- Unit tests cover all new business logic

### Proxy annotations ignore self-invocation

**CRITICAL**: `@Cacheable`, `@Transactional` and other proxy-based annotations do nothing when a method is called from within its own class, because the call bypasses the Spring AOP proxy. Put the annotated method in a separate service (`MyCacheService.getCachedData()` called from `MyService`). Do not inject the class into itself with `@Lazy`: ArchUnit bans it.

```kotlin
// ❌ WRONG: self-invocation, the cache is bypassed
@Service
class MyService {
  @Cacheable("cache")
  fun getCachedData(): Data = repository.findAll()

  fun processData(): Result = transform(getCachedData())
}

// ✅ CORRECT: the call goes through the proxy of another service
@Service
class MyService(private val cacheService: MyCacheService) {
  fun processData(): Result = transform(cacheService.getCachedData())
}
```

### Network I/O stays outside transactions

**CRITICAL**: HTTP calls, downloads and external APIs never run inside `@Transactional`: they hold a database connection while they wait, which exhausts the pool. Split the persistence into its own service: `HoldingService.saveHoldings` calls `HoldingPersistenceService.saveAll` (`@Transactional`, commits on return) and downloads the logos after it.

```kotlin
// ❌ WRONG: the download holds the connection
@Transactional
fun saveHoldings(holdings: List<HoldingData>) {
  holdings.forEach { data ->
    val holding = repository.save(Holding(data.name))
    downloadLogo(holding, data.logoUrl)
  }
}

// ✅ CORRECT: the transaction commits in saveAll, then the network calls run
fun saveHoldings(holdings: List<HoldingData>) {
  val saved = persistenceService.saveAll(holdings)
  saved.forEach { holding -> downloadLogo(holding, holding.logoUrl) }
}
```

## Traps

- Name a migration `VYYYYMMDDHHMM__description.sql` with the current date and time, in `src/main/resources/db/migration/`. Never commit trades: migrations that write `portfolio_transaction` go to the private repository cloned into the gitignored `trades/`
- After changing the fields of `Instrument`, `PortfolioTransaction` or `PortfolioDailySummary`, bump the `-vN` of every cache in `RedisConfiguration` that holds them, or old entries load with the new fields null
- The deployed backend is a GraalVM native image, and Spring fixes its beans at build time. Any `@ConditionalOnProperty` or `@ConditionalOnBooleanProperty` switch or `@FeignClient` URL, new or old, keeps its build-time value and ignores the server's: today `TELEGRAM_BOT_ENABLED`, `MANAGEMENT_SERVER_PORT`, `SPRINGDOC_APIDOCS_ENABLED`, `SCHEDULING_ENABLED`, `POFF_ENABLED`, `CLOUDFLARE_BYPASS_PROXY_URL` and the OTLP tracing endpoint. Change one in both the `build-push` job of `ci.yml` and `docker-compose.yml`, together with a backend change, because those two files alone do not rebuild the backend
- New reflection, resources, serialization or image code can fail only in the native image: read `src/native-image.md` first

## Testing

- **Unit**: MockK, never Mockito; prefer fakes and stubs over mocks when possible
- **Integration**: `@IntegrationTest` starts PostgreSQL, Redis and S3 storage with Testcontainers; WireMock for external APIs; `scheduling.enabled=false` turns jobs off
- **E2E**: Selenide with a retry mechanism; screenshots of failures are in the build artifacts
- **Frontend**: Vue Test Utils with Vitest
- Test business logic, not framework functionality
- Logs: `/tmp/portfolio-backend.log`, `/tmp/portfolio-frontend.log`

### Atrium

All Kotlin assertions use Atrium:

```kotlin
import ch.tutteli.atrium.api.fluent.en_GB.*
import ch.tutteli.atrium.api.verbs.expect

expect(value).toEqual(expected)                      // also notToEqual
expect(value).notToEqualNull().toContainExactly("A") // chain with dots, never notToEqualNull { ... }
expect(collection).toContain(element)                // also toContainExactly(...), toHaveSize(n)
expect(string).notToBeEmpty()
expect(number).toBeGreaterThan(value)                // also toBeLessThan, toBeGreaterThanOrEqualTo, toBeLessThanOrEqualTo
expect(decimal).toEqualNumerically(expected)         // nullable: expect(decimal).notToEqualNull().toEqualNumerically(expected)
```

- NEVER `toEqual()` on a `BigDecimal`: it compares scale too
- NEVER `expect(value != null).toEqual(true)`: use `notToEqualNull()`

### Writing Tests

- Every change is covered by a unit test
- Names are full English sentences in backticks stating what the object does: `` `should return empty list when no transactions exist`() ``; spell "cannot" and "dont" without apostrophes
- One behavior per test, as short as possible (best: a single statement), with nothing irrelevant to its purpose; the assertion is the last statement
- Straight-line code: no `if`, `when`, loops, `forEach`, `repeat`, `try`, `runCatching` or logic inside `match { }`; assert a failure with `expect { … }.toThrow<…>()`, build the state a test needs directly, and compare what a small named helper reads against literal values
- Irregular inputs, such as non-ASCII strings, where appropriate
- No attributes shared between test methods; prepare a clean state at the start instead of cleaning up afterwards
- Close the resources a test uses (files, sockets, connections)
- No production functionality that only tests use; no assertions on side effects such as logging
- Assume no Internet connection; never mock the file system, sockets or memory managers; get ephemeral TCP ports from a library function
- Inline small fixtures, create large ones at runtime, load none from files; supplementary fixture objects may remove duplication
- Always stop waiting on a timeout; retry potentially flaky blocks; never rely on the default configuration of the object under test
- Temporary files go in temporary directories, not the codebase
