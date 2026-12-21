package ee.tenman.portfolio.service.calculation

import ch.tutteli.atrium.api.fluent.en_GB.toEqual
import ch.tutteli.atrium.api.fluent.en_GB.toEqualNumerically
import ch.tutteli.atrium.api.verbs.expect
import ee.tenman.portfolio.model.FinancialConstants.CALCULATION_SCALE
import ee.tenman.portfolio.testing.fixture.TransactionFixtures
import org.junit.jupiter.api.Test
import java.math.BigDecimal

class InvestmentMathTest {
  private val testInstrument = TransactionFixtures.createInstrument()

  @Test
  fun `should calculateRealizedProfit with sell transactions having realized profits`() {
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("10"), BigDecimal("100")),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("5"), BigDecimal("120")).apply {
          realizedProfit = BigDecimal("100")
        },
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("3"), BigDecimal("130")).apply {
          realizedProfit = BigDecimal("90")
        },
      )
    val result = InvestmentMath.calculateRealizedProfit(transactions)
    expect(result).toEqualNumerically(BigDecimal("190"))
  }

  @Test
  fun `should calculateRealizedProfit returns zero when no sell transactions`() {
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("10"), BigDecimal("100")),
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("5"), BigDecimal("110")),
      )
    val result = InvestmentMath.calculateRealizedProfit(transactions)
    expect(result).toEqualNumerically(BigDecimal.ZERO)
  }

  @Test
  fun `should calculateRealizedProfit handles null realized profit as zero`() {
    val transactions =
      listOf(
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("5"), BigDecimal("120")).apply {
          realizedProfit = null
        },
      )
    val result = InvestmentMath.calculateRealizedProfit(transactions)
    expect(result).toEqualNumerically(BigDecimal.ZERO)
  }

  @Test
  fun `should calculateRealizedProfit with empty transactions returns zero`() {
    val result = InvestmentMath.calculateRealizedProfit(emptyList())
    expect(result).toEqualNumerically(BigDecimal.ZERO)
  }

  @Test
  fun `should keep the cost of the shares still held after a sale`() {
    expect(InvestmentMath.remainingCost(BigDecimal("100"), BigDecimal("1"), BigDecimal("3")))
      .toEqualNumerically(BigDecimal("66.6666666667"))
  }

  @Test
  fun `should round the remaining cost to the calculation scale`() {
    expect(InvestmentMath.remainingCost(BigDecimal("10.123456789012"), BigDecimal("1"), BigDecimal("4")).scale())
      .toEqual(CALCULATION_SCALE)
  }

  @Test
  fun `should calculateTotalBuys with multiple buy transactions`() {
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("10"), BigDecimal("100")),
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("5"), BigDecimal("120"), commission = BigDecimal("3")),
      )
    val result = InvestmentMath.calculateTotalBuys(transactions)
    expect(result).toEqualNumerically(BigDecimal("1608"))
  }

  @Test
  fun `should calculateTotalBuys excludes sell transactions`() {
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("10"), BigDecimal("100")),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("5"), BigDecimal("120"), commission = BigDecimal("3")),
      )
    val result = InvestmentMath.calculateTotalBuys(transactions)
    expect(result).toEqualNumerically(BigDecimal("1005"))
  }

  @Test
  fun `should calculateTotalBuys with empty transactions returns zero`() {
    val result = InvestmentMath.calculateTotalBuys(emptyList())
    expect(result).toEqualNumerically(BigDecimal.ZERO)
  }

  @Test
  fun `should calculateTotalSells with multiple sell transactions`() {
    val transactions =
      listOf(
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("10"), BigDecimal("120")),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("5"), BigDecimal("130"), commission = BigDecimal("3")),
      )
    val result = InvestmentMath.calculateTotalSells(transactions)
    expect(result).toEqualNumerically(BigDecimal("1842"))
  }

  @Test
  fun `should calculateTotalSells excludes buy transactions`() {
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("10"), BigDecimal("100")),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("5"), BigDecimal("120"), commission = BigDecimal("3")),
      )
    val result = InvestmentMath.calculateTotalSells(transactions)
    expect(result).toEqualNumerically(BigDecimal("597"))
  }

  @Test
  fun `should calculateTotalSells with empty transactions returns zero`() {
    val result = InvestmentMath.calculateTotalSells(emptyList())
    expect(result).toEqualNumerically(BigDecimal.ZERO)
  }

  @Test
  fun `should calculateBuyQuantity with multiple buy transactions`() {
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("10"), BigDecimal("100")),
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("15"), BigDecimal("110")),
      )
    val result = InvestmentMath.calculateBuyQuantity(transactions)
    expect(result).toEqualNumerically(BigDecimal("25"))
  }

  @Test
  fun `should calculateBuyQuantity excludes sell transactions`() {
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("10"), BigDecimal("100")),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("5"), BigDecimal("120")),
      )
    val result = InvestmentMath.calculateBuyQuantity(transactions)
    expect(result).toEqualNumerically(BigDecimal("10"))
  }

  @Test
  fun `should calculateSellQuantity with multiple sell transactions`() {
    val transactions =
      listOf(
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("5"), BigDecimal("120")),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("3"), BigDecimal("130")),
      )
    val result = InvestmentMath.calculateSellQuantity(transactions)
    expect(result).toEqualNumerically(BigDecimal("8"))
  }

  @Test
  fun `should calculateRealizedGains with profit scenario`() {
    val sellQuantity = BigDecimal("50")
    val buyQuantity = BigDecimal("100")
    val totalBuys = BigDecimal("5000")
    val totalSells = BigDecimal("3500")
    val result = InvestmentMath.calculateRealizedGains(sellQuantity, buyQuantity, totalBuys, totalSells)
    expect(result).toEqualNumerically(BigDecimal("1000"))
  }

  @Test
  fun `should calculateRealizedGains returns zero when totalSells is zero`() {
    val result =
      InvestmentMath.calculateRealizedGains(
        BigDecimal("50"),
        BigDecimal("100"),
        BigDecimal("5000"),
        BigDecimal.ZERO,
      )
    expect(result).toEqualNumerically(BigDecimal.ZERO)
  }

  @Test
  fun `should calculateRealizedGains returns zero when totalBuys is zero`() {
    val result =
      InvestmentMath.calculateRealizedGains(
        BigDecimal("50"),
        BigDecimal("100"),
        BigDecimal.ZERO,
        BigDecimal("3000"),
      )
    expect(result).toEqualNumerically(BigDecimal.ZERO)
  }

  @Test
  fun `should calculateRealizedGains returns zero when buyQuantity is zero`() {
    val result =
      InvestmentMath.calculateRealizedGains(
        BigDecimal("50"),
        BigDecimal.ZERO,
        BigDecimal("5000"),
        BigDecimal("3000"),
      )
    expect(result).toEqualNumerically(BigDecimal.ZERO)
  }

  @Test
  fun `should calculateUnrealizedGains with profit scenario`() {
    val currentValue = BigDecimal("8000")
    val totalBuys = BigDecimal("5000")
    val soldCost = BigDecimal("2000")
    val result = InvestmentMath.calculateUnrealizedGains(currentValue, totalBuys, soldCost)
    expect(result).toEqualNumerically(BigDecimal("5000"))
  }

  @Test
  fun `should calculateUnrealizedGains with loss scenario`() {
    val currentValue = BigDecimal("2000")
    val totalBuys = BigDecimal("5000")
    val soldCost = BigDecimal("2000")
    val result = InvestmentMath.calculateUnrealizedGains(currentValue, totalBuys, soldCost)
    expect(result).toEqualNumerically(BigDecimal("-1000"))
  }

  @Test
  fun `should calculateSoldCost calculates correctly`() {
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("100"), BigDecimal("50"), commission = BigDecimal.ZERO),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("40"), BigDecimal("60"), commission = BigDecimal.ZERO),
      )
    val totalBuys = BigDecimal("5000")
    val result = InvestmentMath.calculateSoldCost(transactions, totalBuys)
    expect(result).toEqualNumerically(BigDecimal("2000"))
  }

  @Test
  fun `should calculateSoldCost returns zero when no buy quantity`() {
    val transactions =
      listOf(
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("10"), BigDecimal("100")),
      )
    val result = InvestmentMath.calculateSoldCost(transactions, BigDecimal("1000"))
    expect(result).toEqualNumerically(BigDecimal.ZERO)
  }

  @Test
  fun `should calculateFallbackProfits with mixed transactions`() {
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("100"), BigDecimal("50"), commission = BigDecimal("10")),
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("50"), BigDecimal("60")),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("30"), BigDecimal("80")),
      )
    val currentValue = BigDecimal("9600")
    val (realizedGains, unrealizedGains) = InvestmentMath.calculateFallbackProfits(transactions, currentValue)
    expect(realizedGains.compareTo(BigDecimal.ZERO) > 0).toEqual(true)
    expect(unrealizedGains.compareTo(BigDecimal.ZERO) > 0).toEqual(true)
  }

  @Test
  fun `should calculateFallbackProfits with only buy transactions`() {
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("100"), BigDecimal("50"), commission = BigDecimal("10")),
      )
    val currentValue = BigDecimal("6000")
    val (realizedGains, unrealizedGains) = InvestmentMath.calculateFallbackProfits(transactions, currentValue)
    expect(realizedGains).toEqualNumerically(BigDecimal.ZERO)
    expect(unrealizedGains.compareTo(BigDecimal.ZERO) > 0).toEqual(true)
  }

  @Test
  fun `should count only the money each day added`() {
    val day = TransactionFixtures.DEFAULT_DATE
    val price = BigDecimal("100")
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("10"), price, day, commission = BigDecimal.ZERO),
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("3"), price, day.plusDays(1), commission = BigDecimal.ZERO),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("5"), price, day.plusDays(1), commission = BigDecimal.ZERO),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("1"), price, day.plusDays(2), commission = BigDecimal.ZERO),
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("2"), price, day.plusDays(3), commission = BigDecimal.ZERO),
      )
    expect(InvestmentMath.deployedCapital(transactions)).toEqualNumerically(BigDecimal("1200"))
  }

  @Test
  fun `should take the most money a position held at once`() {
    val day = TransactionFixtures.DEFAULT_DATE
    val price = BigDecimal("100")
    val transactions =
      listOf(
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("12"), price, day.plusDays(2), commission = BigDecimal.ZERO),
        TransactionFixtures.createBuyTransaction(testInstrument, BigDecimal("10"), price, day, commission = BigDecimal.ZERO),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("10"), price, day.plusDays(1), commission = BigDecimal.ZERO),
        TransactionFixtures.createSellTransaction(testInstrument, BigDecimal("2"), price, day.plusDays(3), commission = BigDecimal.ZERO),
      )
    expect(InvestmentMath.peakCapital(transactions)).toEqualNumerically(BigDecimal("1200"))
  }

  @Test
  fun `should compound the annual return into one month of earnings`() {
    expect(InvestmentMath.earnings(BigDecimal("12345.67"), BigDecimal("0.0789"), 12.0)).toEqualNumerically(BigDecimal("78.377320136478"))
  }

  @Test
  fun `should compound the annual return into one day of earnings`() {
    expect(InvestmentMath.earnings(BigDecimal("12345.67"), BigDecimal("0.0789"), 365.25)).toEqualNumerically(BigDecimal("2.567152331953"))
  }

  @Test
  fun `should lose the whole value each period when the annual return is below minus one`() {
    expect(InvestmentMath.earnings(BigDecimal("1000"), BigDecimal("-1.5"), 12.0)).toEqualNumerically(BigDecimal("-1000"))
  }
}
