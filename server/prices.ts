/**
 * Historical CoinGecko prices behind a small server cache. A price at 00:00 UTC of a past day never changes, so it is
 * fetched once and then served from the cache, instead of every visitor calling CoinGecko (which limits free calls).
 */
export interface PricesEnv {
  /** Optional CoinGecko demo key. Raises the call limit. Server only. */
  COINGECKO_API_KEY?: string
}

export interface PriceResult {
  status: number
  body: { usd: number | null; error?: string }
  /** Value for the Cache-Control header. */
  cache: string
}

const COINS = new Set(['bitcoin', 'ethereum', 'solana', 'hyperliquid', 'pax-gold', 'ondo-finance'])
const memory = new Map<string, number>()

function isPastDay(date: string): boolean {
  const [dd, mm, yyyy] = date.split('-').map(Number)
  return Date.UTC(yyyy, mm - 1, dd) < Date.now() - 60 * 60 * 1000
}

async function callCoinGecko(id: string, date: string, key?: string): Promise<{ status: number; usd: number | null }> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)
  try {
    const headers: Record<string, string> = { accept: 'application/json' }
    if (key) headers['x-cg-demo-api-key'] = key
    const res = await fetch(`https://api.coingecko.com/api/v3/coins/${id}/history?date=${date}&localization=false`, { headers, signal: controller.signal })
    if (!res.ok) return { status: res.status, usd: null }
    const json = (await res.json()) as { market_data?: { current_price?: { usd?: unknown } } }
    const usd = json.market_data?.current_price?.usd
    return { status: 200, usd: typeof usd === 'number' && Number.isFinite(usd) ? usd : null }
  } finally {
    clearTimeout(timer)
  }
}

export async function getHistoricalUsd(id: string | undefined, date: string | undefined, env: PricesEnv): Promise<PriceResult> {
  if (!id || !COINS.has(id) || !date || !/^\d{2}-\d{2}-\d{4}$/.test(date)) {
    return { status: 400, body: { usd: null, error: 'Bad request' }, cache: 'no-store' }
  }
  const key = `${id}:${date}`
  const final = isPastDay(date)
  const cached = memory.get(key)
  if (cached !== undefined) return { status: 200, body: { usd: cached }, cache: final ? 'public, s-maxage=31536000, immutable' : 'public, s-maxage=300' }

  try {
    let result = await callCoinGecko(id, date, env.COINGECKO_API_KEY)
    if (result.status === 429) {
      await new Promise((resolve) => setTimeout(resolve, 1500))
      result = await callCoinGecko(id, date, env.COINGECKO_API_KEY)
    }
    if (result.usd === null) return { status: result.status === 200 ? 200 : 502, body: { usd: null, error: 'No price yet' }, cache: 'no-store' }
    if (final) memory.set(key, result.usd)
    return { status: 200, body: { usd: result.usd }, cache: final ? 'public, s-maxage=31536000, immutable' : 'public, s-maxage=300' }
  } catch {
    return { status: 502, body: { usd: null, error: 'CoinGecko did not answer' }, cache: 'no-store' }
  }
}
