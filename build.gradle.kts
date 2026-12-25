import org.graalvm.buildtools.gradle.dsl.GraalVMExtension
import org.hibernate.orm.tooling.gradle.HibernateOrmSpec
import java.util.concurrent.TimeUnit

plugins {
  alias(libs.plugins.spring.boot)
  alias(libs.plugins.spring.dependency.management)
  alias(libs.plugins.kotlin.jpa)
  alias(libs.plugins.kotlin.jvm)
  alias(libs.plugins.kotlin.spring)
  id("jacoco")
  alias(libs.plugins.ktlint)
  alias(libs.plugins.detekt)
  alias(libs.plugins.typescript.generator)
  alias(libs.plugins.pitest)
  alias(libs.plugins.graalvm.native) apply false
  alias(libs.plugins.hibernate.orm) apply false
}

group = "ee.tenman"
version = "0.0.1-SNAPSHOT"

java {
  toolchain {
    languageVersion = JavaLanguageVersion.of(25)
  }
}

repositories {
  mavenCentral()
  maven { url = uri("https://djl.ai/maven") }
  maven { url = uri("https://repo.spring.io/milestone") }
}

dependencies {
  implementation(libs.springdoc.openapi.starter.webmvc.ui)
  implementation(libs.jsoup)
  implementation(libs.pdfbox)
  implementation(libs.spring.boot.starter.data.jpa)
  implementation(libs.spring.boot.starter.validation)
  implementation(libs.spring.boot.starter.data.redis)
  implementation(libs.spring.boot.starter.webmvc)
  implementation(libs.spring.cloud.starter.openfeign)
  implementation(libs.jackson.module.kotlin)

  implementation(libs.spring.boot.starter.actuator)
  implementation(libs.micrometer.registry.prometheus)
  implementation(libs.spring.boot.starter.opentelemetry) {
    exclude(group = "io.micrometer", module = "micrometer-registry-otlp")
  }
  implementation(libs.datasource.micrometer.spring.boot)
  implementation(libs.spring.boot.starter.aspectj)
  implementation(libs.spring.boot.starter.flyway)
  implementation(libs.flyway.database.postgresql)
  implementation(libs.kotlin.reflect)
  implementation(libs.resilience4j.circuitbreaker)
  implementation(libs.resilience4j.retry)
  implementation(libs.resilience4j.kotlin)
  implementation(libs.resilience4j.micrometer)
  implementation(libs.feign.micrometer)
  implementation(libs.kotlinx.coroutines.core)
  implementation(libs.telegrambots.spring.boot.starter) {
    exclude(group = "org.glassfish.jersey.containers", module = "jersey-container-grizzly2-http")
    exclude(group = "org.glassfish.jersey.core", module = "jersey-server")
    exclude(group = "org.glassfish.jersey.inject", module = "jersey-hk2")
    exclude(group = "org.glassfish.jersey.media", module = "jersey-media-json-jackson")
    exclude(group = "com.fasterxml.jackson.jaxrs", module = "jackson-jaxrs-json-provider")
    exclude(group = "com.fasterxml.jackson.module", module = "jackson-module-jaxb-annotations")
  }

  implementation(libs.minio)

  compileOnly(libs.graalvm.nativeimage)
  developmentOnly(libs.spring.boot.docker.compose)
  runtimeOnly(libs.postgresql)
  testImplementation(libs.spring.boot.starter.test) {
    exclude(group = "org.mockito", module = "mockito-core")
    exclude(group = "org.mockito", module = "mockito-junit-jupiter")
    exclude(group = "org.assertj", module = "assertj-core")
  }
  testImplementation(libs.spring.boot.starter.webmvc.test)
  testImplementation(libs.spring.boot.testcontainers)
  testImplementation(libs.kotlin.test.junit5)
  testImplementation(libs.wiremock.spring.boot)
  testImplementation(libs.testcontainers.junit.jupiter)
  testImplementation(libs.junit.jupiter.api)
  testImplementation(libs.testcontainers.postgresql)
  testImplementation(libs.mockk)
  testImplementation(libs.spring.mockk)
  testImplementation(libs.archunit.junit5)
  testImplementation(libs.atrium.fluent) {
    exclude("org.jetbrains.kotlin")
  }
  testImplementation(libs.datafaker)
  testImplementation(libs.kotest.property)
  testImplementation(libs.selenide)
  testRuntimeOnly(libs.junit.platform.launcher)
  testRuntimeOnly(libs.junit.jupiter.engine)
}

configurations.all {
  exclude(group = "org.bouncycastle", module = "bcprov-jdk18on")
}

dependencyManagement {
  imports {
    mavenBom(
      libs.spring.cloud.dependencies
      .get()
      .toString(),
        )
    mavenBom(
      libs.resilience4j.bom
        .get()
        .toString(),
    )
  }
}

kotlin {
  compilerOptions {
    freeCompilerArgs.addAll("-Xjsr305=strict", "-Xannotation-default-target=param-property")
  }
}
val isE2ETestEnvironmentEnabled = System.getenv("E2E")?.toBoolean() == true
println("E2E environment variable: $isE2ETestEnvironmentEnabled")

val test by tasks.getting(Test::class) {
  useJUnitPlatform()
  configurePodmanSocketOverride()
  if (isE2ETestEnvironmentEnabled) {
    configureE2ETestEnvironment()
  } else {
    exclude("**/e2e/**")
    maxParallelForks = 2
    finalizedBy(":jacocoTestReport")
  }

  jvmArgs("-Xmx1g")

  reports {
    html.required = true
    junitXml.required = true
  }

  testLogging {
    events("passed", "skipped", "failed")
    showExceptions = true
    showCauses = true
    showStackTraces = true
    exceptionFormat = org.gradle.api.tasks.testing.logging.TestExceptionFormat.FULL
  }
}

fun Test.configurePodmanSocketOverride() {
  if (System.getenv("TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE") != null) return
  val client = System.getenv("DOCKER_HOST")?.removePrefix("unix://") ?: return
  val machine = podman("machine", "inspect", "--format", "{{.ConnectionInfo.PodmanSocket.Path}}") ?: return
  if (client != machine) return
  val daemon = podman("info", "--format", "{{.Host.RemoteSocket.Path}}") ?: return
  environment("TESTCONTAINERS_DOCKER_SOCKET_OVERRIDE", daemon.removePrefix("unix://"))
}

fun podman(vararg args: String): String? =
  runCatching {
    val process = ProcessBuilder("podman", *args).start()
    if (!process.waitFor(10, TimeUnit.SECONDS)) {
      process.destroyForcibly()
      return@runCatching null
    }
    val output =
      process.inputStream
        .bufferedReader()
        .readText()
        .trim()
    if (process.exitValue() == 0 && output.isNotEmpty()) output else null
  }.getOrNull()

fun Test.configureE2ETestEnvironment() {
  include("**/e2e/**")
  extensions.configure<JacocoTaskExtension> { isEnabled = false }
  outputs.cacheIf { false }
  outputs.upToDateWhen { false }
  val properties =
    mutableMapOf(
      "webdriver.chrome.logfile" to "build/reports/chromedriver.log",
      "webdriver.chrome.verboseLogging" to "true",
    )
  if (project.hasProperty("headless")) {
    properties["chromeoptions.args"] = "--headless,--no-sandbox,--disable-gpu"
  }
  systemProperties.putAll(properties)
}

val skipJacoco: Boolean = false
val jacocoEnabled: Boolean = true
tasks.withType<JacocoReport> {
  isEnabled = jacocoEnabled
  if (skipJacoco) {
    enabled = false
  }
  reports {
    xml.required = true
    html.required = true
    csv.required = false
  }
}

configure<org.jlleitschuh.gradle.ktlint.KtlintExtension> {
  version.set(libs.versions.ktlint.get())
  android.set(false)
  ignoreFailures.set(false)
  reporters {
    reporter(org.jlleitschuh.gradle.ktlint.reporter.ReporterType.HTML)
    reporter(org.jlleitschuh.gradle.ktlint.reporter.ReporterType.CHECKSTYLE)
  }
  filter {
    exclude("**/generated/**")
    include("**/kotlin/**")
  }
}

configure<cz.habarta.typescript.generator.gradle.TypeScriptGeneratorExtension> {
  jsonLibrary.set(cz.habarta.typescript.generator.JsonLibrary.jackson2)
  classes.set(
    listOf(
      "ee.tenman.portfolio.dto.InstrumentDto",
      "ee.tenman.portfolio.dto.InstrumentsResponse",
      "ee.tenman.portfolio.dto.TransactionRequestDto",
      "ee.tenman.portfolio.dto.TransactionResponseDto",
      "ee.tenman.portfolio.dto.TransactionSummaryDto",
      "ee.tenman.portfolio.dto.TransactionsWithSummaryDto",
      "ee.tenman.portfolio.dto.PortfolioSummaryDto",
      "ee.tenman.portfolio.dto.XirrWindowDto",
      "ee.tenman.portfolio.dto.XirrWindowsDto",
      "ee.tenman.portfolio.dto.AnnualWindowDto",
      "ee.tenman.portfolio.dto.AnnualWindowsDto",
      "ee.tenman.portfolio.dto.RangeChangeDto",
      "ee.tenman.portfolio.dto.IntradaySummaryPointDto",
      "ee.tenman.portfolio.dto.BenchmarkPointDto",
      "ee.tenman.portfolio.dto.EtfHoldingBreakdownDto",
      "ee.tenman.portfolio.dto.BenchmarkHoldingDto",
      "ee.tenman.portfolio.dto.EtfDiagnosticDto",
      "ee.tenman.portfolio.dto.CalculationResult",
      "ee.tenman.portfolio.dto.DiversificationCalculatorRequestDto",
      "ee.tenman.portfolio.dto.DiversificationCalculatorResponseDto",
      "ee.tenman.portfolio.dto.DiversificationHoldingSearchRequestDto",
      "ee.tenman.portfolio.dto.EtfDetailDto",
      "ee.tenman.portfolio.dto.FundReportDto",
      "ee.tenman.portfolio.dto.CollectionStatusDto",
      "ee.tenman.portfolio.dto.CollectionStatus",
      "ee.tenman.portfolio.dto.CollectionItemStatusDto",
      "ee.tenman.portfolio.dto.UserPreferenceDto",
      "ee.tenman.portfolio.domain.SettingName",
      "ee.tenman.portfolio.domain.Currency",
      "ee.tenman.portfolio.domain.Platform",
      "ee.tenman.portfolio.domain.PlatformDto",
      "ee.tenman.portfolio.domain.EnumsResponse",
      "ee.tenman.portfolio.domain.ProviderName",
      "ee.tenman.portfolio.domain.TransactionType",
      "ee.tenman.portfolio.domain.BenchmarkIndex",
      "ee.tenman.portfolio.domain.TimeRange",
      "ee.tenman.portfolio.domain.LiveUpdate",
      "ee.tenman.portfolio.domain.PoffCatalogueResponse",
      "ee.tenman.portfolio.service.radio.RecordingSummary",
      "ee.tenman.portfolio.service.radio.TranscriptLine",
      "ee.tenman.portfolio.service.radio.TranscriptSection",
      "ee.tenman.portfolio.service.radio.RadioDigest",
      "ee.tenman.portfolio.service.radio.DigestBuild",
      "ee.tenman.portfolio.service.radio.CutReview",
      "ee.tenman.portfolio.service.radio.JingleReview",
      "ee.tenman.portfolio.service.radio.ManualCut",
      "ee.tenman.portfolio.service.radio.CutContext",
      "ee.tenman.portfolio.service.radio.RadioProgrammeDto",
      "ee.tenman.portfolio.service.radio.ProgrammeChoice",
      "ee.tenman.portfolio.service.radio.RadioStation",
      "ee.tenman.portfolio.service.radio.RadioDay",
      "ee.tenman.portfolio.service.radio.AiringChoice",
      "ee.tenman.portfolio.service.radio.RadioPositionDto",
      "ee.tenman.portfolio.service.radio.RadioSpot",
      "ee.tenman.portfolio.service.radio.RadioRate",
      "ee.tenman.portfolio.service.radio.RadioPlayerChoice",
      "ee.tenman.portfolio.service.radio.RadioPlayerDto",
      "ee.tenman.portfolio.service.radio.RadioSearch",
    "ee.tenman.portfolio.service.radio.CutChoice",
    ),
  )
  outputKind.set(cz.habarta.typescript.generator.TypeScriptOutputKind.module)
  outputFileType.set(cz.habarta.typescript.generator.TypeScriptFileType.implementationFile)
  outputFile.set("ui/models/generated/domain-models.ts")
  mapEnum.set(cz.habarta.typescript.generator.EnumMapping.asEnum)
  mapDate.set(cz.habarta.typescript.generator.DateMapping.asString)
  nonConstEnums.set(true)
}

tasks.named("compileKotlin") {
  finalizedBy("generateTypeScript")
}

tasks.named("generateTypeScript") {
  doLast {
    val generatedFile = file("ui/models/generated/domain-models.ts")
    if (generatedFile.exists()) {
      var content = generatedFile.readText()

      // Remove timestamp to prevent unnecessary git diffs
      content =
        content.replace(
        Regex("// Generated using typescript-generator version .+ on .+"),
        "// Generated using typescript-generator (timestamp removed to prevent git churn)",
      )

      // Remove export from DateAsString (internal type)
      content = content.replace("export type DateAsString = string", "type DateAsString = string")

      generatedFile.writeText(content)
      println("Post-processed: Removed timestamp and export from DateAsString")
    }
  }
}

detekt {
  buildUponDefaultConfig = true
  allRules = false
  config.setFrom(files("$projectDir/detekt.yml"))
}

configurations.matching { it.name == "detekt" || it.name == "ktlint" }.configureEach {
  resolutionStrategy.eachDependency {
    if (requested.group == "org.jetbrains.kotlin") requested.version?.let { useVersion(it) }
  }
}

tasks.withType<dev.detekt.gradle.Detekt>().configureEach {
  reports {
    html.required.set(true)
    checkstyle.required.set(true)
    sarif.required.set(false)
    markdown.required.set(false)
  }
}

pitest {
  junit5PluginVersion.set("1.2.3")
  addJUnitPlatformLauncher.set(false)
  pitestVersion.set(libs.versions.pitest.get())
  targetClasses.set(
    listOf(
      "ee.tenman.portfolio.service.calculation.XirrCalculationService",
      "ee.tenman.portfolio.service.calculation.HoldingsCalculationService",
      "ee.tenman.portfolio.service.calculation.InvestmentMetricsService",
      "ee.tenman.portfolio.service.calculation.xirr.*",
      "ee.tenman.portfolio.service.transaction.TransactionService",
    ),
  )
  targetTests.set(
    listOf(
      "ee.tenman.portfolio.service.calculation.*Test",
      "ee.tenman.portfolio.service.transaction.*Test",
    ),
  )
  threads.set(4)
  outputFormats.set(listOf("HTML", "XML"))
  mutationThreshold.set(40)
  coverageThreshold.set(75)
  timestampedReports.set(false)
  useClasspathFile.set(true)
  excludedClasses.set(
    listOf(
      "ee.tenman.portfolio.service.*IT",
      "ee.tenman.portfolio.service.*IntegrationTest",
    ),
  )
}

if (providers.gradleProperty("native").isPresent) {
  apply(plugin = "org.graalvm.buildtools.native")
  apply(plugin = "org.hibernate.orm")
  configure<HibernateOrmSpec> {
    enhancement { }
  }
  configure<GraalVMExtension> {
    binaries.named("main") {
      resources.autodetect()
      buildArgs.addAll(
        "-H:+UnlockExperimentalVMOptions",
        "-H:Preserve=package=ee.tenman.portfolio.*,package=io.minio.*,package=org.simpleframework.xml.core,package=org.telegram.telegrambots.*",
        "-H:ExcludeResources=META-INF/services/org\\.hibernate\\.bytecode\\.spi\\.BytecodeProvider",
        "-H:IncludeResources=org/apache/(pdfbox/resources/.*|fontbox/(cmap/[^.]+|unicode/.*\\.txt))",
        "-H:+AddAllCharsets",
        "-H:InitialCollectionPolicy=BySpaceAndTime",
        "-R:PercentTimeInIncrementalCollection=75",
      )
    }
  }
  tasks.named("processAot") {
    outputs.upToDateWhen { false }
    outputs.cacheIf { false }
  }
}
