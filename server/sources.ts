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
  body: { value: number | null; error?: string }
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
      meta?: { currentTradingPeriod?: { regular?: { end?: number } } }
      timestamp?: number[]
      indicators?: { quote?: Array<{ close?: Array<number | null> }> }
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
    return bad('Bad request')
  } catch {
    return missing(502)
  }
}
