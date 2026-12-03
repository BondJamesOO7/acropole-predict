import { fetchPairPrice, formatUsdPrice } from './marketData'
import type { Category } from './market'

const DAY_SECONDS = 86400

/** Markets that ask "will it close higher than the previous 00:00 UTC price?". */
export const DAILY_ASSETS = [
  { id: 'btc', pair: 'BTC/USD', label: 'BTC', category: 'Crypto' },
  { id: 'eth', pair: 'ETH/USD', label: 'ETH', category: 'Crypto' },
  { id: 'sol', pair: 'SOL/USD', label: 'SOL (Solana)', category: 'Crypto' },
  { id: 'hype', pair: 'HYPE/USD', label: 'HYPE (Hyperliquid)', category: 'Crypto' },
  { id: 'paxg', pair: 'PAXG/USD', label: 'PAXG (Gold)', category: 'RWA' },
  { id: 'ondo', pair: 'ONDO/USD', label: 'ONDO', category: 'RWA' },
  { id: 'ethbtc', pair: 'ETH/BTC', label: 'ETH/BTC', category: 'Crypto' },
] as const

export type DailyAsset = (typeof DAILY_ASSETS)[number]

/** Date text used inside the market, always the same format so the rule can be read back. */
export function utcDayText(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })
}

export function referenceText(value: number, quote: string): string {
  return quote === 'USD' ? formatUsdPrice(value) : `${value.toFixed(6)} ${quote}`
}

/**
 * The window of a "tonight" market: the result is the next 00:00 UTC that still leaves the 2 hour betting
 * cutoff, and the starting price is the 00:00 UTC before it, which is already known.
 */
export function tonightWindow(nowSeconds: number, minLeadSeconds: number, bufferHours: number) {
  const earliest = nowSeconds + minLeadSeconds + bufferHours * 3600 + 300
  const end = Math.ceil(earliest / DAY_SECONDS) * DAY_SECONDS
  return { start: end - DAY_SECONDS, end, closeTime: end - bufferHours * 3600 }
}

export interface ReferenceMarket {
  category: Category
  title: string
  rule: string
  reference: number
}

/**
 * Title and rule of a "higher than the previous close" market, with the previous close written in both, so
 * anybody who bets can see the number to beat. Returns null if the reference price cannot be read yet.
 */
export async function buildReferenceMarket(asset: DailyAsset, start: number, end: number): Promise<ReferenceMarket | null> {
  const [base, quote] = asset.pair.split('/')
  const reference = await fetchPairPrice(base, quote, start)
  if (reference === null) return null
  const ref = referenceText(reference, quote)
  const title = `Will ${asset.label} close higher on ${utcDayText(end)} than its ${utcDayText(start)} close of ${ref}?`
  const rule = `${asset.pair} price on CoinGecko at 00:00 UTC on ${utcDayText(end)} is higher than at 00:00 UTC on ${utcDayText(start)} (reference: ${ref}).`
  return { category: asset.category, title, rule, reference }
}
