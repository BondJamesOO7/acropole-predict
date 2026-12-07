import { createPublicClient, createWalletClient, defineChain, http, parseAbi, type Address } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { getHistoricalUsd } from '../server/prices.js'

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

const COINGECKO_IDS: Record<string, string> = {
  BTC: 'bitcoin',
  ETH: 'ethereum',
  SOL: 'solana',
  USDC: 'usd-coin',
  EURC: 'euro-coin',
  AVAX: 'avalanche-2',
  LINK: 'chainlink',
  AAVE: 'aave',
  UNI: 'uniswap',
  ARB: 'arbitrum',
  OP: 'optimism',
  POL: 'polygon-ecosystem-token',
  MATIC: 'matic-network',
  SUI: 'sui',
  XRP: 'ripple',
  DOGE: 'dogecoin',
  ADA: 'cardano',
  DOT: 'polkadot',
  NEAR: 'near',
}

function normalizePrivateKey(raw?: string): `0x${string}` | null {
  if (!raw) return null
  const clean = raw.trim().replace(/^['"]|['"]$/g, '')
  const hex = clean.startsWith('0x') ? clean : `0x${clean}`
  return /^0x[0-9a-fA-F]{64}$/.test(hex) ? (hex as `0x${string}`) : null
}

function toDdMmYyyy(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000)
  const dd = String(d.getUTCDate()).padStart(2, '0')
  const mm = String(d.getUTCMonth() + 1).padStart(2, '0')
  const yyyy = d.getUTCFullYear()
  return `${dd}-${mm}-${yyyy}`
}

async function fetchUsdOnDate(symbol: string, unixSeconds: number): Promise<number | null> {
  const id = COINGECKO_IDS[symbol.toUpperCase()]
  if (!id) return null
  const res = await getHistoricalUsd(id, toDdMmYyyy(unixSeconds), process.env)
  const body = res.body as { usd?: number } | null
  return typeof body?.usd === 'number' && body.usd > 0 ? body.usd : null
}

async function evaluateMarketOutcome(question: string, closeTime: number): Promise<boolean | null> {
  const upper = question.toUpperCase()
  const refMatch = question.match(/reference:\s*([0-9]+(?:\.[0-9]+)?)/i)
  const pairMatch = upper.match(/\b([A-Z]{2,6})\/([A-Z]{2,6})\b/)

  if (pairMatch && refMatch) {
    const [, base, quote] = pairMatch
    const refVal = Number(refMatch[1])
    if (!Number.isFinite(refVal) || refVal <= 0) return null
    const baseUsd = await fetchUsdOnDate(base, closeTime)
    const quoteUsd = quote === 'USD' || quote === 'USDC' ? 1 : await fetchUsdOnDate(quote, closeTime)
    if (!baseUsd || !quoteUsd) return null
    const currentRatio = baseUsd / quoteUsd
    return currentRatio > refVal
  }

  const levelMatch = question.match(/\b(BTC|ETH|SOL|AVAX|LINK|XRP|SUI|DOGE|ADA)\b[^$]*\$\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i)
  if (levelMatch) {
    const symbol = levelMatch[1].toUpperCase()
    const target = Number(levelMatch[2].replace(/,/g, ''))
    if (!Number.isFinite(target) || target <= 0) return null
    const usd = await fetchUsdOnDate(symbol, closeTime)
    if (!usd) return null
    const isBelow = /\b(BELOW|UNDER|LESS THAN|<)\b/.test(upper)
    return isBelow ? usd < target : usd > target
  }

  return null
}

export default async function handler(req: Req, res: Res) {
  res.setHeader('Cache-Control', 'no-store')
  try {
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
      const count = Number(
        await publicClient.readContract({ address: contractAddress, abi: MARKET_ABI, functionName: 'marketCount' }),
      )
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

        const yesWins = await evaluateMarketOutcome(question, Number(closeTime))
        if (yesWins === null) continue

        const hash = await walletClient.writeContract({
          address: contractAddress,
          abi: MARKET_ABI,
          functionName: 'resolve',
          args: [BigInt(id), evWins(yesWins)],
        })
        await publicClient.waitForTransactionReceipt({ hash })
        settled.push({ id, yesWins, tx: hash })
      } catch {
        continue
      }
    }

    return res.status(200).json({ ok: true, settled })
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unexpected server error'
    return res.status(500).json({ ok: false, error: message })
  }
}

function evWins(v: boolean): boolean {
  return v
}
