import type { PortfolioSummaryDto } from '../models/generated/domain-models'

export function mergeHistoricalWithCurrent(
  historicalSummaries: PortfolioSummaryDto[],
  currentSummary: PortfolioSummaryDto | null | undefined
): PortfolioSummaryDto[] {
  if (!currentSummary) {
    return historicalSummaries
  }

  const result = [...historicalSummaries]
  const existingIndex = result.findIndex(item => item.date === currentSummary.date)

  if (existingIndex >= 0) {
    result[existingIndex] = currentSummary
  } else {
    result.push(currentSummary)
  }

  return result
}

export function mergeSummariesByDate(...layers: PortfolioSummaryDto[][]): PortfolioSummaryDto[] {
  const byDate = new Map(layers.flat().map(summary => [summary.date, summary]))
  return sortSummariesByDateAsc([...byDate.values()])
}

export function sortSummariesByDateAsc<T extends { date: string }>(summaries: T[]): T[] {
  return [...summaries].sort((a, b) => a.date.localeCompare(b.date))
}

export function sortSummariesByDateDesc(summaries: PortfolioSummaryDto[]): PortfolioSummaryDto[] {
  return sortSummariesByDateAsc(summaries).reverse()
}

export function findSummaryByDate(
  summaries: PortfolioSummaryDto[],
  date: string
): PortfolioSummaryDto | undefined {
  return summaries.find(summary => summary.date === date)
}

export function dayReturn(
  previous: PortfolioSummaryDto,
  row: PortfolioSummaryDto,
  change: number
): number | null {
  const base = Math.max(previous.totalValue, row.totalValue - change)
  return Number.isFinite(base) && base > 0 ? change / base : null
}

export function flattenPages<T extends { content: PortfolioSummaryDto[] }>(
  pages: T[] | undefined
): PortfolioSummaryDto[] {
  return pages?.flatMap(page => page.content) ?? []
}
