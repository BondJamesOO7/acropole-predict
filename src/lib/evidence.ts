import { useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import {
  DEFILLAMA_ARC_URL,
  DEFILLAMA_STABLES_API_URL,
  DEFILLAMA_TVL_API_URL,
  coingeckoCoinUrl,
  coingeckoHistoryApiUrl,
  compareLevel,
  fetchArcStablecoinsOn,
  fetchArcTvlOn,
  fetchCpiYoy,
  fetchFedUpper,
  fetchPairPrice,
  fetchStockClose,
  fetchWindowPrices,
  coinIdOf,
  fredSeriesUrl,
  nasdaqHistoryUrl,
  parseRule,
  yahooHistoryUrl,
  type LevelCompare,
  type ParsedRule,
} from './marketData'
import { FRED_CPI_SERIES, FRED_FED_SERIES } from './stocks'
import { checkSources, type SourcePrices } from './priceSources'

/** The numbers behind a result, read from the public source named in the market rule. */
export type EvidenceData =
  | { kind: 'price'; base: string; quote: string; start: number; end: number; startDay: number; endDay: number; yesWins: boolean }
  | { kind: 'price-level'; base: string; day: number; value: number; level: number; yesWins: boolean }
  | { kind: 'arc-tvl' | 'arc-stable'; day: number; value: number; threshold: number; yesWins: boolean }
  | { kind: 'stock'; ticker: string; start: number; end: number; startDay: number; endDay: number; yesWins: boolean }
  | { kind: 'stock-level'; ticker: string; day: number; value: number; level: number; below: boolean; yesWins: boolean }
  | { kind: 'cpi'; month: number; value: number; threshold: number; below: boolean; yesWins: boolean }
  | { kind: 'fomc'; day: number; value: number; level: number; compare: LevelCompare; yesWins: boolean }
  | {
      kind: 'price-window'
      base: string
      quote: string
      hours: number
      reference: number
      refTime: number
      resultTime: number
      refCoingecko: number | null
      refLlama: number | null
      prices: SourcePrices
      average: number | null
      spread: number | null
      /** The two sources differ by more than 0.5%, so no result is set automatically. */
      disagree: boolean
      yesWins: boolean
    }
  | { kind: 'stock-open'; ticker: string; day: number; open: number; close: number; yesWins: boolean }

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
  if (rule.kind === 'stock') {
    const [start, end] = await Promise.all([fetchStockClose(rule.ticker, rule.startDay), fetchStockClose(rule.ticker, rule.endDay)])
    if (start === null || end === null) return null
    return { kind: 'stock', ticker: rule.ticker, start, end, startDay: rule.startDay, endDay: rule.endDay, yesWins: end > start }
  }
  if (rule.kind === 'stock-level') {
    const value = await fetchStockClose(rule.ticker, rule.day)
    if (value === null) return null
    return { kind: 'stock-level', ticker: rule.ticker, day: rule.day, value, level: rule.level, below: rule.below, yesWins: compareLevel(value, rule.level, rule.below ? 'below' : 'above') }
  }
  if (rule.kind === 'cpi') {
    const value = await fetchCpiYoy(rule.month)
    if (value === null) return null
    return { kind: 'cpi', month: rule.month, value, threshold: rule.threshold, below: rule.below, yesWins: compareLevel(value, rule.threshold, rule.below ? 'below' : 'above') }
  }
  if (rule.kind === 'fomc') {
    const value = await fetchFedUpper(rule.day)
    if (value === null) return null
    return { kind: 'fomc', day: rule.day, value, level: rule.level, compare: rule.compare, yesWins: compareLevel(value, rule.level, rule.compare) }
  }
  if (rule.kind === 'price-window') {
    const baseId = coinIdOf(rule.base)
    const quoteId = rule.quote === 'USD' ? null : coinIdOf(rule.quote)
    if (!baseId || (rule.quote !== 'USD' && !quoteId)) return null
    const prices = await fetchWindowPrices(baseId, quoteId, rule.resultTime)
    if (!prices || (prices.coingecko === null && prices.llama === null)) return null
    const check = checkSources(prices, rule.quote === 'USD' ? 2 : 6)
    // With only one source there is nothing to cross-check, so nothing is shown as a result yet.
    if (!check.ok && check.reason === 'missing') return null
    return {
      kind: 'price-window',
      base: rule.base,
      quote: rule.quote,
      hours: rule.hours,
      reference: rule.reference,
      refTime: rule.refTime,
      resultTime: rule.resultTime,
      refCoingecko: rule.refCoingecko,
      refLlama: rule.refLlama,
      prices,
      average: check.ok ? check.average : null,
      spread: check.spread,
      disagree: !check.ok,
      yesWins: check.ok ? check.average > rule.reference : false,
    }
  }
  if (rule.kind === 'stock-open') {
    const close = await fetchStockClose(rule.ticker, rule.day)
    if (close === null) return null
    return { kind: 'stock-open', ticker: rule.ticker, day: rule.day, open: rule.reference, close, yesWins: close > rule.reference }
  }
  const value = rule.kind === 'arc-tvl' ? await fetchArcTvlOn(rule.day) : await fetchArcStablecoinsOn(rule.day)
  if (value === null) return null
  return { kind: rule.kind, day: rule.day, value, threshold: rule.threshold, yesWins: value > rule.threshold }
}

export interface EvidenceLink {
  key: 'coingecko' | 'defillama' | 'yahoo' | 'nasdaq' | 'fred' | 'raw'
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
  if (rule.kind === 'price-window') {
    const page = coingeckoCoinUrl(rule.base)
    return [...(page ? [{ key: 'coingecko' as const, url: page }] : []), { key: 'defillama' as const, url: 'https://defillama.com/' }]
  }
  if (rule.kind === 'stock' || rule.kind === 'stock-level' || rule.kind === 'stock-open') {
    return [
      { key: 'yahoo', url: yahooHistoryUrl(rule.ticker) },
      { key: 'nasdaq', url: nasdaqHistoryUrl(rule.ticker) },
    ]
  }
  if (rule.kind === 'cpi' || rule.kind === 'fomc') {
    return [{ key: 'fred', url: fredSeriesUrl(rule.kind === 'cpi' ? FRED_CPI_SERIES : FRED_FED_SERIES) }]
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
