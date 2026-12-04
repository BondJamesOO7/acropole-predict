import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  DEFILLAMA_ARC_URL,
  DEFILLAMA_STABLES_API_URL,
  DEFILLAMA_TVL_API_URL,
  coingeckoCoinUrl,
  coingeckoHistoryApiUrl,
  fetchArcStablecoinsOn,
  fetchArcTvlOn,
  fetchPairPrice,
  parseRule,
  type ParsedRule,
} from './marketData'

/** The numbers behind a result, read from the public source named in the market rule. */
export type EvidenceData =
  | { kind: 'price'; base: string; quote: string; start: number; end: number; startDay: number; endDay: number; yesWins: boolean }
  | { kind: 'price-level'; base: string; day: number; value: number; level: number; yesWins: boolean }
  | { kind: 'arc-tvl' | 'arc-stable'; day: number; value: number; threshold: number; yesWins: boolean }

export async function loadEvidence(rule: ParsedRule): Promise<EvidenceData | null> {
  if (rule.kind === 'price') {
    const [start, end] = await Promise.all([
      fetchPairPrice(rule.base, rule.quote, rule.startDay),
      fetchPairPrice(rule.base, rule.quote, rule.endDay),
    ])
    if (start === null || end === null) return null
    return { kind: 'price', base: rule.base, quote: rule.quote, start, end, startDay: rule.startDay, endDay: rule.endDay, yesWins: end > start }
  }
  if (rule.kind === 'price-level') {
    const value = await fetchPairPrice(rule.base, 'USD', rule.day)
    if (value === null) return null
    return { kind: 'price-level', base: rule.base, day: rule.day, value, level: rule.level, yesWins: rule.below ? value < rule.level : value > rule.level }
  }
  const value = rule.kind === 'arc-tvl' ? await fetchArcTvlOn(rule.day) : await fetchArcStablecoinsOn(rule.day)
  if (value === null) return null
  return { kind: rule.kind, day: rule.day, value, threshold: rule.threshold, yesWins: value > rule.threshold }
}

export interface EvidenceLink {
  key: 'coingecko' | 'defillama' | 'raw'
  url: string
}

export function evidenceLinks(rule: ParsedRule): EvidenceLink[] {
  if (rule.kind === 'price' || rule.kind === 'price-level') {
    const links: EvidenceLink[] = []
    const page = coingeckoCoinUrl(rule.base)
    if (page) links.push({ key: 'coingecko', url: page })
    const raw = coingeckoHistoryApiUrl(rule.base, rule.kind === 'price' ? rule.endDay : rule.day)
    if (raw) links.push({ key: 'raw', url: raw })
    return links
  }
  return [
    { key: 'defillama', url: DEFILLAMA_ARC_URL },
    { key: 'raw', url: rule.kind === 'arc-tvl' ? DEFILLAMA_TVL_API_URL : DEFILLAMA_STABLES_API_URL },
  ]
}

/**
 * Reads the evidence for a market once its result time has passed. Past prices never change, so a found result
 * is kept; while the source has no data yet it tries again every minute.
 */
export function useEvidence(description: string, ready: boolean) {
  const rule = useMemo(() => parseRule(description), [description])
  const query = useQuery<EvidenceData>({
    queryKey: ['evidence', description],
    enabled: !!rule && ready,
    retry: false,
    staleTime: Infinity,
    refetchInterval: (q) => (q.state.data ? false : 60_000),
    queryFn: async () => {
      const data = rule ? await loadEvidence(rule) : null
      if (!data) throw new Error('Source data not available yet')
      return data
    },
  })
  return { rule, ...query }
}
