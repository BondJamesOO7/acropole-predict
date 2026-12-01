import { useMemo } from 'react'
import { useReadContract, useReadContracts } from 'wagmi'
import { useWallet } from '@/lib/wallet'
import type { Address } from 'viem'
import { marketAddressFor, marketFor, type MarketVersion, type MarketView } from '@/lib/market'

const MAX_MARKETS = 50
const REFRESH_MS = 8000

interface RawMarket {
  question: string
  creator: Address
  closeTime: bigint | number
  totalYes: bigint
  totalNo: bigint
  resolved: boolean
  yesWins: boolean
  // Version 2 only.
  resultTime?: bigint | number
  proposed?: boolean
  finalizesAt?: bigint | number
}

export interface MarketRoles {
  owner?: Address
  /** Version 2 only: the address that may resolve any market (besides the owner). */
  resolver?: Address
}

/** Reads every market of one contract version, plus the connected wallet's position in each. */
function useVersionMarkets(version: MarketVersion) {
  const { address } = useWallet()
  const contract = marketFor(version)
  const enabled = !!contract.address

  const count = useReadContract({
    ...contract,
    functionName: 'marketCount',
    query: { enabled, refetchInterval: REFRESH_MS },
  })

  const owner = useReadContract({ ...contract, functionName: 'owner', query: { enabled } })
  const resolver = useReadContract({
    ...marketFor(2),
    address: marketAddressFor(2),
    functionName: 'resolver',
    query: { enabled: version === 2 && enabled },
  })

  const total = Number(count.data ?? 0n)
  const ids = useMemo(
    () => Array.from({ length: Math.min(total, MAX_MARKETS) }, (_, i) => total - 1 - i),
    [total],
  )
  const stride = address ? 4 : 2

  const contracts = useMemo(
    () =>
      ids.flatMap((id) => {
        const base = { ...marketFor(version) } as const
        const calls: { functionName: string; args: readonly unknown[]; address?: Address }[] = [
          { ...base, functionName: 'getMarket', args: [BigInt(id)] },
          { ...base, functionName: 'isRefundable', args: [BigInt(id)] },
        ]
        if (address) {
          calls.push(
            { ...base, functionName: 'getUserPosition', args: [BigInt(id), address] },
            { ...base, functionName: 'previewPayout', args: [BigInt(id), address] },
          )
        }
        return calls
      }),
    [ids, address, version],
  )

  const reads = useReadContracts({
    // Call list is built dynamically, so wagmi cannot narrow it against the ABI.
    contracts: contracts as never,
    query: { enabled: enabled && ids.length > 0, refetchInterval: REFRESH_MS },
  })

  const markets = useMemo<MarketView[]>(() => {
    const data = reads.data as { status: string; result?: unknown }[] | undefined
    if (!data) return []
    const out: MarketView[] = []
    ids.forEach((id, i) => {
      const at = i * stride
      const m = data[at]
      if (!m || m.status !== 'success') return
      const raw = m.result as RawMarket
      const refundable = data[at + 1]?.result === true
      const position = address ? (data[at + 2]?.result as readonly [bigint, bigint, boolean] | undefined) : undefined
      const payout = address ? ((data[at + 3]?.result as bigint | undefined) ?? 0n) : 0n
      out.push({
        id,
        version,
        uid: `${version}-${id}`,
        question: raw.question,
        creator: raw.creator,
        closeTime: Number(raw.closeTime),
        resultTime: version === 2 && raw.resultTime !== undefined ? Number(raw.resultTime) : null,
        proposed: raw.proposed === true,
        finalizesAt: raw.finalizesAt !== undefined ? Number(raw.finalizesAt) : 0,
        totalYes: raw.totalYes,
        totalNo: raw.totalNo,
        resolved: raw.resolved,
        yesWins: raw.yesWins,
        refundable,
        yesStake: position?.[0] ?? 0n,
        noStake: position?.[1] ?? 0n,
        claimed: position?.[2] ?? false,
        payout,
      })
    })
    return out
  }, [reads.data, ids, stride, address, version])

  const refetchAll = () => {
    void count.refetch()
    void reads.refetch()
  }

  return {
    markets,
    total,
    roles: { owner: owner.data, resolver: resolver.data } as MarketRoles,
    isLoading: enabled && (count.isLoading || (ids.length > 0 && reads.isLoading)),
    isError: count.isError || reads.isError,
    refetchAll,
  }
}

/** All markets from both contract versions (newest contract first). */
export function useMarkets() {
  const v2 = useVersionMarkets(2)
  const v1 = useVersionMarkets(1)

  const markets = useMemo(() => [...v2.markets, ...v1.markets], [v2.markets, v1.markets])

  return {
    markets,
    total: v2.total + v1.total,
    roles: { 1: v1.roles, 2: v2.roles } as Record<MarketVersion, MarketRoles>,
    isLoading: v2.isLoading || v1.isLoading,
    isError: v2.isError || v1.isError,
    refetchAll: () => {
      v2.refetchAll()
      v1.refetchAll()
    },
  }
}
