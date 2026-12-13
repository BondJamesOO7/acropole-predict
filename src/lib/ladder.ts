/**
 * The daily batch: a "ladder" of crypto markets (4h, 8h, 12h and 24h of each coin, all sharing one reference price)
 * and the Nasdaq "close higher than the open" markets. Every timestamp comes from one start time, fixed once when the
 * creator starts the batch, so the titles, the rules and the contract times always agree.
 */
import { LADDER_SOURCE_POLICY, STOCK_OPEN_SOURCE_POLICY, type Category } from './market'
import { EARLY_CLOSE_DAYS, MARKET_HOLIDAYS } from './templates'
import { nyParts, nyToUnix } from './nyTime'
import { formatRatio6, formatUsd2, utcClock, utcDateText } from './priceSources'

export const LADDER_COINS = [
  { symbol: 'BTC', id: 'bitcoin' },
  { symbol: 'ETH', id: 'ethereum' },
  { symbol: 'SOL', id: 'solana' },
  { symbol: 'HYPE', id: 'hyperliquid' },
] as const

export const LADDER_HOURS = [4, 8, 12, 24] as const
export type LadderHours = (typeof LADDER_HOURS)[number]

/** The contract needs the result at least this long after betting closes. It is not changed here. */
export const MIN_RESULT_GAP_SECONDS = 2 * 3600

/** More than this after the batch start, the creator is warned that the times are getting stale. */
export const BATCH_WARNING_SECONDS = 10 * 60

/** The result comes at start + duration, and betting stays open until 2 hours before it (the contract's minimum gap). */
export function ladderTimes(start: number, hours: number): { closeTime: number; resultTime: number } {
  const resultTime = start + hours * 3600
  return { closeTime: resultTime - MIN_RESULT_GAP_SECONDS, resultTime }
}

export interface PlannedMarket {
  key: string
  kind: 'ladder' | 'stock'
  /** BTC, ETH/BTC or a ticker. */
  symbol: string
  /** Duration of a ladder market, null for a stock. */
  hours: number | null
  category: Category
  title: string
  rule: string
  policy: string
  closeTime: number
  resultTime: number
}

/** The reference price of a ladder market: the average and the price each source gave. */
export interface LadderReference {
  average: number
  coingecko: number
  llama: number
}

export const LADDER_PAIRS = [
  ...LADDER_COINS.map((c) => ({ symbol: c.symbol as string, base: c.id as string, quote: null as string | null, quoteSymbol: 'USD' })),
  { symbol: 'ETH/BTC', base: 'ethereum', quote: 'bitcoin', quoteSymbol: 'BTC' },
]

/** Hours offered for each pair: the four horizons for a coin, only 24 hours for ETH/BTC. */
export function hoursFor(symbol: string): readonly number[] {
  return symbol === 'ETH/BTC' ? [24] : LADDER_HOURS
}

function priceText(value: number, quoteSymbol: string): string {
  return quoteSymbol === 'USD' ? formatUsd2(value) : formatRatio6(value, quoteSymbol)
}

export function ladderMarket(symbol: string, hours: number, start: number, ref: LadderReference): PlannedMarket {
  const pair = LADDER_PAIRS.find((p) => p.symbol === symbol)
  if (!pair) throw new Error(`Unknown pair ${symbol}`)
  const { closeTime, resultTime } = ladderTimes(start, hours)
  const refText = priceText(ref.average, pair.quoteSymbol)
  const label = symbol === 'ETH/BTC' ? 'ETH/BTC' : symbol
  const title = `Will ${label} be higher at ${utcClock(resultTime)} UTC than its price of ${refText} at ${utcClock(start)} UTC?`
  const rule =
    `${symbol.includes('/') ? symbol : `${symbol}/USD`} price at ${utcClock(resultTime)} UTC on ${utcDateText(resultTime)} [t=${resultTime}] ` +
    `is higher than ${refText} (reference at ${utcClock(start)} UTC on ${utcDateText(start)} [t=${start}]: ` +
    `CoinGecko ${priceText(ref.coingecko, pair.quoteSymbol)}, DefiLlama ${priceText(ref.llama, pair.quoteSymbol)}).`
  return { key: `${symbol}-${hours}`, kind: 'ladder', symbol, hours, category: 'Crypto', title, rule, policy: LADDER_SOURCE_POLICY, closeTime, resultTime }
}

/* ---------- Nasdaq session ---------- */

export type StockBlock = 'weekend' | 'holiday' | 'early-close' | 'before-open' | 'too-late'

export interface StockSession {
  /** YYYY-MM-DD in New York. */
  dateKey: string
  /** 00:00 UTC of that date, the day key the price sources use. */
  dayStart: number
  open: number
  close: number
  /** Why no stock market can be created now, or null when it can. */
  block: StockBlock | null
}

/** The Nasdaq session of the New York date that contains `start`, with the reason it is closed to new markets, if any. */
export function stockSession(start: number): StockSession {
  const p = nyParts(start)
  const open = nyToUnix(p.year, p.month, p.day, 9, 30)
  const close = nyToUnix(p.year, p.month, p.day, 16, 0)
  let block: StockBlock | null = null
  if (p.weekday === 0 || p.weekday === 6) block = 'weekend'
  else if (MARKET_HOLIDAYS.has(p.dateKey)) block = 'holiday'
  // Early close days (13:00 New York) are skipped: the 2 hour rule would leave almost no time to bet.
  else if (EARLY_CLOSE_DAYS.has(p.dateKey)) block = 'early-close'
  else if (start < open) block = 'before-open'
  // Betting stays open until 2 hours before the close (14:00 New York), and stays open for at least 30 minutes.
  else if (close - MIN_RESULT_GAP_SECONDS - start < 30 * 60) block = 'too-late'
  return { dateKey: p.dateKey, dayStart: Date.UTC(p.year, p.month - 1, p.day) / 1000, open, close, block }
}

export function stockOpenMarket(ticker: string, start: number, session: StockSession, open: number): PlannedMarket {
  const closeTime = session.close - MIN_RESULT_GAP_SECONDS
  const day = utcDateText(session.open)
  const openText = formatUsd2(open)
  return {
    key: `stock-${ticker}`,
    kind: 'stock',
    symbol: ticker,
    hours: null,
    category: 'RWA',
    title: `Will ${ticker} close higher today than its open of ${openText}?`,
    rule: `${ticker} official Nasdaq closing price on ${day} is higher than its opening price of ${openText} on ${day} (Yahoo Finance, read when the market was created).`,
    policy: STOCK_OPEN_SOURCE_POLICY,
    closeTime,
    resultTime: session.close,
  }
}
