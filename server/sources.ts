/**
 * Official numbers behind the stock and economy markets, read on the server because Yahoo Finance and FRED do not
 * allow browser calls. A value for a past day never changes, so it is kept after the first read.
 *  - Nasdaq closing prices: Yahoo Finance
 *  - US CPI and the Fed funds target: FRED (Federal Reserve Bank of St. Louis), public CSV downloads
 */
import { FRED_CPI_SERIES, FRED_FED_SERIES, isStockTicker } from '../src/lib/stocks.js'
import { cpiYoyFrom } from '../src/lib/marketData.js'

export interface SourceResult {
  status: number
  body: Record<string, unknown>
  /** Value for the Cache-Control header. */
  cache: string
}

const DAY_SECONDS = 86400
const FINAL = 'public, s-maxage=31536000, immutable'
const memory = new Map<string, number>()

const bad = (error: string): SourceResult => ({ status: 400, body: { value: null, error }, cache: 'no-store' })
const missing = (status = 200): SourceResult => ({ status, body: { value: null, error: 'No data yet' }, cache: 'no-store' })
const found = (value: number, final: boolean): SourceResult => ({ status: 200, body: { value }, cache: final ? FINAL : 'public, s-maxage=60' })

async function fetchText(url: string, browserLike = false): Promise<string | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12_000)
  try {
    const res = await fetch(url, { signal: controller.signal, headers: browserLike ? { 'user-agent': 'Mozilla/5.0', accept: 'application/json' } : { accept: '*/*' } })
    return res.ok ? await res.text() : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function isoDay(unix: number): string {
  return new Date(unix * 1000).toISOString().slice(0, 10)
}

/* ---------- Nasdaq close from Yahoo Finance ---------- */

interface YahooChart {
  chart?: {
    result?: Array<{
      meta?: { currentTradingPeriod?: { regular?: { start?: number; end?: number } } }
      timestamp?: number[]
      indicators?: { quote?: Array<{ close?: Array<number | null>; open?: Array<number | null> }> }
    }>
  }
}

/** Official closing price of a ticker on one trading day (dayStart is 00:00 UTC of that day). */
export async function stockClose(ticker: string, dayStart: number): Promise<number | null> {
  if (!isStockTicker(ticker) || !Number.isInteger(dayStart) || dayStart % DAY_SECONDS !== 0) return null
  const nowSec = Math.floor(Date.now() / 1000)
  if (dayStart > nowSec) return null
  const key = `stock:${ticker}:${dayStart}`
  const cached = memory.get(key)
  if (cached !== undefined) return cached

  for (const host of ['query1', 'query2']) {
    const url = `https://${host}.finance.yahoo.com/v8/finance/chart/${ticker}?period1=${dayStart - DAY_SECONDS}&period2=${dayStart + 2 * DAY_SECONDS}&interval=1d&events=history`
    // Yahoo answers only requests that look like a browser. FRED refuses them.
    const text = await fetchText(url, true)
    if (!text) continue
    let json: YahooChart
    try {
      json = JSON.parse(text) as YahooChart
    } catch {
      continue
    }
    const result = json.chart?.result?.[0]
    const times = result?.timestamp
    const closes = result?.indicators?.quote?.[0]?.close
    if (!result || !times || !closes) continue
    const wanted = isoDay(dayStart)
    const at = times.findIndex((t) => isoDay(t) === wanted)
    if (at < 0) return null
    const close = closes[at]
    if (typeof close !== 'number' || !Number.isFinite(close) || close <= 0) return null
    // A bar of a session that is still running is not a closing price yet.
    const sessionEnd = result.meta?.currentTradingPeriod?.regular?.end
    if (dayStart + DAY_SECONDS > nowSec && typeof sessionEnd === 'number' && nowSec < sessionEnd) return null
    const price = Math.round(close * 100) / 100
    if (dayStart + DAY_SECONDS <= nowSec) memory.set(key, price)
    return price
  }
  return null
}

/**
 * Official opening price of a ticker on one trading day (dayStart is 00:00 UTC of that day). Null until the session has
 * opened and Yahoo Finance shows the first price, so a market is never built on a guess.
 */
export async function stockOpen(ticker: string, dayStart: number): Promise<number | null> {
  if (!isStockTicker(ticker) || !Number.isInteger(dayStart) || dayStart % DAY_SECONDS !== 0) return null
  const nowSec = Math.floor(Date.now() / 1000)
  if (dayStart > nowSec) return null
  const key = `open:${ticker}:${dayStart}`
  const cached = memory.get(key)
  if (cached !== undefined) return cached
  for (const host of ['query1', 'query2']) {
    const url = `https://${host}.finance.yahoo.com/v8/finance/chart/${ticker}?period1=${dayStart - DAY_SECONDS}&period2=${dayStart + 2 * DAY_SECONDS}&interval=1d&events=history`
    const text = await fetchText(url, true)
    if (!text) continue
    let json: YahooChart
    try {
      json = JSON.parse(text) as YahooChart
    } catch {
      continue
    }
    const result = json.chart?.result?.[0]
    const times = result?.timestamp
    const opens = result?.indicators?.quote?.[0]?.open
    if (!result || !times || !opens) continue
    const at = times.findIndex((t) => isoDay(t) === isoDay(dayStart))
    if (at < 0) return null
    const open = opens[at]
    if (typeof open !== 'number' || !Number.isFinite(open) || open <= 0) return null
    // The session has to be running for at least a minute, so the first price is a real one.
    const sessionStart = result.meta?.currentTradingPeriod?.regular?.start
    if (typeof sessionStart === 'number' && dayStart + DAY_SECONDS > nowSec && nowSec < sessionStart + 60) return null
    const price = Math.round(open * 100) / 100
    memory.set(key, price)
    return price
  }
  return null
}

/* ---------- Crypto prices from two sources: CoinGecko and DefiLlama ---------- */

/** Coins of the daily ladder, by CoinGecko id. */
export const LADDER_COIN_IDS = ['bitcoin', 'ethereum', 'solana', 'hyperliquid'] as const

export interface SourcePrices {
  coingecko: number | null
  llama: number | null
  /** Unix time each source says the price is from. */
  coingeckoAt: number | null
  llamaAt: number | null
}

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function getJson<T>(url: string, headers: Record<string, string> = {}): Promise<T | null> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12_000)
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json', ...headers } })
    return res.ok ? ((await res.json()) as T) : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

const geckoHeaders = (): Record<string, string> => (process.env.COINGECKO_API_KEY ? { 'x-cg-demo-api-key': process.env.COINGECKO_API_KEY } : {})

/** Current price of each coin from both sources, with the time each source reports. */
export async function spotPrices(ids: string[]): Promise<Record<string, SourcePrices>> {
  const out: Record<string, SourcePrices> = {}
  for (const id of ids) out[id] = { coingecko: null, llama: null, coingeckoAt: null, llamaAt: null }
  const list = ids.join(',')
  const geckoUrl = `https://api.coingecko.com/api/v3/simple/price?ids=${list}&vs_currencies=usd&precision=full&include_last_updated_at=true`
  const llamaCall = getJson<{ coins?: Record<string, { price?: number; timestamp?: number }> }>(
    `https://coins.llama.fi/prices/current/${ids.map((i) => `coingecko:${i}`).join(',')}?searchWidth=15m`,
  )
  // CoinGecko answers 429 when it is asked too often (free use is very limited). Asking again after a pause usually works.
  let gecko = await getJson<Record<string, { usd?: number; last_updated_at?: number }>>(geckoUrl, geckoHeaders())
  for (let attempt = 0; attempt < 2 && !gecko; attempt++) {
    await wait(8000)
    gecko = await getJson<Record<string, { usd?: number; last_updated_at?: number }>>(geckoUrl, geckoHeaders())
  }
  const llama = await llamaCall
  for (const id of ids) {
    const g = gecko?.[id]
    if (typeof g?.usd === 'number' && g.usd > 0) {
      out[id].coingecko = g.usd
      out[id].coingeckoAt = typeof g.last_updated_at === 'number' ? g.last_updated_at : Math.floor(Date.now() / 1000)
    }
    const l = llama?.coins?.[`coingecko:${id}`]
    if (typeof l?.price === 'number' && l.price > 0) {
      out[id].llama = l.price
      out[id].llamaAt = typeof l.timestamp === 'number' ? l.timestamp : Math.floor(Date.now() / 1000)
    }
  }
  return out
}

/** Longest gap between the asked time and the time a source reports, for a price to count as "at that time". */
const MAX_PRICE_AGE = 10 * 60
/** CoinGecko only keeps points about five minutes apart for the last day. Older ones are hourly, so more distance is allowed. */
const maxAgeFor = (t: number) => (Math.floor(Date.now() / 1000) - t > 23 * 3600 ? 35 * 60 : MAX_PRICE_AGE)

/** Prices already read for one coin at one moment. A past price never changes, and the BTC series is needed by several markets. */
const pointMemory = new Map<string, { price: number; at: number }>()
/** Failed reads are not repeated for a short while, so a rate limited source is not hit again and again. */
const failedUntil = new Map<string, number>()

async function geckoAt(id: string, t: number): Promise<{ price: number; at: number } | null> {
  const key = `g:${id}:${t}`
  const known = pointMemory.get(key)
  if (known) return known
  if ((failedUntil.get(key) ?? 0) > Date.now()) return null
  const found = await geckoAtFresh(id, t)
  if (found && t <= Math.floor(Date.now() / 1000) - 15 * 60) pointMemory.set(key, found)
  else if (!found) failedUntil.set(key, Date.now() + 45_000)
  return found
}

async function geckoAtFresh(id: string, t: number): Promise<{ price: number; at: number } | null> {
  // For a range of under a day CoinGecko answers with points about five minutes apart. The nearest one is used.
  for (let attempt = 0; attempt < 3; attempt++) {
    const json = await getJson<{ prices?: Array<[number, number]> }>(
      `https://api.coingecko.com/api/v3/coins/${id}/market_chart/range?vs_currency=usd&from=${t - 2400}&to=${t + 2400}`,
      geckoHeaders(),
    )
    const points = json?.prices
    if (points && points.length > 0) {
      let best = points[0]
      for (const p of points) if (Math.abs(p[0] / 1000 - t) < Math.abs(best[0] / 1000 - t)) best = p
      const at = Math.round(best[0] / 1000)
      return Math.abs(at - t) <= maxAgeFor(t) && best[1] > 0 ? { price: best[1], at } : null
    }
    if (attempt < 2) await wait(2000 * (attempt + 1))
  }
  return null
}

async function llamaAt(id: string, t: number): Promise<{ price: number; at: number } | null> {
  const key = `l:${id}:${t}`
  const known = pointMemory.get(key)
  if (known) return known
  const found = await llamaAtFresh(id, t)
  if (found && t <= Math.floor(Date.now() / 1000) - 15 * 60) pointMemory.set(key, found)
  return found
}

async function llamaAtFresh(id: string, t: number): Promise<{ price: number; at: number } | null> {
  const json = await getJson<{ coins?: Record<string, { price?: number; timestamp?: number }> }>(
    `https://coins.llama.fi/prices/historical/${t}/coingecko:${id}?searchWidth=15m`,
  )
  const c = json?.coins?.[`coingecko:${id}`]
  if (typeof c?.price !== 'number' || c.price <= 0) return null
  const at = typeof c.timestamp === 'number' ? c.timestamp : t
  return Math.abs(at - t) <= maxAgeFor(t) ? { price: c.price, at } : null
}

/**
 * Price of base (in USD, or in units of quote when quote is another coin, for example ETH/BTC) at unix time t, from both
 * sources. A price that is already in the past never changes, so it is kept after the first read.
 */
export async function windowPrices(base: string, quote: string | null, t: number): Promise<SourcePrices> {
  const key = `win:${base}:${quote ?? 'usd'}:${t}`
  const cached = windowMemory.get(key)
  if (cached) return cached
  const nowSec = Math.floor(Date.now() / 1000)
  const empty: SourcePrices = { coingecko: null, llama: null, coingeckoAt: null, llamaAt: null }
  if (t > nowSec) return empty
  const ids = quote ? [base, quote] : [base]
  // One coin after the other: CoinGecko limits free calls hard.
  const gecko: Array<{ price: number; at: number } | null> = []
  for (const id of ids) gecko.push(await geckoAt(id, t))
  const llama = await Promise.all(ids.map((id) => llamaAt(id, t)))
  const combine = (rows: Array<{ price: number; at: number } | null>) =>
    rows.every((r) => r !== null)
      ? { price: quote ? (rows[0] as { price: number }).price / (rows[1] as { price: number }).price : (rows[0] as { price: number }).price, at: Math.min(...rows.map((r) => (r as { at: number }).at)) }
      : null
  const g = combine(gecko)
  const l = combine(llama)
  const result: SourcePrices = { coingecko: g?.price ?? null, llama: l?.price ?? null, coingeckoAt: g?.at ?? null, llamaAt: l?.at ?? null }
  if (t <= nowSec - 15 * 60 && result.coingecko !== null && result.llama !== null) windowMemory.set(key, result)
  return result
}

const windowMemory = new Map<string, SourcePrices>()

/* ---------- FRED ---------- */

/** Reads the observations of a FRED series between two ISO dates. A blank value is returned as null. */
async function fredRows(series: string, from: string, to: string): Promise<Map<string, number | null> | null> {
  const text = await fetchText(`https://fred.stlouisfed.org/graph/fredgraph.csv?id=${series}&cosd=${from}&coed=${to}`)
  if (!text) return null
  const rows = new Map<string, number | null>()
  for (const line of text.trim().split('\n').slice(1)) {
    const [date, raw] = line.split(',')
    if (!date) continue
    const value = Number(raw)
    rows.set(date.trim(), raw && raw.trim() !== '.' && Number.isFinite(value) ? value : null)
  }
  return rows
}

function monthIso(unix: number, monthsBack = 0): string {
  const d = new Date(unix * 1000)
  return new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - monthsBack, 1)).toISOString().slice(0, 10)
}

/** US CPI inflation, year over year in percent with one decimal (the headline number), for the month starting at monthStart. */
export async function cpiYoy(monthStart: number): Promise<number | null> {
  const d = new Date(monthStart * 1000)
  if (!Number.isInteger(monthStart) || d.getUTCDate() !== 1 || d.getUTCHours() !== 0) return null
  const key = `cpi:${monthStart}`
  const cached = memory.get(key)
  if (cached !== undefined) return cached
  const current = monthIso(monthStart)
  const previous = monthIso(monthStart, 12)
  const rows = await fredRows(FRED_CPI_SERIES, previous, current)
  const now = rows?.get(current)
  const before = rows?.get(previous)
  if (now == null || before == null) return null
  const yoy = cpiYoyFrom(now, before)
  memory.set(key, yoy)
  return yoy
}

/** Upper limit of the Fed funds target range (percent) on one day. */
export async function fedUpperLimit(dayStart: number): Promise<number | null> {
  if (!Number.isInteger(dayStart) || dayStart % DAY_SECONDS !== 0 || dayStart > Math.floor(Date.now() / 1000)) return null
  const key = `fed:${dayStart}`
  const cached = memory.get(key)
  if (cached !== undefined) return cached
  const day = isoDay(dayStart)
  const rows = await fredRows(FRED_FED_SERIES, day, day)
  const value = rows?.get(day)
  if (value == null) return null
  if (dayStart + DAY_SECONDS <= Math.floor(Date.now() / 1000)) memory.set(key, value)
  return value
}

/* ---------- Route ---------- */

/** Answers /api/source?type=stock&ticker=NVDA&day=<unix>, type=cpi&month=<unix> or type=fed&day=<unix>. */
export async function getSourceValue(params: Record<string, string | undefined>): Promise<SourceResult> {
  const num = (v: string | undefined) => (v !== undefined && /^\d{1,11}$/.test(v) ? Number(v) : NaN)
  try {
    if (params.type === 'stock') {
      const day = num(params.day)
      if (!params.ticker || !isStockTicker(params.ticker) || !Number.isFinite(day)) return bad('Bad request')
      const value = await stockClose(params.ticker, day)
      return value === null ? missing() : found(value, day + DAY_SECONDS <= Math.floor(Date.now() / 1000))
    }
    if (params.type === 'cpi') {
      const month = num(params.month)
      if (!Number.isFinite(month)) return bad('Bad request')
      const value = await cpiYoy(month)
      return value === null ? missing() : found(value, true)
    }
    if (params.type === 'fed') {
      const day = num(params.day)
      if (!Number.isFinite(day)) return bad('Bad request')
      const value = await fedUpperLimit(day)
      return value === null ? missing() : found(value, day + DAY_SECONDS <= Math.floor(Date.now() / 1000))
    }
    if (params.type === 'stock-open') {
      const day = num(params.day)
      if (!params.ticker || !isStockTicker(params.ticker) || !Number.isFinite(day)) return bad('Bad request')
      const value = await stockOpen(params.ticker, day)
      return value === null ? missing() : found(value, true)
    }
    if (params.type === 'spot') {
      const ids = (params.ids ?? '').split(',').filter((id) => (LADDER_COIN_IDS as readonly string[]).includes(id))
      if (ids.length === 0) return bad('Bad request')
      return { status: 200, body: { prices: await spotPrices(ids) }, cache: 'no-store' }
    }
    if (params.type === 'window') {
      const t = num(params.t)
      const known = (id: string | undefined) => !!id && (LADDER_COIN_IDS as readonly string[]).includes(id)
      if (!known(params.base) || !Number.isFinite(t) || (params.quote && !known(params.quote))) return bad('Bad request')
      const prices = await windowPrices(params.base as string, params.quote ?? null, t)
      return { status: 200, body: { ...prices }, cache: 'no-store' }
    }
    return bad('Bad request')
  } catch {
    return missing(502)
  }
}
