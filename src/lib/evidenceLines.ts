import type { EvidenceData } from './evidence'
import { formatCompactUsd, formatUsdPrice, type ParsedRule } from './marketData'
import type { tr } from './i18n'

type Translate = typeof tr

/** Name of the public source a rule is read from. Proper names, so not translated. */
export function sourceName(rule: ParsedRule): string {
  if (rule.kind === 'price' || rule.kind === 'price-level') return 'CoinGecko'
  if (rule.kind === 'stock' || rule.kind === 'stock-level') return 'Yahoo Finance'
  if (rule.kind === 'cpi' || rule.kind === 'fomc') return 'FRED'
  return 'DefiLlama'
}

export function priceText(value: number, quote: string): string {
  return quote === 'USD' ? formatUsdPrice(value) : `${value.toFixed(6)} ${quote}`
}

const compareWord = (t: Translate, below: boolean) => (below ? t('below') : t('above'))

/** The numbers behind a result, one per line, in the reader's language. `day` formats a unix time as a date. */
export function evidenceLines(d: EvidenceData, t: Translate, day: (unix: number) => string): string[] {
  switch (d.kind) {
    case 'price': {
      const change = ((d.end - d.start) / d.start) * 100
      return [
        t('Price at the start ({date}): {value}', { date: day(d.startDay), value: priceText(d.start, d.quote) }),
        t('Price at the end ({date}): {value}', { date: day(d.endDay), value: priceText(d.end, d.quote) }),
        t('Change: {value}%', { value: change.toFixed(2) }),
      ]
    }
    case 'price-level':
      return [
        t('Price at the end ({date}): {value}', { date: day(d.day), value: priceText(d.value, 'USD') }),
        t('Limit in the market: {value}', { value: formatUsdPrice(d.level) }),
      ]
    case 'stock': {
      const change = ((d.end - d.start) / d.start) * 100
      return [
        t('Close at the start ({date}): {value}', { date: day(d.startDay), value: formatUsdPrice(d.start) }),
        t('Close at the end ({date}): {value}', { date: day(d.endDay), value: formatUsdPrice(d.end) }),
        t('Change: {value}%', { value: change.toFixed(2) }),
      ]
    }
    case 'stock-level':
      return [
        t('Close on {date}: {value}', { date: day(d.day), value: formatUsdPrice(d.value) }),
        t('Limit in the market: {value}', { value: formatUsdPrice(d.level) }),
      ]
    case 'cpi':
      return [
        t('US CPI inflation, year over year: {value}%', { value: d.value.toFixed(1) }),
        t('Limit in the market: {value}', { value: `${compareWord(t, d.below)} ${d.threshold.toFixed(1)}%` }),
      ]
    case 'fomc':
      return [
        t('Fed funds target, upper limit on {date}: {value}%', { date: day(d.day), value: d.value.toFixed(2) }),
        t('Limit in the market: {value}', { value: `${d.compare === 'at' ? t('at') : compareWord(t, d.compare === 'below')} ${d.level.toFixed(2)}%` }),
      ]
    default:
      return [
        d.kind === 'arc-tvl'
          ? t('Arc TVL at that time: {value}', { value: formatCompactUsd(d.value) })
          : t('Stablecoins on Arc at that time: {value}', { value: formatCompactUsd(d.value) }),
        t('Limit in the market: {value}', { value: formatCompactUsd(d.threshold) }),
      ]
  }
}

/** One short value and the unix time it refers to, for the closing note under a market card. */
export function closingValue(d: EvidenceData, t: Translate): { value: string; when: number } {
  switch (d.kind) {
    case 'price':
      return { value: `${d.base}/${d.quote} ${priceText(d.end, d.quote)}`, when: d.endDay }
    case 'price-level':
      return { value: `${d.base}/USD ${priceText(d.value, 'USD')}`, when: d.day }
    case 'stock':
      return { value: `${d.ticker} ${formatUsdPrice(d.end)}`, when: d.endDay }
    case 'stock-level':
      return { value: `${d.ticker} ${formatUsdPrice(d.value)}`, when: d.day }
    case 'cpi':
      return { value: `${t('US CPI')} ${d.value.toFixed(1)}%`, when: d.month }
    case 'fomc':
      return { value: `${t('Fed funds upper limit')} ${d.value.toFixed(2)}%`, when: d.day }
    default:
      return { value: `${d.kind === 'arc-tvl' ? t('Arc TVL') : t('Arc stablecoins')} ${formatCompactUsd(d.value)}`, when: d.day }
  }
}
