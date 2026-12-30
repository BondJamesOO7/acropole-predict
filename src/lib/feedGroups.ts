import { evidenceText, parseRule } from './marketData'
import { parseQuestion, resultTimeOf, type MarketView } from './market'

/** Feed filter for the daily batch: one of the four ladder horizons, or the Nasdaq stocks. */
export type Horizon = 'all' | '4' | '8' | '12' | '24' | 'stocks'

export const HORIZONS: Horizon[] = ['all', '4', '8', '12', '24', 'stocks']

export interface BatchInfo {
  kind: 'ladder' | 'stock'
  /** BTC or ETH/BTC. Tickers for stocks. */
  pair: string
  hours: number | null
  refTime: number | null
  reference: number
  quote: string
}

/** What daily-batch market this is, or null for any other market. */
export function batchInfo(m: MarketView): BatchInfo | null {
  const meta = parseQuestion(m.question)
  const rule = parseRule(evidenceText(meta.title, meta.description, m.resultTime ?? meta.resultTime ?? resultTimeOf(m), m.closeTime))
  if (rule?.kind === 'price-window') {
    return { kind: 'ladder', pair: rule.quote === 'USD' ? rule.base : `${rule.base}/${rule.quote}`, hours: rule.hours, refTime: rule.refTime, reference: rule.reference, quote: rule.quote }
  }
  if (rule?.kind === 'stock-open') return { kind: 'stock', pair: rule.ticker, hours: null, refTime: null, reference: rule.reference, quote: 'USD' }
  return null
}

export interface FeedBlock {
  key: string
  items: MarketView[]
  /** Set when the block is the set of horizons of one coin from one batch. */
  ladder: { pair: string; refTime: number; reference: number; quote: string } | null
}

/**
 * Puts the horizons of each coin from the same batch together (shortest first), at the place of its first market, while
 * they are still being bet on or waiting for a result. A horizon that has its final result (or a refund) leaves the group
 * and becomes a tile of its own, the same size as every other market. Every other market stays on its own.
 */
export function groupForFeed(markets: MarketView[], info: ReadonlyMap<string, BatchInfo | null>): FeedBlock[] {
  const blocks: FeedBlock[] = []
  const groups = new Map<string, FeedBlock>()
  for (const m of markets) {
    const b = info.get(m.uid) ?? null
    const finished = m.resolved || m.refundable
    if (b?.kind === 'ladder' && b.refTime !== null && !finished) {
      const key = `${b.pair}|${b.refTime}`
      const existing = groups.get(key)
      if (existing) {
        existing.items.push(m)
        continue
      }
      const block: FeedBlock = { key, items: [m], ladder: { pair: b.pair, refTime: b.refTime, reference: b.reference, quote: b.quote } }
      groups.set(key, block)
      blocks.push(block)
    } else {
      blocks.push({ key: m.uid, items: [m], ladder: null })
    }
  }
  for (const block of blocks) {
    if (block.ladder) block.items.sort((a, c) => (info.get(a.uid)?.hours ?? 0) - (info.get(c.uid)?.hours ?? 0))
  }
  return blocks
}
