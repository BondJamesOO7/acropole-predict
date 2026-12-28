/**
 * Checks every market on both contracts against the public source named in its rule.
 * Run with: bun run scripts/audit-markets.ts
 * It only reads. For each market it prints the state onchain and what CoinGecko or DefiLlama says it should be.
 */
import { createPublicClient, http } from 'viem'
import { requireChain } from '../src/onchain-facts'
import { marketAbi } from '../src/lib/marketAbi'
import { marketAbiV2 } from '../src/lib/marketAbiV2'
import { parseQuestion } from '../src/lib/market'
import { evidenceText, parseRule } from '../src/lib/marketData'
import { loadEvidence } from '../src/lib/evidence'

const V1 = process.env.VITE_MARKET_ADDRESS as `0x${string}`
const V2 = process.env.VITE_MARKET_V2_ADDRESS as `0x${string}`
const info = requireChain(5042002)
const client = createPublicClient({ transport: http(info.rpcUrls[0]) })
const now = Math.floor(Date.now() / 1000)
// The public RPC refuses bursts, so reads go one after another with a short pause.
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms))
async function slow<T>(run: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      await pause(70)
      return await run()
    } catch (error) {
      if (attempt >= 5) throw error
      await pause(1500 * (attempt + 1))
    }
  }
}
// Prices come from the live site's cached route when PRICE_API_BASE is set, so hundreds of markets do not hit CoinGecko.
const priceBase = process.env.PRICE_API_BASE
if (priceBase) {
  const original = globalThis.fetch
  globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
    typeof input === 'string' && input.startsWith('/api/') ? original(priceBase + input, init) : original(input, init))
}
const stamp = (n: number) => (n ? new Date(n * 1000).toISOString().slice(0, 16).replace('T', ' ') + 'Z' : '-')
const usdc = (n: bigint) => (Number(n) / 1e6).toString()

interface Row {
  version: 1 | 2
  id: number
  title: string
  closeTime: number
  resultTime: number | null
  yes: bigint
  no: bigint
  final: boolean
  proposed: boolean
  yesWins: boolean
  refundable: boolean
}

async function readAll(version: 1 | 2, address: `0x${string}`): Promise<Row[]> {
  const abi = version === 1 ? marketAbi : marketAbiV2
  const count = Number(await slow(() => client.readContract({ address, abi, functionName: 'marketCount' })))
  const rows: Row[] = []
  for (let id = 0; id < count; id++) {
    const m = (await slow(() => client.readContract({ address, abi, functionName: 'getMarket', args: [BigInt(id)] }))) as Record<string, unknown>
    const refundable = (await slow(() => client.readContract({ address, abi, functionName: 'isRefundable', args: [BigInt(id)] })))
    const parsed = parseQuestion(String(m.question))
    rows.push({
      version,
      id,
      title: parsed.title,
      closeTime: Number(m.closeTime),
      resultTime: version === 2 ? Number(m.resultTime) : parsed.resultTime,
      yes: m.totalYes as bigint,
      no: m.totalNo as bigint,
      final: Boolean(m.resolved),
      proposed: version === 2 ? Boolean(m.proposed) : Boolean(m.resolved),
      yesWins: Boolean(m.yesWins),
      refundable,
    })
    ;(rows[rows.length - 1] as Row & { description?: string }).description = parsed.description
  }
  return rows
}

const rows = [...(V2 ? await readAll(2, V2) : []), ...(V1 ? await readAll(1, V1) : [])]

// ---- Markets with the newer rule formats (intraday prices and Nasdaq stocks) ----
const GECKO: Record<string, string> = { BTC: 'bitcoin', ETH: 'ethereum', SOL: 'solana', HYPE: 'hyperliquid', PAXG: 'pax-gold', ONDO: 'ondo-finance' }
const number = (text: string) => Number(text.replace(/[$,\s]/g, ''))
async function llamaPrice(symbol: string, t: number): Promise<number | null> {
  const id = GECKO[symbol]
  if (!id) return null
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await pause(120)
      const res = await fetch(`https://coins.llama.fi/prices/historical/${t}/coingecko:${id}`)
      const json = (await res.json()) as { coins?: Record<string, { price?: number }> }
      const price = json.coins?.[`coingecko:${id}`]?.price
      if (typeof price === 'number') return price
    } catch {
      await pause(800)
    }
  }
  return null
}
const yahoo = new Map<string, Map<string, number>>()
async function stockClose(ticker: string, date: string): Promise<number | null> {
  if (!yahoo.has(ticker)) {
    const closes = new Map<string, number>()
    try {
      const res = await fetch(`https://query1.finance.yahoo.com/v8/finance/chart/${ticker}?range=6mo&interval=1d`, { headers: { 'user-agent': 'Mozilla/5.0' } })
      const json = (await res.json()) as { chart?: { result?: { meta: { gmtoffset: number }; timestamp: number[]; indicators: { quote: { close: (number | null)[] }[] } }[] } }
      const r = json.chart?.result?.[0]
      r?.timestamp.forEach((ts, i) => {
        const close = r.indicators.quote[0].close[i]
        if (typeof close === 'number') closes.set(new Date((ts + r.meta.gmtoffset) * 1000).toISOString().slice(0, 10), close)
      })
    } catch {
      // Left empty: the markets of this stock are reported as unreadable.
    }
    yahoo.set(ticker, closes)
  }
  return yahoo.get(ticker)?.get(date) ?? null
}
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
const isoDate = (text: string) => {
  const m = /([A-Z][a-z]{2}) (\d{1,2}), (\d{4})/.exec(text)
  return m ? `${m[3]}-${String(MONTHS.indexOf(m[1]) + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}` : ''
}

/** 'agrees', 'MISMATCH...', 'close call' (too near to call) or null when the rule has a format this check does not know. */
async function verifyNewFormat(description: string, yesWins: boolean): Promise<string | null> {
  const intraday = /^([A-Z]{2,6})\/(USD|BTC) price at \d\d:\d\d UTC on [A-Z][a-z]{2} \d{1,2}, \d{4} \[t=(\d+)\] is higher than \$?([\d,.]+)/.exec(description)
  if (intraday) {
    const [, base, quote, t, ref] = intraday
    const end = quote === 'USD' ? await llamaPrice(base, Number(t)) : await Promise.all([llamaPrice(base, Number(t)), llamaPrice('BTC', Number(t))]).then(([a, b]) => (a && b ? a / b : null))
    if (end === null) return 'source unavailable'
    const reference = number(ref)
    if (Math.abs(end - reference) / reference < 0.0015) return 'close call'
    return end > reference === yesWins ? 'agrees' : `MISMATCH (DefiLlama ${end > reference ? 'YES' : 'NO'}, recorded ${yesWins ? 'YES' : 'NO'})`
  }
  const stock = /^([A-Z]{1,5}) official Nasdaq closing price on ([A-Z][a-z]{2} \d{1,2}, \d{4}) is higher than (?:on [A-Z][a-z]{2} \d{1,2}, \d{4} \(reference: \$([\d,.]+)\)|its opening price of \$([\d,.]+))/.exec(description)
  if (stock) {
    const close = await stockClose(stock[1], isoDate(stock[2]))
    if (close === null) return 'source unavailable'
    const reference = number(stock[3] ?? stock[4])
    if (Math.abs(close - reference) / reference < 0.0005) return 'close call'
    return close > reference === yesWins ? 'agrees' : `MISMATCH (Yahoo ${close > reference ? 'YES' : 'NO'}, recorded ${yesWins ? 'YES' : 'NO'})`
  }
  return null
}

const hiddenList = await fetch('https://acropole-predict.vercel.app/api/hidden')
  .then((r) => r.json() as Promise<{ hidden?: string[] }>)
  .then((j) => new Set(j.hidden ?? []))
  .catch(() => new Set<string>())
const counts: Record<string, number> = {}
const bump = (key: string) => (counts[key] = (counts[key] ?? 0) + 1)
const attention: string[] = []
let problems = 0
let checked = 0
for (const r of rows as (Row & { description?: string })[]) {
  const hidden = hiddenList.has(`${r.version}-${r.id}`)
  const due = (r.resultTime ?? r.closeTime) <= now
  let onchain = 'open'
  if (r.refundable) onchain = 'refund'
  else if (r.final) onchain = 'settled'
  else if (r.proposed) onchain = 'proposed'
  else if (due) onchain = 'waiting'
  bump(`${hidden ? 'hidden' : 'listed'} / ${onchain}`)
  if (hidden) continue

  const intraday = /\[t=\d+\]/.test(r.description ?? '')
  // Intraday prices older than a day are only hourly at CoinGecko, so those markets are checked at the exact second with DefiLlama.
  const rule = intraday ? null : parseRule(evidenceText(r.title, r.description ?? '', r.resultTime, r.closeTime))
  let check = 'manual'
  if (rule && due && (r.final || r.proposed)) {
    const evidence = await loadEvidence(rule).catch(() => null)
    checked++
    if (!evidence) check = 'source unavailable'
    else if (evidence.yesWins === r.yesWins) check = 'agrees'
    else {
      check = `MISMATCH (source ${evidence.yesWins ? 'YES' : 'NO'}, recorded ${r.yesWins ? 'YES' : 'NO'})`
      problems++
    }
  } else if (rule) check = due ? 'source only' : 'not due'
  else if (due && r.final && !r.refundable) {
    const extra = await verifyNewFormat(r.description ?? '', r.yesWins)
    if (extra) {
      check = extra
      checked++
      if (extra.startsWith('MISMATCH')) problems++
    }
  }
  bump(`check: ${check.split(' ')[0]}`)
  const flag = check.startsWith('MISMATCH') || onchain === 'waiting' || onchain === 'refund' || check === 'source unavailable'
  if (flag) {
    attention.push(
      `v${r.version} #${r.id + 1} | ${onchain.padEnd(8)} | pool ${usdc(r.yes + r.no).padStart(5)} | result ${stamp(r.resultTime ?? r.closeTime)} | ${check}\n      ${r.title.slice(0, 100)}`,
    )
  }
}
console.log(Object.entries(counts).sort().map(([k, v]) => `${k}: ${v}`).join('\n'))
console.log(`\n${rows.length} markets read, ${checked} checked against a source. Mismatches: ${problems}.`)
console.log(`\nNeeds attention (${attention.length}):`)
console.log(attention.slice(0, 60).join('\n'))
