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
import { parseRule } from '../src/lib/marketData'
import { loadEvidence } from '../src/lib/evidence'

const V1 = process.env.VITE_MARKET_ADDRESS as `0x${string}`
const V2 = process.env.VITE_MARKET_V2_ADDRESS as `0x${string}`
const info = requireChain(5042002)
const client = createPublicClient({ transport: http(info.rpcUrls[0]) })
const now = Math.floor(Date.now() / 1000)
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
  const count = Number(await client.readContract({ address, abi, functionName: 'marketCount' }))
  const rows: Row[] = []
  for (let id = 0; id < count; id++) {
    const m = (await client.readContract({ address, abi, functionName: 'getMarket', args: [BigInt(id)] })) as Record<string, unknown>
    const refundable = (await client.readContract({ address, abi, functionName: 'isRefundable', args: [BigInt(id)] }))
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
let problems = 0
let needsAction = 0
for (const r of rows as (Row & { description?: string })[]) {
  const pool = r.yes + r.no
  const due = (r.resultTime ?? r.closeTime) <= now
  let onchain = 'open'
  if (r.refundable) onchain = 'REFUND'
  else if (r.final) onchain = `settled ${r.yesWins ? 'YES' : 'NO'}`
  else if (r.proposed) onchain = `proposed ${r.yesWins ? 'YES' : 'NO'} (in dispute window)`
  else if (due) onchain = 'WAITING FOR A RESULT'

  let check = 'no automatic source in the rule'
  const rule = parseRule(r.description ?? '')
  if (rule && due) {
    const evidence = await loadEvidence(rule).catch(() => null)
    if (!evidence) check = 'source data not available'
    else if (r.final || r.proposed) {
      check = evidence.yesWins === r.yesWins ? `source agrees (${evidence.yesWins ? 'YES' : 'NO'})` : `MISMATCH: source says ${evidence.yesWins ? 'YES' : 'NO'}`
      if (evidence.yesWins !== r.yesWins) problems++
    } else {
      check = `source says ${evidence.yesWins ? 'YES' : 'NO'}`
    }
  } else if (rule && !due) check = 'not due yet'
  if (onchain === 'WAITING FOR A RESULT' || onchain === 'REFUND') needsAction++
  console.log(
    `v${r.version} #${String(r.id + 1).padEnd(2)} | ${onchain.padEnd(26)} | pool ${usdc(pool).padStart(6)} (YES ${usdc(r.yes)} / NO ${usdc(r.no)}) | result ${stamp(r.resultTime ?? r.closeTime)} | ${check}\n      ${r.title.slice(0, 110)}`,
  )
}
console.log(`\n${rows.length} markets read. Mismatches: ${problems}. Waiting for a result or in refund: ${needsAction}.`)
