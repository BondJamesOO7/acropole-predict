import { fetchPairPrice, fetchStockClose, formatUsdPrice } from './marketData'
import { STOCKS } from './stocks'
import type { Category } from './market'

const DAY_SECONDS = 86400

/** Nasdaq stocks. Their closing prices come from Yahoo Finance, so these markets resolve by themselves. */
const STOCK_ASSETS = STOCKS.map((s) => ({
  id: s.ticker.toLowerCase(),
  pair: `${s.ticker}/USD`,
  label: `${s.ticker} (Nasdaq)`,
  category: 'RWA' as const,
}))

/** Markets that ask "will it close higher than the previous close?". */
export const DAILY_ASSETS: ReadonlyArray<{ id: string; pair: string; label: string; category: Category }> = [
  { id: 'btc', pair: 'BTC/USD', label: 'BTC', category: 'Crypto' },
  { id: 'eth', pair: 'ETH/USD', label: 'ETH', category: 'Crypto' },
  { id: 'sol', pair: 'SOL/USD', label: 'SOL (Solana)', category: 'Crypto' },
  { id: 'hype', pair: 'HYPE/USD', label: 'HYPE (Hyperliquid)', category: 'Crypto' },
  { id: 'paxg', pair: 'PAXG/USD', label: 'PAXG (Gold)', category: 'RWA' },
  { id: 'ondo', pair: 'ONDO/USD', label: 'ONDO', category: 'RWA' },
  { id: 'ethbtc', pair: 'ETH/BTC', label: 'ETH/BTC', category: 'Crypto' },
  ...STOCK_ASSETS,
]

/** Stocks trade only on market days, so they follow their own calendar. */
export const EQUITY_IDS: readonly string[] = STOCK_ASSETS.map((a) => a.id)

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

/* ---------- Stock market calendar (Nasdaq) ---------- */

/** NYSE and Nasdaq closed days. Check the exchange calendar before relying on dates far ahead. */
export const MARKET_HOLIDAYS = new Set([
  '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
])
/** Days the market closes early. Betting would still be open after the price is known, so no stock market is created. */
export const EARLY_CLOSE_DAYS = new Set(['2026-11-27', '2026-12-24', '2027-11-26'])

function dayKey(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toISOString().slice(0, 10)
}

export function isTradingDay(dayStart: number): boolean {
  const weekday = new Date(dayStart * 1000).getUTCDay()
  if (weekday === 0 || weekday === 6) return false
  const key = dayKey(dayStart)
  return !MARKET_HOLIDAYS.has(key) && !EARLY_CLOSE_DAYS.has(key)
}

export interface MarketWindow {
  /** The previous price day (00:00 UTC for crypto, the previous trading day for stocks). */
  start: number
  /** Result time. */
  end: number
  /** Betting deadline. */
  closeTime: number
}

/**
 * Stocks: betting closes at 19:00 UTC (16:00 in Brazil) and the result is set at 21:00 UTC (18:00 in Brazil) on
 * the same trading day. Weekends and holidays are skipped.
 */
export function equityWindow(nowSeconds: number, minLeadSeconds: number): MarketWindow {
  let day = Math.floor(nowSeconds / DAY_SECONDS) * DAY_SECONDS
  for (let i = 0; i < 14; i++, day += DAY_SECONDS) {
    if (!isTradingDay(day) || day + 19 * 3600 < nowSeconds + minLeadSeconds) continue
    let previous = day - DAY_SECONDS
    while (!isTradingDay(previous)) previous -= DAY_SECONDS
    return { start: previous + 21 * 3600, end: day + 21 * 3600, closeTime: day + 19 * 3600 }
  }
  throw new Error('No trading day found')
}

/** Crypto and tokenized assets trade 24/7: betting closes at 22:00 UTC (19:00 in Brazil), the result is at 00:00 UTC. */
export function windowFor(assetId: string, nowSeconds: number, minLeadSeconds: number, bufferHours: number): MarketWindow {
  if (EQUITY_IDS.includes(assetId)) return equityWindow(nowSeconds, minLeadSeconds)
  return tonightWindow(nowSeconds, minLeadSeconds, bufferHours)
}

/**
 * A stock market built from the previous close, which is read from Yahoo Finance. Returns null if the close cannot
 * be read yet.
 */
export async function buildStockReference(asset: DailyAsset, window: MarketWindow): Promise<ReferenceMarket | null> {
  const [ticker] = asset.pair.split('/')
  const previousClose = await fetchStockClose(ticker, Math.floor(window.start / DAY_SECONDS) * DAY_SECONDS)
  return previousClose === null ? null : buildStockMarket(asset, window, previousClose)
}

/** A stock market with a given previous close. */
export function buildStockMarket(asset: DailyAsset, window: MarketWindow, referencePrice: number): ReferenceMarket {
  const [ticker] = asset.pair.split('/')
  const ref = referenceText(referencePrice, 'USD')
  const title = `Will ${ticker} close higher on ${utcDayText(window.end)} than its ${utcDayText(window.start)} close of ${ref}?`
  const rule = `${ticker} official Nasdaq closing price on ${utcDayText(window.end)} is higher than on ${utcDayText(window.start)} (reference: ${ref}).`
  return { category: asset.category, title, rule, reference: referencePrice }
}
