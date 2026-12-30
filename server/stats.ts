/**
 * Counts read from every market event on the blockchain, so the page numbers do not depend on how much of the event
 * list one browser could load. A bettor is a wallet that bet on a market it did not create (the creator's own
 * opening liquidity is not a bet from the public). The answer is cached for a few minutes.
 */
import { decodeEventLog, type Abi } from 'viem'
import { requireChain } from '../src/onchain-facts.js'
import { marketAbi } from '../src/lib/marketAbi.js'
import { marketAbiV2 } from '../src/lib/marketAbiV2.js'

export interface StatsEnv {
  VITE_MARKET_ADDRESS?: string
  VITE_MARKET_V2_ADDRESS?: string
}

export interface Stats {
  updatedAt: number
  /** Markets created on each contract version. */
  markets: { v1: number; v2: number }
  /** All bets placed, creators' opening liquidity included. */
  bets: number
  /** Different wallets that bet on a market created by someone else. */
  bettors: number
  /** Per market (version-id), the different wallets besides the creator that bet on it. */
  perMarket: Record<string, number>
}

interface ExplorerLog {
  topics?: (string | null)[]
  data?: string
}
interface ExplorerPage {
  items?: ExplorerLog[]
  next_page_params?: Record<string, string | number> | null
}

const MAX_PAGES = 250
const FRESH_MS = 5 * 60 * 1000
let cached: { at: number; stats: Stats } | null = null
let inFlight: Promise<Stats> | null = null

async function readVersion(version: 1 | 2, address: string): Promise<{ markets: number; bets: number; bettorsByMarket: Map<number, Set<string>> }> {
  const base = requireChain(5042002).explorerBase
  const abi: Abi = version === 1 ? (marketAbi as unknown as Abi) : (marketAbiV2 as unknown as Abi)
  const creators = new Map<number, string>()
  const bets: { id: number; user: string }[] = []
  let params: Record<string, string | number> | null = {}
  for (let page = 0; page < MAX_PAGES && params; page++) {
    const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
    const res = await fetch(`${base}/api/v2/addresses/${address}/logs?${query}`)
    if (!res.ok) throw new Error(`Explorer answered ${res.status}`)
    const json = (await res.json()) as ExplorerPage
    for (const log of json.items ?? []) {
      const topics = (log.topics ?? []).filter((t): t is string => !!t)
      if (topics.length === 0 || !log.data) continue
      try {
        const decoded = decodeEventLog({ abi, topics: topics as [`0x${string}`], data: log.data as `0x${string}` })
        const args = decoded.args as unknown as Record<string, unknown>
        if (decoded.eventName === 'MarketCreated') creators.set(Number(args.marketId), String(args.creator).toLowerCase())
        else if (decoded.eventName === 'BetPlaced') bets.push({ id: Number(args.marketId), user: String(args.user).toLowerCase() })
      } catch {
        // Another event of the contract. Not needed here.
      }
    }
    params = json.next_page_params ?? null
  }
  const bettorsByMarket = new Map<number, Set<string>>()
  for (const bet of bets) {
    if (creators.get(bet.id) === bet.user) continue
    const set = bettorsByMarket.get(bet.id) ?? new Set<string>()
    set.add(bet.user)
    bettorsByMarket.set(bet.id, set)
  }
  return { markets: creators.size, bets: bets.length, bettorsByMarket }
}

async function compute(env: StatsEnv): Promise<Stats> {
  const perMarket: Record<string, number> = {}
  const everyone = new Set<string>()
  const counts = { v1: 0, v2: 0 }
  let bets = 0
  for (const [version, address] of [[1, env.VITE_MARKET_ADDRESS], [2, env.VITE_MARKET_V2_ADDRESS]] as const) {
    if (!address || !/^0x[0-9a-fA-F]{40}$/.test(address)) continue
    const part = await readVersion(version, address)
    counts[version === 1 ? 'v1' : 'v2'] = part.markets
    bets += part.bets
    for (const [id, set] of part.bettorsByMarket) {
      perMarket[`${version}-${id}`] = set.size
      set.forEach((a) => everyone.add(a))
    }
  }
  return { updatedAt: Math.floor(Date.now() / 1000), markets: counts, bets, bettors: everyone.size, perMarket }
}

/** The counts, read fresh at most every five minutes. */
export async function getStats(env: StatsEnv): Promise<{ status: number; body: Stats | { error: string } }> {
  if (cached && Date.now() - cached.at < FRESH_MS) return { status: 200, body: cached.stats }
  try {
    inFlight ??= compute(env).finally(() => {
      inFlight = null
    })
    const stats = await inFlight
    cached = { at: Date.now(), stats }
    return { status: 200, body: stats }
  } catch {
    if (cached) return { status: 200, body: cached.stats }
    return { status: 502, body: { error: 'The counts could not be read.' } }
  }
}
