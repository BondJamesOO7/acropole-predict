/** Public market data from CoinGecko (prices) and DefiLlama (Arc chain TVL and stablecoins). No keys needed. */

export const COINS = [
  { symbol: 'BTC', id: 'bitcoin' },
  { symbol: 'ETH', id: 'ethereum' },
  { symbol: 'SOL', id: 'solana' },
  { symbol: 'HYPE', id: 'hyperliquid' },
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

function coinId(symbol: string): string | null {
  return COINS.find((c) => c.symbol === symbol.toUpperCase())?.id ?? null
}

/** CoinGecko price (USD) at 00:00 UTC of the given day. */
async function historicalUsd(id: string, dayStartUnix: number): Promise<number | null> {
  const d = new Date(dayStartUnix * 1000)
  const date = `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`
  const data = obj(await getJson(`${COINGECKO}/coins/${id}/history?date=${date}&localization=false`))
  const market = data ? obj(data.market_data) : null
  const price = market ? obj(market.current_price) : null
  return price ? num(price.usd) : null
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

export type ParsedRule =
  | { kind: 'price'; base: string; quote: string; endDay: number; startDay: number }
  | { kind: 'arc-tvl'; day: number; threshold: number }
  | { kind: 'arc-stable'; day: number; threshold: number }

export function parseRule(description: string): ParsedRule | null {
  const price =
    /([A-Z]{2,6})\/([A-Z]{2,6}) price on CoinGecko at 00:00 UTC on ([A-Z][a-z]{2} \d{1,2}, \d{4}) is higher than at 00:00 UTC on ([A-Z][a-z]{2} \d{1,2}, \d{4})/.exec(
      description,
    )
  if (price) {
    const endDay = parseRuleDay(price[3])
    const startDay = parseRuleDay(price[4])
    if (endDay !== null && startDay !== null) return { kind: 'price', base: price[1], quote: price[2], endDay, startDay }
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
  return null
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

export const DEFILLAMA_TVL_API_URL = `${LLAMA}/v2/historicalChainTvl/Arc`
export const DEFILLAMA_STABLES_API_URL = `${LLAMA_STABLES}/stablecoincharts/Arc`
