import { assetOf } from './assets'
import { parseRule } from './marketData'
import { parseQuestion, type MarketView } from './market'

const DAY_SECONDS = 86400
/** Two target prices this close (as a share of the price) count as the same question. */
const PRICE_TOLERANCE = 0.005

/** What a market is about, ignoring how it is worded: the asset, the target price and the UTC day it ends. */
export interface Fingerprint {
  asset: string
  /** Target price. Null for "higher than the previous close" questions. */
  level: number | null
  /** UTC day (00:00) of the result time. */
  day: number
}

function levelFromTitle(title: string): number | null {
  const match = /(?:above|below|over|under)\s+\$?([\d,]+(?:\.\d+)?)\s*([kKmM])?/i.exec(title)
  if (!match) return null
  const base = Number(match[1].replace(/,/g, ''))
  if (!Number.isFinite(base)) return null
  const unit = match[2]?.toLowerCase()
  return unit === 'k' ? base * 1_000 : unit === 'm' ? base * 1_000_000 : base
}

/** Null when the text is not about a price of a known asset, so nothing can be compared. */
export function fingerprintOf(title: string, description: string, resultTime: number | null): Fingerprint | null {
  if (resultTime === null) return null
  const rule = parseRule(description)
  const day = Math.floor(resultTime / DAY_SECONDS) * DAY_SECONDS
  // A ladder market is told apart by its exact result time and its pair (underscores keep the asset lookup from merging ETH/BTC with ETH).
  if (rule?.kind === 'price-window') return { asset: `w_${rule.base}_${rule.quote}`, level: null, day: rule.resultTime }
  if (rule?.kind === 'stock-open') return { asset: `s_${rule.ticker}`, level: null, day: Math.floor(rule.day / DAY_SECONDS) * DAY_SECONDS }
  if (rule?.kind === 'price-level') return { asset: rule.base, level: rule.level, day }
  // A title with a price in it ("close above $60,500") is what bettors read, so it wins over a comparison rule.
  if (rule?.kind === 'price') return { asset: rule.base, level: levelFromTitle(title), day }
  const asset = assetOf(title, description)
  if (!asset) return null
  return { asset, level: levelFromTitle(title), day }
}

function sameQuestion(a: Fingerprint, b: Fingerprint): boolean {
  if (a.day !== b.day) return false
  // "bitcoin" from the title and "BTC" from the rule are the same asset.
  const norm = (x: string) => (assetOf(x, '') ?? x).toString()
  if (norm(a.asset) !== norm(b.asset)) return false
  if (a.level === null || b.level === null) return a.level === b.level
  return Math.abs(a.level - b.level) / b.level <= PRICE_TOLERANCE
}

/** The first market that asks the same question. Above and below count as the same, and so does a price within 0.5%. */
export function findDuplicate(markets: MarketView[], draft: Fingerprint | null): MarketView | null {
  if (!draft) return null
  for (const m of markets) {
    const parsed = parseQuestion(m.question)
    const other = fingerprintOf(parsed.title, parsed.description, m.resultTime ?? parsed.resultTime)
    if (other && sameQuestion(draft, other)) return m
  }
  return null
}
