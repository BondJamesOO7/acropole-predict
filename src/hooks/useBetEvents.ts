import { useQuery } from '@tanstack/react-query'
import { decodeEventLog, type Address, type PublicClient } from 'viem'
import { usePublicClient } from 'wagmi'
import { ARC_CHAIN, ARC_CHAIN_ID, MARKET_ADDRESS, VERSIONS, marketAddressFor, type MarketVersion } from '@/lib/market'
import { marketAbi } from '@/lib/marketAbi'

export interface BetEvent {
  marketId: number
  /** Contract version that emitted the event, and a key that is unique across versions. */
  version: MarketVersion
  uid: string
  user: Address
  isYes: boolean
  amount: bigint
  txHash: string
  /** Unix seconds. */
  timestamp: number
  blockNumber: number
  logIndex: number
}

export interface BetEventsResult {
  events: BetEvent[]
  /** True when only recent blocks could be read, so totals may be incomplete. */
  partial: boolean
}

interface ExplorerLog {
  topics?: (string | null)[]
  data?: string
  transaction_hash?: string
  block_number?: number
  block_timestamp?: string
  index?: number
}

interface ExplorerPage {
  items?: ExplorerLog[]
  next_page_params?: Record<string, string | number> | null
}

const MAX_PAGES = 30
const RPC_FALLBACK_BLOCKS = 4999n

function decodeBet(version: MarketVersion, log: {
  topics: readonly (string | null)[]
  data: string
  txHash: string
  blockNumber: number
  timestamp: number
  logIndex: number
}): BetEvent | null {
  try {
    const topics = log.topics.filter((t): t is string => typeof t === 'string')
    if (topics.length === 0) return null
    // No eventName here: it makes viem skip the signature check and decode any log as BetPlaced.
    const decoded = decodeEventLog({
      abi: marketAbi,
      topics: topics as [`0x${string}`, ...`0x${string}`[]],
      data: log.data as `0x${string}`,
    })
    if (decoded.eventName !== 'BetPlaced') return null
    const args = decoded.args
    return {
      marketId: Number(args.marketId),
      version,
      uid: `${version}-${Number(args.marketId)}`,
      user: args.user,
      isYes: args.isYes,
      amount: args.amount,
      txHash: log.txHash,
      timestamp: log.timestamp,
      blockNumber: log.blockNumber,
      logIndex: log.logIndex,
    }
  } catch {
    return null
  }
}

async function fromExplorer(version: MarketVersion): Promise<BetEvent[]> {
  const base = `${ARC_CHAIN.explorerBase}/api/v2/addresses/${marketAddressFor(version)}/logs`
  const out: BetEvent[] = []
  let params: Record<string, string | number> | null | undefined = {}
  for (let page = 0; page < MAX_PAGES && params; page++) {
    const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))
    const res = await fetch(`${base}?${query.toString()}`)
    if (!res.ok) throw new Error(`Explorer responded ${res.status}`)
    const json = (await res.json()) as ExplorerPage
    for (const item of json.items ?? []) {
      const event = decodeBet(version, {
        topics: item.topics ?? [],
        data: item.data ?? '0x',
        txHash: item.transaction_hash ?? '',
        blockNumber: item.block_number ?? 0,
        timestamp: item.block_timestamp ? Math.floor(Date.parse(item.block_timestamp) / 1000) : 0,
        logIndex: item.index ?? 0,
      })
      if (event) out.push(event)
    }
    params = json.next_page_params
  }
  return out
}

async function fromRpc(client: PublicClient, version: MarketVersion): Promise<BetEvent[]> {
  const latest = await client.getBlockNumber()
  const logs = await client.getContractEvents({
    address: marketAddressFor(version),
    abi: marketAbi,
    eventName: 'BetPlaced',
    fromBlock: latest > RPC_FALLBACK_BLOCKS ? latest - RPC_FALLBACK_BLOCKS : 0n,
    toBlock: latest,
  })
  const blockTimes = new Map<bigint, number>()
  const events: BetEvent[] = []
  for (const log of logs) {
    if (log.blockNumber === null || !log.args.user) continue
    if (!blockTimes.has(log.blockNumber)) {
      const block = await client.getBlock({ blockNumber: log.blockNumber })
      blockTimes.set(log.blockNumber, Number(block.timestamp))
    }
    events.push({
      marketId: Number(log.args.marketId ?? 0n),
      version,
      uid: `${version}-${Number(log.args.marketId ?? 0n)}`,
      user: log.args.user,
      isYes: log.args.isYes ?? false,
      amount: log.args.amount ?? 0n,
      txHash: log.transactionHash ?? '',
      timestamp: blockTimes.get(log.blockNumber) ?? 0,
      blockNumber: Number(log.blockNumber),
      logIndex: log.logIndex ?? 0,
    })
  }
  return events
}

/** Every BetPlaced event of the market contract, newest first. */
export function useBetEvents() {
  const client = usePublicClient({ chainId: ARC_CHAIN_ID })

  return useQuery<BetEventsResult>({
    queryKey: ['bet-events', MARKET_ADDRESS],
    enabled: !!MARKET_ADDRESS,
    refetchInterval: 15000,
    queryFn: async () => {
      const result: BetEventsResult = { events: [], partial: false }
      for (const version of VERSIONS) {
        if (!marketAddressFor(version)) continue
        try {
          result.events.push(...(await fromExplorer(version)))
        } catch {
          if (!client) throw new Error('No RPC client')
          result.events.push(...(await fromRpc(client, version)))
          result.partial = true
        }
      }
      result.events.sort((a, b) => b.blockNumber - a.blockNumber || b.logIndex - a.logIndex)
      return result
    },
  })
}

export interface Bettor {
  address: Address
  volume: bigint
  bets: number
}

/** Rank addresses by total USDC wagered. */
export function rankBettors(events: BetEvent[]): Bettor[] {
  const map = new Map<string, Bettor>()
  for (const e of events) {
    const key = e.user.toLowerCase()
    const current = map.get(key) ?? { address: e.user, volume: 0n, bets: 0 }
    current.volume += e.amount
    current.bets += 1
    map.set(key, current)
  }
  return [...map.values()].sort((a, b) => (b.volume === a.volume ? b.bets - a.bets : b.volume > a.volume ? 1 : -1))
}

export interface CreatorStake {
  yes: bigint
  no: bigint
}

/**
 * What the creator of each market has put on each side. Creators seed new markets so they do not open empty, and this is
 * shown on the market so everybody can see it.
 */
export function creatorStakes(events: BetEvent[], creators: ReadonlyMap<string, string>): Map<string, CreatorStake> {
  const out = new Map<string, CreatorStake>()
  for (const e of events) {
    if (creators.get(e.uid) !== e.user.toLowerCase()) continue
    const stake = out.get(e.uid) ?? { yes: 0n, no: 0n }
    if (e.isYes) stake.yes += e.amount
    else stake.no += e.amount
    out.set(e.uid, stake)
  }
  return out
}

/** Number of different wallets that bet in each market. The creator's own seed is not counted as a bettor. */
export function countBettorsByMarket(events: BetEvent[], creators?: ReadonlyMap<string, string>): Map<string, number> {
  const sets = new Map<string, Set<string>>()
  for (const e of events) {
    if (creators?.get(e.uid) === e.user.toLowerCase()) continue
    const set = sets.get(e.uid) ?? new Set<string>()
    set.add(e.user.toLowerCase())
    sets.set(e.uid, set)
  }
  return new Map([...sets].map(([id, set]) => [id, set.size]))
}
