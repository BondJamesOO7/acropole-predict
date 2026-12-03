import { createPublicClient, http } from 'viem'
import { marketAbi } from './src/lib/marketAbi.ts'
import { marketAbiV2 } from './src/lib/marketAbiV2.ts'
import { parseQuestion } from './src/lib/market.ts'
import { parseRule, parseRuleDay } from './src/lib/marketData.ts'
import { loadEvidence } from './src/lib/evidence.ts'
import { requireChain } from './src/onchain-facts.ts'

const realFetch = globalThis.fetch
globalThis.fetch = ((input: RequestInfo | URL, init?: RequestInit) =>
  realFetch(typeof input === 'string' && input.startsWith('/') ? `http://localhost:5173${input}` : input, init)) as typeof fetch
const info = requireChain(5042002)
const client = createPublicClient({ transport: http(info.rpcUrls[0]) })
const V1 = '0x39957a46115c33ebd09dd7d958c6912dec00884b'
const V2 = '0x3c95f618a925450a9fbe9f40e1be0c3a818a2ac0'
const now = Math.floor(Date.now() / 1000)
const fmt = (t: number) => new Date(t * 1000).toISOString().replace('.000Z', 'Z')
const usdc = (v: bigint) => (Number(v) / 1e6).toString()

type Row = Record<string, unknown>
const rows: Row[] = []

async function read(version: 1 | 2) {
  const address = (version === 1 ? V1 : V2) as `0x${string}`
  const abi = version === 1 ? marketAbi : marketAbiV2
  const count = Number(await client.readContract({ address, abi, functionName: 'marketCount' } as never))
  for (let id = 0; id < count; id++) {
    const m = (await client.readContract({ address, abi, functionName: 'getMarket', args: [BigInt(id)] } as never)) as Record<string, unknown>
    const refundable = (await client.readContract({ address, abi, functionName: 'isRefundable', args: [BigInt(id)] } as never)) as boolean
    const q = parseQuestion(String(m.question))
    const text = `${q.title} ${q.description}`
    rows.push({ version, id, uid: `${version}-${id}`, creator: m.creator, title: q.title, description: q.description, category: q.category,
      closeTime: Number(m.closeTime), resultTime: m.resultTime !== undefined ? Number(m.resultTime) : q.resultTime,
      totalYes: m.totalYes as bigint, totalNo: m.totalNo as bigint, resolved: m.resolved as boolean, proposed: (m.proposed as boolean | undefined) ?? false,
      yesWins: m.yesWins as boolean, refundable, text })
  }
}
await read(1)
await read(2)

// expected outcome: use a recognised rule, or the "close above $X on Mon DD" wording of older markets
async function expected(r: Row): Promise<{ yes: boolean | null; how: string }> {
  const rule = parseRule(String(r.description) + ' ' + String(r.title))
  if (rule) {
    const ev = await loadEvidence(rule)
    if (!ev) return { yes: null, how: 'source has no data yet' }
    const detail = ev.kind === 'price' ? `${ev.start.toFixed(4)} -> ${ev.end.toFixed(4)}` : ev.kind === 'price-level' ? `${ev.value.toFixed(4)} vs level ${ev.level}` : `${ev.value} vs ${ev.threshold}`
    return { yes: ev.yesWins, how: `${ev.kind}: ${detail}` }
  }
  const m = /Will ([A-Z]{2,6}) close above \$([\d,]+(?:\.\d+)?) on ([A-Z][a-z]{2}) (\d{1,2}) at 00:00 UTC/.exec(String(r.title))
  if (m) {
    const year = new Date(Number(r.closeTime) * 1000).getUTCFullYear()
    const day = parseRuleDay(`${m[3]} ${Number(m[4])}, ${year}`)
    const { fetchPairPrice } = await import('./src/lib/marketData.ts')
    if (day !== null) {
      const px = await fetchPairPrice(m[1], 'USD', day)
      const level = Number(m[2].replace(/,/g, ''))
      if (px !== null) return { yes: px > level, how: `legacy title: ${px.toFixed(4)} vs level ${level}` }
    }
  }
  return { yes: null, how: 'no machine-readable rule' }
}

for (const r of rows) {
  const status = r.refundable ? 'REFUND' : r.resolved ? 'RESOLVED' : r.proposed ? 'PROPOSED' : now < Number(r.closeTime) ? 'OPEN' : 'AWAITING'
  const due = Number(r.resultTime ?? r.closeTime)
  let exp: { yes: boolean | null; how: string } = { yes: null, how: '-' }
  if (now >= due) {
    exp = await expected(r)
    await new Promise((resolve) => setTimeout(resolve, 2500))
  }
  const onchain = r.resolved || r.proposed ? (r.yesWins ? 'YES' : 'NO') : '-'
  const expected_ = exp.yes === null ? '?' : exp.yes ? 'YES' : 'NO'
  let verdict = ''
  if (status === 'RESOLVED' || status === 'PROPOSED') verdict = exp.yes === null ? 'cannot verify' : onchain === expected_ ? 'OK matches source' : 'MISMATCH'
  else if (status === 'AWAITING') verdict = 'NEEDS RESULT (expected ' + expected_ + ')'
  else if (status === 'REFUND') verdict = r.resolved ? 'refund after resolve' : 'refund (nobody resolved in time)'
  else verdict = 'open'
  console.log(JSON.stringify({ uid: r.uid, cat: r.category, title: String(r.title).slice(0, 80), close: fmt(Number(r.closeTime)), result: r.resultTime ? fmt(Number(r.resultTime)) : null,
    pools: `${usdc(r.totalYes as bigint)}/${usdc(r.totalNo as bigint)}`, status, onchain, expected: expected_, how: exp.how, verdict }))
}
