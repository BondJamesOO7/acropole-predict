import { createPublicClient, createWalletClient, defineChain, http, parseAbi, type Address } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { loadEvidence } from '../src/lib/evidence.js'
import { evidenceText, parseRule } from '../src/lib/marketData.js'

interface Req {
  method?: string
  body?: unknown
  query?: Record<string, string | string[] | undefined>
}
interface Res {
  status(code: number): Res
  setHeader(name: string, value: string): void
  json(body: unknown): void
}

const arcTestnet = defineChain({
  id: 5042002,
  name: 'Arc Testnet',
  nativeCurrency: { name: 'USDC', symbol: 'USDC', decimals: 6 },
  rpcUrls: {
    default: { http: ['https://arc.network'] },
  },
})

const MARKET_ABI = parseAbi([
  'function marketCount() view returns (uint256)',
  'function getMarket(uint256 id) view returns (string question, address creator, uint64 closeTime, uint256 totalYes, uint256 totalNo, bool resolved, bool yesWins)',
  'function resolve(uint256 id, bool yesWins)',
])

function normalizePrivateKey(raw?: string): `0x${string}` | null {
  if (!raw) return null
  const clean = raw.trim().replace(/^['"]|['"]$/g, '')
  const hex = clean.startsWith('0x') ? clean : `0x${clean}`
  return /^0x[0-9a-fA-F]{64}$/.test(hex) ? (hex as `0x${string}`) : null
}

function parseMeta(raw: string) {
  const lines = raw.split('\n')
  const title = lines[0]?.trim() || raw
  let resultTime: number | null = null
  const descLines: string[] = []
  for (const line of lines.slice(1)) {
    const m = line.match(/^\[resultTime:(\d+)\]$/)
    if (m) resultTime = Number(m[1])
    else if (!line.startsWith('[')) descLines.push(line)
  }
  return { title, description: descLines.join('\n').trim(), resultTime }
}

export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store')
  const pk = normalizePrivateKey(
    process.env.FAUCET_PRIVATE_KEY ||
      process.env.ORACLE_PRIVATE_KEY ||
      process.env.PRIVATE_KEY ||
      process.env.RESOLVER_PRIVATE_KEY,
  )
  if (!pk) {
    return res.status(500).json({ ok: false, error: 'Missing FAUCET_PRIVATE_KEY on Vercel' })
  }

  const body = (typeof req.body === 'object' && req.body !== null ? req.body : {}) as {
    version?: number
    marketId?: number
  }
  const version = body.version === 1 ? 1 : 2
  const contractAddress = (
    version === 1
      ? process.env.VITE_MARKET_ADDRESS
      : process.env.VITE_MARKET_V2_ADDRESS || process.env.VITE_MARKET_ADDRESS
  ) as Address | undefined

  if (!contractAddress || !/^0x[0-9a-fA-F]{40}$/.test(contractAddress)) {
    return res.status(400).json({ ok: false, error: 'Missing contract address' })
  }

  const account = privateKeyToAccount(pk)
  const publicClient = createPublicClient({ chain: arcTestnet, transport: http() })
  const walletClient = createWalletClient({ account, chain: arcTestnet, transport: http() })

  const targetIds: number[] = []
  if (typeof body.marketId === 'number' && Number.isInteger(body.marketId) && body.marketId >= 0) {
    targetIds.push(body.marketId)
  } else {
    const count = Number(await publicClient.readContract({ address: contractAddress, abi: MARKET_ABI, functionName: 'marketCount' }))
    for (let i = Math.max(0, count - 35); i < count; i++) targetIds.push(i)
  }

  const now = Math.floor(Date.now() / 1000)
  const settled: Array<{ id: number; yesWins: boolean; tx: string }> = []

  for (const id of targetIds) {
    try {
      const m = await publicClient.readContract({
        address: contractAddress,
        abi: MARKET_ABI,
        functionName: 'getMarket',
        args: [BigInt(id)],
      })
      const [question, , closeTime, , , resolved] = m
      if (resolved || now < Number(closeTime)) continue

      const meta = parseMeta(question)
      if (meta.resultTime !== null && now < meta.resultTime) continue

      const ruleText = evidenceText(meta.title, meta.description, meta.resultTime, Number(closeTime))
      const rule = parseRule(ruleText)
      if (!rule) continue

      const ev = await loadEvidence(rule)
      if (!ev) continue

      const hash = await walletClient.writeContract({
        address: contractAddress,
        abi: MARKET_ABI,
        functionName: 'resolve',
        args: [BigInt(id), ev.yesWins],
      })
      await publicClient.waitForTransactionReceipt({ hash })
      settled.push({ id, yesWins: ev.yesWins, tx: hash })
    } catch {
      continue
    }
  }

  return res.status(200).json({ ok: true, settled })
}
