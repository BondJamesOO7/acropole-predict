import type { EvidenceData } from './evidence'
import { formatCompactUsd, formatUsdPrice, type ParsedRule } from './marketData'
import { formatRatio6, formatUsd2 } from './priceSources'
import type { tr } from './i18n'

type Translate = typeof tr

/** Name of the public source a rule is read from. Proper names, so not translated. */
export function sourceName(rule: ParsedRule): string {
  if (rule.kind === 'price-window') return 'CoinGecko + DefiLlama'
  if (rule.kind === 'price' || rule.kind === 'price-level') return 'CoinGecko'
  if (rule.kind === 'stock' || rule.kind === 'stock-level' || rule.kind === 'stock-open') return 'Yahoo Finance'
  if (rule.kind === 'cpi' || rule.kind === 'fomc') return 'FRED'
  return 'DefiLlama'
}

export function priceText(value: number, quote: string): string {
  return quote === 'USD' ? formatUsdPrice(value) : `${value.toFixed(6)} ${quote}`
}

const compareWord = (t: Translate, below: boolean) => (below ? t('below') : t('above'))

/** The numbers behind a result, one per line, in the reader's language. `day` formats a unix time as a date. */
export function evidenceLines(d: EvidenceData, t: Translate, day: (unix: number) => string, time: (unix: number) => string = day): string[] {
  switch (d.kind) {
    case 'price-window': {
      const money = (v: number) => (d.quote === 'USD' ? formatUsd2(v) : formatRatio6(v, d.quote))
      const lines = [t('Reference price ({time}): {value}', { time: time(d.refTime), value: money(d.reference) })]
      if (d.prices.coingecko !== null) lines.push(t('CoinGecko ({time}): {value}', { time: time(d.prices.coingeckoAt ?? d.resultTime), value: money(d.prices.coingecko) }))
      if (d.prices.llama !== null) lines.push(t('DefiLlama ({time}): {value}', { time: time(d.prices.llamaAt ?? d.resultTime), value: money(d.prices.llama) }))
      if (d.average !== null) lines.push(t('Average of both sources: {value}', { value: money(d.average) }))
      if (d.spread !== null) lines.push(t('Difference between the two sources: {value}%', { value: (d.spread * 100).toFixed(2) }))
      if (d.disagree) lines.push(t('The sources differ by more than 0.5%. No result is set and everyone is refunded after 3 days.'))
      return lines
    }
    case 'stock-open': {
      const change = ((d.close - d.open) / d.open) * 100
      return [
        t('Opening price ({date}): {value}', { date: day(d.day), value: formatUsd2(d.open) }),
        t('Closing price ({date}): {value}', { date: day(d.day), value: formatUsd2(d.close) }),
        t('Change: {value}%', { value: change.toFixed(2) }),
      ]
    }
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
    case 'price-window':
      return { value: `${d.base}/${d.quote} ${d.average === null ? '-' : d.quote === 'USD' ? formatUsd2(d.average) : formatRatio6(d.average, d.quote)}`, when: d.resultTime }
    case 'stock-open':
      return { value: `${d.ticker} ${formatUsd2(d.close)}`, when: d.day }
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

/** What happens when the compared values are exactly equal. The contract only stores YES or NO, so this is the market rule. */
export function tieNote(rule: ParsedRule | null, t: Translate): string {
  if (!rule) return t('Tie: the person who sets the result decides, following the market rule.')
  if (rule.kind === 'fomc' && rule.compare === 'at') return t('Tie: YES only if the rate is exactly equal. Otherwise NO wins.')
  return t('Tie: if the values are exactly equal, NO wins.')
}
