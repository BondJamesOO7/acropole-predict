import { useQuery } from '@tanstack/react-query'

export interface ResolutionRecord {
  uid: string
  status: 'resolved' | 'skipped'
  at: number
  kind: 'price-window' | 'stock-open'
  yesWins?: boolean
  reason?: 'sources-disagree' | 'source-unavailable'
  resultTime: number
  reference: number
  refTime?: number
  coingecko?: number | null
  llama?: number | null
  coingeckoAt?: number | null
  llamaAt?: number | null
  average?: number | null
  spread?: number | null
  close?: number | null
  tx?: string
}

export interface RecordsState {
  persistent: boolean
  records: Record<string, ResolutionRecord>
}

/** What the resolver saw and decided for each batch market (both source prices, their times, the outcome). */
export function useRecords() {
  return useQuery<RecordsState>({
    queryKey: ['resolution-records'],
    retry: false,
    refetchInterval: 60_000,
    queryFn: async () => {
      const res = await fetch('/api/records')
      if (!(res.headers.get('content-type') ?? '').includes('application/json')) return { persistent: false, records: {} }
      return (await res.json()) as RecordsState
    },
  })
}
