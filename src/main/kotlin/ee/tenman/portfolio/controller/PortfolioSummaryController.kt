package ee.tenman.portfolio.controller

import ee.tenman.portfolio.configuration.aspect.Loggable
import ee.tenman.portfolio.configuration.aspect.SingleFlight
import ee.tenman.portfolio.domain.BenchmarkIndex
import ee.tenman.portfolio.domain.Platform
import ee.tenman.portfolio.domain.TimeRange
import ee.tenman.portfolio.dto.AnnualWindowsDto
import ee.tenman.portfolio.dto.BenchmarkPointDto
import ee.tenman.portfolio.dto.IntradaySummaryPointDto
import ee.tenman.portfolio.dto.PortfolioSummaryDto
import ee.tenman.portfolio.dto.RangeChangeDto
import ee.tenman.portfolio.dto.XirrWindowsDto
import ee.tenman.portfolio.service.summary.BenchmarkSeriesService
import ee.tenman.portfolio.service.summary.IntradaySummaryService
import ee.tenman.portfolio.service.summary.PortfolioAnnualWindowService
import ee.tenman.portfolio.service.summary.PortfolioCurrentSummaryService
import ee.tenman.portfolio.service.summary.PortfolioRangeChangeService
import ee.tenman.portfolio.service.summary.PortfolioSummaryHistoricalService
import ee.tenman.portfolio.service.summary.PortfolioSummarySeriesService
import ee.tenman.portfolio.service.summary.PortfolioXirrWindowService
import ee.tenman.portfolio.service.summary.SummaryService
import org.slf4j.LoggerFactory
import org.springframework.data.domain.Page
import org.springframework.http.HttpStatus
import org.springframework.web.bind.annotation.GetMapping
import org.springframework.web.bind.annotation.PostMapping
import org.springframework.web.bind.annotation.RequestMapping
import org.springframework.web.bind.annotation.RequestParam
import org.springframework.web.bind.annotation.ResponseStatus
import org.springframework.web.bind.annotation.RestController

@RestController
@RequestMapping("/api/portfolio-summary")
class PortfolioSummaryController(
  private val summaryService: SummaryService,
  private val currentSummaryService: PortfolioCurrentSummaryService,
  private val xirrWindowService: PortfolioXirrWindowService,
  private val annualWindowService: PortfolioAnnualWindowService,
  private val seriesService: PortfolioSummarySeriesService,
  private val historicalService: PortfolioSummaryHistoricalService,
  private val rangeChangeService: PortfolioRangeChangeService,
  private val benchmarkSeriesService: BenchmarkSeriesService,
  private val intradaySummaryService: IntradaySummaryService,
) {
  private val log = LoggerFactory.getLogger(javaClass)

  @PostMapping("/recalculate")
  @ResponseStatus(HttpStatus.OK)
  @Loggable
  fun recalculatePortfolioSummaries(): Map<String, Any> {
    log.info("Received request to recalculate all portfolio summaries")
    val startTime = System.currentTimeMillis()
    val count = summaryService.recalculateAllDailySummaries()
    val duration = System.currentTimeMillis() - startTime
    return mapOf(
      "success" to true,
      "message" to "Successfully recalculated $count daily summaries",
      "count" to count,
      "durationMs" to duration,
    )
  }

  @GetMapping("/historical")
  @Loggable
  @SingleFlight
  fun getHistoricalPortfolioSummary(
    @RequestParam page: Int,
    @RequestParam size: Int,
    @RequestParam(required = false) platforms: List<String>?,
  ): Page<PortfolioSummaryDto> = historicalService.getHistorical(page, size, Platform.parseList(platforms))

  @GetMapping("/current")
  @Loggable
  @SingleFlight
  fun getCurrentPortfolioSummary(
    @RequestParam(required = false) platforms: List<String>?,
  ): PortfolioSummaryDto = currentSummaryService.getCurrent(Platform.parseList(platforms))

  @GetMapping("/series")
  @Loggable
  @SingleFlight
  fun getSummarySeries(
    @RequestParam(defaultValue = TimeRange.DEFAULT_CODE) range: TimeRange,
    @RequestParam(required = false) platforms: List<String>?,
  ): List<PortfolioSummaryDto> = seriesService.getSeries(range, Platform.parseList(platforms))

  @GetMapping("/intraday")
  @Loggable
  @SingleFlight
  fun getIntradaySeries(
    @RequestParam(defaultValue = TimeRange.DEFAULT_CODE) range: TimeRange,
    @RequestParam(required = false) platforms: List<String>?,
  ): List<IntradaySummaryPointDto> = intradaySummaryService.getPoints(range, Platform.parseList(platforms))

  @GetMapping("/benchmark")
  @Loggable
  fun getBenchmarkSeries(
    @RequestParam(defaultValue = TimeRange.DEFAULT_CODE) range: TimeRange,
    @RequestParam(defaultValue = "SP500") index: BenchmarkIndex,
  ): List<BenchmarkPointDto> = benchmarkSeriesService.getSeries(range, index)

  @GetMapping("/range-change")
  @Loggable
  @SingleFlight
  fun getRangeChange(
    @RequestParam(defaultValue = TimeRange.DEFAULT_CODE) range: TimeRange,
    @RequestParam(required = false) platforms: List<String>?,
  ): RangeChangeDto = rangeChangeService.calculate(range, Platform.parseList(platforms))

  @GetMapping("/xirr-windows")
  @Loggable
  @SingleFlight
  fun getXirrWindows(
    @RequestParam(required = false) platforms: List<String>?,
  ): XirrWindowsDto = xirrWindowService.calculate(Platform.parseList(platforms))

  @GetMapping("/annual-windows")
  @Loggable
  @SingleFlight
  fun getAnnualWindows(
    @RequestParam(required = false) platforms: List<String>?,
  ): AnnualWindowsDto = annualWindowService.calculate(Platform.parseList(platforms))
}
