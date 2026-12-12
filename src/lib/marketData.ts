/**
 * Public market data: CoinGecko (crypto prices), DefiLlama (Arc chain TVL and stablecoins), Yahoo Finance (Nasdaq
 * closing prices) and FRED (US CPI and the Fed funds target). Nasdaq and FRED are read through the site's own route,
 * because those sources do not allow browser calls. No keys needed.
 */
import { FRED_CPI_SERIES, FRED_FED_SERIES, isStockTicker } from './stocks.js'
import type { SourcePrices } from './priceSources.js'

export const COINS = [
  { symbol: 'BTC', id: 'bitcoin' },
  { symbol: 'ETH', id: 'ethereum' },
  { symbol: 'SOL', id: 'solana' },
  { symbol: 'HYPE', id: 'hyperliquid' },
  { symbol: 'PAXG', id: 'pax-gold' },
  { symbol: 'ONDO', id: 'ondo-finance' },
] as const

const COINGECKO = 'https://api.coingecko.com/api/v3'
const LLAMA = 'https://api.llama.fi'
const LLAMA_STABLES = 'https://stablecoins.llama.fi'

export const COINGECKO_URL = 'https://www.coingecko.com'
export const DEFILLAMA_ARC_URL = 'https://defillama.com/chain/Arc'

async function getJson(url: string): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 10000)
  try {
    const res = await fetch(url, { signal: controller.signal })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

function obj(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null
}

export interface PriceRow {
  symbol: string
  usd: number
  change24h: number | null
}

export async function fetchPrices(): Promise<PriceRow[]> {
  const ids = COINS.map((c) => c.id).join(',')
  const data = obj(await getJson(`${COINGECKO}/simple/price?ids=${ids}&vs_currencies=usd&include_24hr_change=true`))
  if (!data) throw new Error('Bad price response')
  const rows: PriceRow[] = []
  for (const coin of COINS) {
    const entry = obj(data[coin.id])
    const usd = entry ? num(entry.usd) : null
    if (usd !== null) rows.push({ symbol: coin.symbol, usd, change24h: entry ? num(entry.usd_24h_change) : null })
  }
  return rows
}

/** CoinGecko id of a ticker such as BTC, or null when it is not one of the coins of this app. */
export function coinIdOf(symbol: string): string | null {
  return coinId(symbol)
}

function coinId(symbol: string): string | null {
  return COINS.find((c) => c.symbol === symbol.toUpperCase())?.id ?? null
}

const priceMemory = new Map<string, Promise<number | null>>()
// CoinGecko limits free calls and a refused call has no CORS header, so direct calls go one at a time.
let directQueue: Promise<unknown> = Promise.resolve()

function readStored(key: string): number | null {
  try {
    const raw = localStorage.getItem(key)
    const value = raw === null ? NaN : Number(raw)
    return Number.isFinite(value) ? value : null
  } catch {
    return null
  }
}

function writeStored(key: string, value: number) {
  try {
    localStorage.setItem(key, String(value))
  } catch {
    // Storage can be full or blocked. The price is simply fetched again next time.
  }
}

async function direct(id: string, date: string): Promise<number | null> {
  const run = async (): Promise<number | null> => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const data = obj(await getJson(`${COINGECKO}/coins/${id}/history?date=${date}&localization=false`))
        const market = data ? obj(data.market_data) : null
        const price = market ? obj(market.current_price) : null
        return price ? num(price.usd) : null
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 1500 * (attempt + 1)))
      }
    }
    return null
  }
  const next = directQueue.then(run, run)
  directQueue = next.then(() => new Promise((resolve) => setTimeout(resolve, 1200)))
  return next
}

/**
 * CoinGecko price (USD) at 00:00 UTC of the given day. Past prices never change, so they are kept in this browser,
 * shared between markets, and read through the site's own cached route when it exists.
 */
function historicalUsd(id: string, dayStartUnix: number): Promise<number | null> {
  const d = new Date(dayStartUnix * 1000)
  const date = `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`
  const key = `acropole-px:${id}:${date}`
  const stored = readStored(key)
  if (stored !== null) return Promise.resolve(stored)
  const pending = priceMemory.get(key)
  if (pending) return pending

  const job = (async () => {
    let value: number | null = null
    try {
      const res = await fetch(`/api/price-history?id=${id}&date=${date}`)
      if ((res.headers.get('content-type') ?? '').includes('application/json')) {
        const body = obj(await res.json())
        value = body ? num(body.usd) : null
      } else {
        value = await direct(id, date)
      }
    } catch {
      value = await direct(id, date)
    }
    if (value !== null && dayStartUnix * 1000 < Date.now() - 60 * 60 * 1000) writeStored(key, value)
    return value
  })()
  priceMemory.set(key, job)
  void job.then((value) => {
    if (value === null) priceMemory.delete(key)
  })
  return job
}

/** Price of base/quote (quote is USD or BTC) at 00:00 UTC of the day. */
export async function fetchPairPrice(base: string, quote: string, dayStartUnix: number): Promise<number | null> {
  const baseId = coinId(base)
  if (!baseId) return null
  const baseUsd = await historicalUsd(baseId, dayStartUnix)
  if (baseUsd === null) return null
  if (quote.toUpperCase() === 'USD') return baseUsd
  const quoteId = coinId(quote)
  if (!quoteId) return null
  const quoteUsd = await historicalUsd(quoteId, dayStartUnix)
  return quoteUsd === null || quoteUsd === 0 ? null : baseUsd / quoteUsd
}

export interface ArcStats {
  tvl: number
  stablecoins: number
}

export async function fetchArcStats(): Promise<ArcStats> {
  const [chains, stables] = await Promise.all([getJson(`${LLAMA}/v2/chains`), getJson(`${LLAMA_STABLES}/stablecoinchains`)])
  const chain = Array.isArray(chains) ? chains.map(obj).find((c) => c?.name === 'Arc') : null
  const stable = Array.isArray(stables) ? stables.map(obj).find((c) => c?.name === 'Arc') : null
  const tvl = chain ? num(chain.tvl) : null
  const circulating = stable ? obj(stable.totalCirculatingUSD) : null
  const stablecoins = circulating ? num(circulating.peggedUSD) : null
  if (tvl === null || stablecoins === null) throw new Error('Arc data not found')
  return { tvl, stablecoins }
}

/** DefiLlama Arc TVL at 00:00 UTC of the given day. */
export async function fetchArcTvlOn(dayStartUnix: number): Promise<number | null> {
  const rows = await getJson(`${LLAMA}/v2/historicalChainTvl/Arc`)
  if (!Array.isArray(rows)) return null
  const hit = rows.map(obj).find((r) => r && num(r.date) === dayStartUnix)
  return hit ? num(hit.tvl) : null
}

/** DefiLlama stablecoins circulating on Arc (USD) at 00:00 UTC of the given day. */
export async function fetchArcStablecoinsOn(dayStartUnix: number): Promise<number | null> {
  const rows = await getJson(`${LLAMA_STABLES}/stablecoincharts/Arc`)
  if (!Array.isArray(rows)) return null
  const hit = rows.map(obj).find((r) => r && Number(r.date) === dayStartUnix)
  const circulating = hit ? obj(hit.totalCirculatingUSD) : null
  return circulating ? num(circulating.peggedUSD) : null
}

export function formatCompactUsd(value: number): string {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', notation: 'compact', maximumFractionDigits: 2 }).format(value)
}

export function formatUsdPrice(value: number): string {
  const digits = value >= 100 ? 0 : value >= 1 ? 2 : 4
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: digits }).format(value)
}

/* ---------- Reading resolution rules written by the app templates ---------- */

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Nov 28, 2026" to the unix time of that day at 00:00 UTC. */
export function parseRuleDay(text: string): number | null {
  const m = /^([A-Z][a-z]{2}) (\d{1,2}), (\d{4})$/.exec(text.trim())
  if (!m) return null
  const month = MONTHS.indexOf(m[1])
  if (month < 0) return null
  return Math.floor(Date.UTC(Number(m[3]), month, Number(m[2])) / 1000)
}

export type LevelCompare = 'above' | 'below' | 'at'

export type ParsedRule =
  | { kind: 'price'; base: string; quote: string; endDay: number; startDay: number; reference: number | null }
  | { kind: 'price-level'; base: string; day: number; level: number; below: boolean }
  | { kind: 'arc-tvl'; day: number; threshold: number }
  | { kind: 'arc-stable'; day: number; threshold: number }
  | { kind: 'stock'; ticker: string; endDay: number; startDay: number; reference: number | null }
  | { kind: 'stock-level'; ticker: string; day: number; level: number; below: boolean }
  | { kind: 'cpi'; month: number; threshold: number; below: boolean }
  | { kind: 'fomc'; day: number; level: number; compare: LevelCompare }
  /** A ladder market: the price at the result time (average of two sources) against a reference taken at the batch start. */
  | { kind: 'price-window'; base: string; quote: string; resultTime: number; refTime: number; reference: number; refCoingecko: number | null; refLlama: number | null; hours: number }
  /** "Will it close higher today than its open?": the official close against the official opening price of the same day. */
  | { kind: 'stock-open'; ticker: string; day: number; reference: number }

/** Year over year inflation in percent with one decimal, the way the BLS headline number is written. */
export function cpiYoyFrom(index: number, indexYearAgo: number): number {
  return Math.round(((index / indexYearAgo - 1) * 100) * 10) / 10
}

/** Whether a value is above, below or (within rounding) equal to a level. */
export function compareLevel(value: number, level: number, compare: LevelCompare): boolean {
  if (compare === 'above') return value > level
  if (compare === 'below') return value < level
  return Math.abs(value - level) < 0.0005
}

export function parseRule(description: string): ParsedRule | null {
  const WIN_DATE = '[A-Z][a-z]{2} \\d{1,2}, \\d{4}'
  const windowRule = new RegExp(
    `([A-Z]{2,6})/([A-Z]{2,6}) price at \\d{2}:\\d{2} UTC on ${WIN_DATE} \\[t=(\\d+)\\] is higher than \\$?([\\d,]+(?:\\.\\d+)?)(?: [A-Z]{2,6})? ` +
      `\\(reference at \\d{2}:\\d{2} UTC on ${WIN_DATE} \\[t=(\\d+)\\]: CoinGecko \\$?([\\d,]+(?:\\.\\d+)?)(?: [A-Z]{2,6})?, DefiLlama \\$?([\\d,]+(?:\\.\\d+)?)`,
  ).exec(description)
  if (windowRule) {
    const num = (v: string) => Number(v.replace(/,/g, ''))
    const resultTime = Number(windowRule[3])
    const refTime = Number(windowRule[5])
    return {
      kind: 'price-window',
      base: windowRule[1],
      quote: windowRule[2],
      resultTime,
      refTime,
      reference: num(windowRule[4]),
      refCoingecko: num(windowRule[6]),
      refLlama: num(windowRule[7]),
      hours: Math.round((resultTime - refTime) / 3600),
    }
  }
  const stockOpenRule = new RegExp(
    `([A-Z]{2,6}) official Nasdaq closing price on (${WIN_DATE}) is higher than its (?:official )?opening price of \\$([\\d,]+(?:\\.\\d+)?) on ${WIN_DATE}`,
  ).exec(description)
  if (stockOpenRule && isStockTicker(stockOpenRule[1])) {
    const day = parseRuleDay(stockOpenRule[2])
    if (day !== null) return { kind: 'stock-open', ticker: stockOpenRule[1], day, reference: Number(stockOpenRule[3].replace(/,/g, '')) }
  }
  const price =
    /([A-Z]{2,6})\/([A-Z]{2,6}) price on CoinGecko at 00:00 UTC on ([A-Z][a-z]{2} \d{1,2}, \d{4}) is higher than at 00:00 UTC on ([A-Z][a-z]{2} \d{1,2}, \d{4})/.exec(
      description,
    )
  if (price) {
    const endDay = parseRuleDay(price[3])
    const startDay = parseRuleDay(price[4])
    if (endDay !== null && startDay !== null) {
      const ref = /\(reference: ([^)]+)\)/.exec(description)
      const reference = ref ? Number(ref[1].replace(/[$,\sA-Z]/g, '')) : NaN
      return { kind: 'price', base: price[1], quote: price[2], endDay, startDay, reference: Number.isFinite(reference) && reference > 0 ? reference : null }
    }
  }
  const level = /([A-Z]{2,6})\/USD price on CoinGecko at 00:00 UTC on ([A-Z][a-z]{2} \d{1,2}, \d{4}) is (above|below) \$([\d,]+(?:\.\d+)?)/.exec(description)
  if (level) {
    const day = parseRuleDay(level[2])
    const value = Number(level[4].replace(/,/g, ''))
    if (day !== null && Number.isFinite(value)) return { kind: 'price-level', base: level[1], day, level: value, below: level[3] === 'below' }
  }
  const tvl = /Arc chain TVL on DefiLlama at 00:00 UTC on ([A-Z][a-z]{2} \d{1,2}, \d{4}) is above \$([\d,]+)/.exec(description)
  if (tvl) {
    const day = parseRuleDay(tvl[1])
    if (day !== null) return { kind: 'arc-tvl', day, threshold: Number(tvl[2].replace(/,/g, '')) }
  }
  const stable = /Stablecoins on Arc on DefiLlama at 00:00 UTC on ([A-Z][a-z]{2} \d{1,2}, \d{4}) are above \$([\d,]+)/.exec(description)
  if (stable) {
    const day = parseRuleDay(stable[1])
    if (day !== null) return { kind: 'arc-stable', day, threshold: Number(stable[2].replace(/,/g, '')) }
  }
  const DATE = '([A-Z][a-z]{2} \\d{1,2}, \\d{4})'
  const stock = new RegExp(`([A-Z]{2,6}) official Nasdaq closing price on ${DATE} is higher than on ${DATE}(?: \\(reference: ([^)]+)\\))?`).exec(description)
  if (stock && isStockTicker(stock[1])) {
    const endDay = parseRuleDay(stock[2])
    const startDay = parseRuleDay(stock[3])
    if (endDay !== null && startDay !== null) {
      const reference = stock[4] ? Number(stock[4].replace(/[$,\s]/g, '')) : NaN
      return { kind: 'stock', ticker: stock[1], endDay, startDay, reference: Number.isFinite(reference) && reference > 0 ? reference : null }
    }
  }
  const stockLevel = new RegExp(`([A-Z]{2,6}) official Nasdaq closing price on ${DATE} is (above|below) \\$([\\d,]+(?:\\.\\d+)?)`).exec(description)
  if (stockLevel && isStockTicker(stockLevel[1])) {
    const day = parseRuleDay(stockLevel[2])
    const level = Number(stockLevel[4].replace(/,/g, ''))
    if (day !== null && Number.isFinite(level)) return { kind: 'stock-level', ticker: stockLevel[1], day, level, below: stockLevel[3] === 'below' }
  }
  const cpi = new RegExp(`US CPI inflation \\(year over year, FRED ${FRED_CPI_SERIES}\\) for ([A-Z][a-z]{2}) (\\d{4}) is (above|below) (-?\\d+(?:\\.\\d+)?)%`).exec(description)
  if (cpi) {
    const month = MONTHS.indexOf(cpi[1])
    const threshold = Number(cpi[4])
    if (month >= 0 && Number.isFinite(threshold)) return { kind: 'cpi', month: Math.floor(Date.UTC(Number(cpi[2]), month, 1) / 1000), threshold, below: cpi[3] === 'below' }
  }
  const fomc = new RegExp(`Fed funds target rate upper limit \\(FRED ${FRED_FED_SERIES}\\) on ${DATE} is (above|below|at) (\\d+(?:\\.\\d+)?)%`).exec(description)
  if (fomc) {
    const day = parseRuleDay(fomc[1])
    const level = Number(fomc[3])
    if (day !== null && Number.isFinite(level)) return { kind: 'fomc', day, level, compare: fomc[2] as LevelCompare }
  }
  return null
}

/* ---------- Nasdaq and FRED values, read through the site's own route ---------- */

const sourceMemory = new Map<string, Promise<number | null>>()

async function fromSourceRoute(query: string): Promise<number | null> {
  const known = sourceMemory.get(query)
  if (known) return known
  const job = (async () => {
    try {
      const res = await fetch(`/api/source?${query}`)
      if (!(res.headers.get('content-type') ?? '').includes('application/json')) return null
      const body = obj(await res.json())
      return body ? num(body.value) : null
    } catch {
      return null
    }
  })()
  sourceMemory.set(query, job)
  void job.then((value) => {
    if (value === null) sourceMemory.delete(query)
  })
  return job
}

/** Current price of each coin (by CoinGecko id) from both sources. */
export async function fetchSpot(ids: string[]): Promise<Record<string, SourcePrices> | null> {
  try {
    const res = await fetch(`/api/source?type=spot&ids=${ids.join(',')}`)
    if (!(res.headers.get('content-type') ?? '').includes('application/json')) return null
    const body = obj(await res.json())
    const prices = body ? obj(body.prices) : null
    return prices ? (prices as unknown as Record<string, SourcePrices>) : null
  } catch {
    return null
  }
}

/** Price at one moment from both sources (quote is a coin id for a ratio such as ETH/BTC, or null for USD). */
export async function fetchWindowPrices(base: string, quote: string | null, t: number): Promise<SourcePrices | null> {
  try {
    const res = await fetch(`/api/source?type=window&base=${base}${quote ? `&quote=${quote}` : ''}&t=${t}`)
    if (!(res.headers.get('content-type') ?? '').includes('application/json')) return null
    return (await res.json()) as SourcePrices
  } catch {
    return null
  }
}

/** Official Nasdaq opening price of a ticker on one trading day, or null while it is not available yet. */
export function fetchStockOpen(ticker: string, dayStartUnix: number): Promise<number | null> {
  return fromSourceRoute(`type=stock-open&ticker=${encodeURIComponent(ticker)}&day=${dayStartUnix}`)
}

/** Official Nasdaq closing price (Yahoo Finance) of a ticker on one trading day (00:00 UTC of that day). */
export function fetchStockClose(ticker: string, dayStartUnix: number): Promise<number | null> {
  return fromSourceRoute(`type=stock&ticker=${encodeURIComponent(ticker)}&day=${dayStartUnix}`)
}

/** US CPI inflation (year over year, percent) for the month that starts at the given time (FRED). */
export function fetchCpiYoy(monthStartUnix: number): Promise<number | null> {
  return fromSourceRoute(`type=cpi&month=${monthStartUnix}`)
}

/** Upper limit of the Fed funds target range (percent) on one day (FRED). */
export function fetchFedUpper(dayStartUnix: number): Promise<number | null> {
  return fromSourceRoute(`type=fed&day=${dayStartUnix}`)
}

/* ---------- Links people can open to check the numbers themselves ---------- */

export function coingeckoCoinUrl(symbol: string): string | null {
  const id = coinId(symbol)
  return id ? `${COINGECKO_URL}/en/coins/${id}/historical_data` : null
}

/** The exact CoinGecko API call used to read a price (it returns plain JSON anyone can open). */
export function coingeckoHistoryApiUrl(symbol: string, dayStartUnix: number): string | null {
  const id = coinId(symbol)
  if (!id) return null
  const d = new Date(dayStartUnix * 1000)
  const date = `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`
  return `${COINGECKO}/coins/${id}/history?date=${date}&localization=false`
}

export const yahooHistoryUrl = (ticker: string) => `https://finance.yahoo.com/quote/${ticker}/history`
export const nasdaqHistoryUrl = (ticker: string) => `https://www.nasdaq.com/market-activity/stocks/${ticker.toLowerCase()}/historical`
export const fredSeriesUrl = (series: string) => `https://fred.stlouisfed.org/series/${series}`

export const DEFILLAMA_TVL_API_URL = `${LLAMA}/v2/historicalChainTvl/Arc`
export const DEFILLAMA_STABLES_API_URL = `${LLAMA_STABLES}/stablecoincharts/Arc`

const TITLE_LEVEL =
  /Will ([A-Z]{2,6})(?: \([A-Za-z ]+\))? (?:close |be |finish )?(above|below) \$?([\d,]+(?:\.\d+)?)(k)?\s+(?:on |at 00:00 UTC on )([A-Z][a-z]{2}) (\d{1,2})(?:, (\d{4}))?/

/**
 * The text the checks read. When the title itself names a price level ("close above $60,500 on Dec 2"), that is what
 * bettors saw, so the check follows it. Otherwise the rule written in the description is used.
 */
export function evidenceText(title: string, description: string, resultTime: number | null, closeTime: number): string {
  const m = TITLE_LEVEL.exec(title)
  if (!m || MONTHS.indexOf(m[5]) < 0) return description
  const year = m[7] ? Number(m[7]) : new Date((resultTime ?? closeTime) * 1000).getUTCFullYear()
  const level = Number(m[3].replace(/,/g, '')) * (m[4] ? 1000 : 1)
  if (!Number.isFinite(level) || level <= 0) return description
  if (isStockTicker(m[1])) return `${m[1]} official Nasdaq closing price on ${m[5]} ${Number(m[6])}, ${year} is ${m[2]} $${level}.`
  return `${m[1]}/USD price on CoinGecko at 00:00 UTC on ${m[5]} ${Number(m[6])}, ${year} is ${m[2]} $${level}.`
}
