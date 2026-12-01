import { useQuery } from '@tanstack/react-query'
import { fetchArcStats, fetchPrices } from '@/lib/marketData'

/** Live prices from CoinGecko. Refreshes every two minutes to stay inside the free rate limit. */
export function usePrices() {
  return useQuery({
    queryKey: ['coingecko-prices'],
    queryFn: fetchPrices,
    staleTime: 60_000,
    refetchInterval: 120_000,
    retry: 1,
  })
}

/** Arc chain TVL and stablecoin supply from DefiLlama. */
export function useArcStats() {
  return useQuery({
    queryKey: ['defillama-arc'],
    queryFn: fetchArcStats,
    staleTime: 5 * 60_000,
    refetchInterval: 5 * 60_000,
    retry: 1,
  })
}
