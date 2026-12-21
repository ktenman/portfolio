package ee.tenman.portfolio.service.calculation

import ee.tenman.portfolio.domain.PortfolioTransaction
import ee.tenman.portfolio.domain.TransactionType
import ee.tenman.portfolio.model.FinancialConstants.CALCULATION_SCALE
import java.math.BigDecimal
import java.math.RoundingMode
import kotlin.math.pow

object InvestmentMath {
  fun remainingCost(
    totalCost: BigDecimal,
    soldQuantity: BigDecimal,
    heldQuantity: BigDecimal,
  ): BigDecimal {
    val soldShare = soldQuantity.divide(heldQuantity, CALCULATION_SCALE, RoundingMode.HALF_UP)
    return totalCost.multiply(BigDecimal.ONE.subtract(soldShare)).setScale(CALCULATION_SCALE, RoundingMode.HALF_UP)
  }

  fun earnings(
    value: BigDecimal,
    annualReturn: BigDecimal,
    periodsPerYear: Double,
  ): BigDecimal {
    val rate = (1 + annualReturn.toDouble()).coerceAtLeast(0.0).pow(1 / periodsPerYear) - 1
    return value.multiply(BigDecimal.valueOf(rate)).setScale(CALCULATION_SCALE, RoundingMode.HALF_UP)
  }

  fun calculateRealizedProfit(transactions: List<PortfolioTransaction>): BigDecimal = transactions.sumOf(::realizedProfit)

  fun realizedProfit(transaction: PortfolioTransaction): BigDecimal =
    transaction.realizedProfit.takeIf { transaction.transactionType == TransactionType.SELL } ?: BigDecimal.ZERO

  fun calculateTotalBuys(transactions: List<PortfolioTransaction>): BigDecimal =
    transactions
      .filter { it.transactionType == TransactionType.BUY }
      .sumOf { it.price.multiply(it.quantity).add(it.commission) }

  fun calculateTotalSells(transactions: List<PortfolioTransaction>): BigDecimal =
    transactions
      .filter { it.transactionType == TransactionType.SELL }
      .sumOf { it.price.multiply(it.quantity).subtract(it.commission) }

  fun deployedCapital(transactions: List<PortfolioTransaction>): BigDecimal =
    transactions
      .groupBy { it.transactionDate }
      .values
      .sumOf { calculateTotalBuys(it).subtract(calculateTotalSells(it)).coerceAtLeast(BigDecimal.ZERO) }

  fun peakCapital(transactions: List<PortfolioTransaction>): BigDecimal =
    transactions
      .groupBy { it.transactionDate }
      .toSortedMap()
      .values
      .runningFold(BigDecimal.ZERO) { net, day -> net.add(calculateTotalBuys(day)).subtract(calculateTotalSells(day)) }
      .max()

  fun calculateBuyQuantity(transactions: List<PortfolioTransaction>): BigDecimal =
    transactions
      .filter { it.transactionType == TransactionType.BUY }
      .sumOf { it.quantity }

  fun calculateSellQuantity(transactions: List<PortfolioTransaction>): BigDecimal =
    transactions
      .filter { it.transactionType == TransactionType.SELL }
      .sumOf { it.quantity }

  fun calculateRealizedGains(
    sellQuantity: BigDecimal,
    buyQuantity: BigDecimal,
    totalBuys: BigDecimal,
    totalSells: BigDecimal,
  ): BigDecimal {
    if (totalSells <= BigDecimal.ZERO || totalBuys <= BigDecimal.ZERO || buyQuantity <= BigDecimal.ZERO) {
      return BigDecimal.ZERO
    }
    val avgBuyPrice = totalBuys.divide(buyQuantity, CALCULATION_SCALE, RoundingMode.HALF_UP)
    return totalSells.subtract(avgBuyPrice.multiply(sellQuantity))
  }

  fun calculateUnrealizedGains(
    currentValue: BigDecimal,
    totalBuys: BigDecimal,
    soldCost: BigDecimal,
  ): BigDecimal = currentValue.subtract(totalBuys.subtract(soldCost))

  fun calculateSoldCost(
    transactions: List<PortfolioTransaction>,
    totalBuys: BigDecimal,
  ): BigDecimal {
    val buyQuantity = calculateBuyQuantity(transactions)
    if (buyQuantity <= BigDecimal.ZERO) return BigDecimal.ZERO
    val avgBuyPrice = totalBuys.divide(buyQuantity, CALCULATION_SCALE, RoundingMode.HALF_UP)
    return transactions
      .filter { it.transactionType == TransactionType.SELL }
      .sumOf { avgBuyPrice.multiply(it.quantity) }
  }

  fun calculateFallbackProfits(
    transactions: List<PortfolioTransaction>,
    currentValue: BigDecimal,
  ): Pair<BigDecimal, BigDecimal> {
    val totalBuys = calculateTotalBuys(transactions)
    val totalSells = calculateTotalSells(transactions)
    val buyQuantity = calculateBuyQuantity(transactions)
    val sellQuantity = calculateSellQuantity(transactions)
    val realizedGains = calculateRealizedGains(sellQuantity, buyQuantity, totalBuys, totalSells)
    val soldCost = calculateSoldCost(transactions, totalBuys)
    val unrealizedGains = calculateUnrealizedGains(currentValue, totalBuys, soldCost)
    return Pair(realizedGains, unrealizedGains)
  }
}
