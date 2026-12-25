package ee.tenman.portfolio.service.etf

import ch.tutteli.atrium.api.fluent.en_GB.toContain
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.configuration.IntegrationTest
import ee.tenman.portfolio.domain.EtfHolding
import ee.tenman.portfolio.domain.EtfPosition
import ee.tenman.portfolio.domain.Instrument
import ee.tenman.portfolio.domain.Platform
import ee.tenman.portfolio.domain.PortfolioTransaction
import ee.tenman.portfolio.domain.ProviderName
import ee.tenman.portfolio.domain.TransactionType
import ee.tenman.portfolio.repository.EtfHoldingRepository
import ee.tenman.portfolio.repository.EtfPositionRepository
import ee.tenman.portfolio.repository.InstrumentRepository
import ee.tenman.portfolio.repository.PortfolioTransactionRepository
import jakarta.annotation.Resource
import org.junit.jupiter.api.BeforeEach
import org.junit.jupiter.api.Test
import java.math.BigDecimal
import java.time.LocalDate

@IntegrationTest
class EtfBreakdownJsonServiceIT {
  @Resource
  private lateinit var etfBreakdownJsonService: EtfBreakdownJsonService

  @Resource
  private lateinit var instrumentRepository: InstrumentRepository

  @Resource
  private lateinit var etfHoldingRepository: EtfHoldingRepository

  @Resource
  private lateinit var etfPositionRepository: EtfPositionRepository

  @Resource
  private lateinit var portfolioTransactionRepository: PortfolioTransactionRepository

  private lateinit var fund: Instrument
  private lateinit var holding: EtfHolding

  @BeforeEach
  fun setUp() {
    fund = instrumentRepository.save(Instrument(SYMBOL, "Õunafond", "ETF", "EUR", BigDecimal("100"), providerName = ProviderName.FT))
    holding = etfHoldingRepository.save(EtfHolding(name = "Õunaaed AS"))
    etfPositionRepository.save(EtfPosition(fund, holding, LocalDate.of(2026, 3, 2), BigDecimal("100")))
    portfolioTransactionRepository.save(
      PortfolioTransaction(fund, TransactionType.BUY, BigDecimal("2"), BigDecimal("90"), LocalDate.of(2026, 3, 3), Platform.LHV),
    )
  }

  @Test
  fun `should answer with the current price after a refresh`() {
    etfBreakdownJsonService.getHoldingsBreakdown(null, null)
    instrumentRepository.save(fund.apply { currentPrice = BigDecimal("250") })
    etfBreakdownJsonService.refreshHoldingsBreakdown()
    expect(etfBreakdownJsonService.getHoldingsBreakdown(null, emptyList()).decodeToString()).toContain("\"totalValueEur\":500.00")
  }

  @Test
  fun `should answer a benchmark request with the current holdings after a refresh`() {
    etfBreakdownJsonService.getBenchmarkHoldings(SYMBOL)
    etfHoldingRepository.save(holding.apply { name = "Pirnipuu AS" })
    etfBreakdownJsonService.refreshBenchmarkHoldings(SYMBOL)
    expect(etfBreakdownJsonService.getBenchmarkHoldings(SYMBOL).decodeToString()).toContain("Pirnipuu AS")
  }

  companion object {
    private const val SYMBOL = "ÕUN:GER:EUR"
  }
}
