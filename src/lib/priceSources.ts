/**
 * Prices that come from two independent sources (CoinGecko and DefiLlama), and the rule for trusting them: the market
 * only uses the average when the two agree within 0.5%. No imports, so the browser and the server share it.
 */

export interface SourcePrices {
  coingecko: number | null
  llama: number | null
  /** Unix time each source says its price is from. */
  coingeckoAt: number | null
  llamaAt: number | null
}

/** Two sources that differ by more than this (as a share of their average) are not trusted. */
export const MAX_SOURCE_SPREAD = 0.005

export type PriceCheck =
  | { ok: true; average: number; spread: number }
  | { ok: false; reason: 'missing' | 'spread'; spread: number | null }

/** Difference of two prices as a share of their average. */
export function spreadOf(a: number, b: number): number {
  return Math.abs(a - b) / ((a + b) / 2)
}

export function roundTo(value: number, decimals: number): number {
  const f = 10 ** decimals
  return Math.round(value * f) / f
}

/** Average of the two sources, rounded to the given decimals, or the reason it cannot be used. */
export function checkSources(prices: SourcePrices, decimals: number): PriceCheck {
  if (prices.coingecko === null || prices.llama === null) return { ok: false, reason: 'missing', spread: null }
  const spread = spreadOf(prices.coingecko, prices.llama)
  if (spread > MAX_SOURCE_SPREAD) return { ok: false, reason: 'spread', spread }
  return { ok: true, average: roundTo((prices.coingecko + prices.llama) / 2, decimals), spread }
}

/** An exact US dollar price with cents, for example $50,425.12. */
export function formatUsd2(value: number): string {
  return `$${value.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
}

/** A ratio between two coins with 6 decimals, for example 0.030844 BTC. */
export function formatRatio6(value: number, quote: string): string {
  return `${value.toFixed(6)} ${quote}`
}

/** "11:35" for a unix time, in UTC. */
export function utcClock(unix: number): string {
  return new Date(unix * 1000).toISOString().slice(11, 16)
}

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Dec 10, 2026" for a unix time, in UTC. */
export function utcDateText(unix: number): string {
  const d = new Date(unix * 1000)
  return `${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`
}
