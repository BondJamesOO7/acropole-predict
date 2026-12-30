import { useQuery } from '@tanstack/react-query'

export interface SiteStats {
  updatedAt: number
  markets: { v1: number; v2: number }
  bets: number
  bettors: number
  perMarket: Record<string, number>
}

/** Counts from every event on the blockchain, read by the server. Null when the site has no server (a static copy). */
export function useStats() {
  return useQuery<SiteStats | null>({
    queryKey: ['site-stats'],
    retry: false,
    staleTime: 2 * 60_000,
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      const res = await fetch('/api/stats')
      if (!res.ok || !(res.headers.get('content-type') ?? '').includes('application/json')) return null
      return (await res.json()) as SiteStats
    },
  })
}
