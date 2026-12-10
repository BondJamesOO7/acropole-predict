import { T, localeTag, tr, type Lang } from './i18n'
import { localizeUtcTimes } from './timeFormat'

/**
 * Market questions are written in English and stored that way onchain. Most of them follow a few fixed shapes
 * (the ones the templates create), so they can be shown in the reader's own language by filling a translated
 * sentence with the same asset, dates and numbers. A question that does not follow a known shape stays as written.
 */

const DATE = String.raw`([A-Z][a-z]{2} \d{1,2}(?:, \d{4})?)`
const ASSET = String.raw`([A-Z]{2,6})(?: \(([A-Za-z]+)\))?`
const LEVEL = String.raw`(\$[\d,]+(?:\.\d+)?[kKmM]?|[\d,]+[kK])`

interface Shape {
  re: RegExp
  key: string
  /** Names of the captured groups, in order. A name starting with "asset" takes two groups (ticker and note). */
  vars: string[]
}

const TITLE_SHAPES: Shape[] = [
  { re: /^Will ([A-Z]{2,6}(?:\/[A-Z]{2,6})?) be higher at (\d{2}:\d{2} UTC) than its price of (.+) at (\d{2}:\d{2} UTC)\?$/, key: T('Will {pair} be higher at {time} than its price of {ref} at {start}?'), vars: ['pair', 'time', 'ref', 'start'] },
  { re: /^Will ([A-Z]{2,6}) close higher today than its open of (\$[\d,]+\.\d{2})\?$/, key: T('Will {ticker} close higher today than its open of {ref}?'), vars: ['ticker', 'ref'] },
  { re: new RegExp(`^Will ${ASSET} close higher on ${DATE} than its ${DATE} close of (.+)\\?$`), key: T('Will {asset} close higher on {end} than its {start} close of {ref}?'), vars: ['asset', 'end', 'start', 'ref'] },
  { re: new RegExp(`^Will ${ASSET} close higher on ${DATE} than on ${DATE}\\?$`), key: T('Will {asset} close higher on {end} than on {start}?'), vars: ['asset', 'end', 'start'] },
  { re: new RegExp(`^Will ${ASSET} close above ${LEVEL} on ${DATE} at 00:00 UTC\\?$`), key: T('Will {asset} close above {level} on {end} at 00:00 UTC?'), vars: ['asset', 'level', 'end'] },
  { re: new RegExp(`^Will ${ASSET} be above ${LEVEL} at 00:00 UTC on ${DATE}\\?$`), key: T('Will {asset} be above {level} at 00:00 UTC on {end}?'), vars: ['asset', 'level', 'end'] },
  { re: new RegExp(`^Will ${ASSET} close above ${LEVEL} today\\?$`), key: T('Will {asset} close above {level} today?'), vars: ['asset', 'level'] },
  { re: new RegExp(`^Will ETH outperform BTC between ${DATE} and ${DATE}\\?$`), key: T('Will ETH outperform BTC between {start} and {end}?'), vars: ['start', 'end'] },
  { re: new RegExp(`^Will Arc chain TVL be above (\\$[\\d,]+M?) on ${DATE} \\(DefiLlama\\)\\?$`), key: T('Will Arc chain TVL be above {level} on {end} (DefiLlama)?'), vars: ['level', 'end'] },
  { re: new RegExp(`^Will stablecoins on Arc be above (\\$[\\d,]+M?) on ${DATE} \\(DefiLlama\\)\\?$`), key: T('Will stablecoins on Arc be above {level} on {end} (DefiLlama)?'), vars: ['level', 'end'] },
  { re: new RegExp(`^Will Arc Testnet pass (\\d+) million total transactions by ${DATE} at 00:00 UTC\\?$`), key: T('Will Arc Testnet pass {n} million total transactions by {end} at 00:00 UTC?'), vars: ['n', 'end'] },
]

const RULE_SHAPES: Shape[] = [
  { re: new RegExp(`([A-Z]{2,6}) official Nasdaq closing price on ${DATE} is higher than on ${DATE} \\(reference: ([^)]+)\\)\\.`), key: T('{ticker} official Nasdaq closing price on {end} is higher than on {start} (reference: {ref}).'), vars: ['ticker', 'end', 'start', 'ref'] },
  { re: new RegExp(`([A-Z]{2,6}/[A-Z]{2,6}) price on CoinGecko at 00:00 UTC on ${DATE} is higher than at 00:00 UTC on ${DATE} \\(reference: ([^)]+)\\)\\.`), key: T('{pair} price on CoinGecko at 00:00 UTC on {end} is higher than at 00:00 UTC on {start} (reference: {ref}).'), vars: ['pair', 'end', 'start', 'ref'] },
  { re: new RegExp(`([A-Z]{2,6}/[A-Z]{2,6}) price on CoinGecko at 00:00 UTC on ${DATE} is higher than at 00:00 UTC on ${DATE}\\.`), key: T('{pair} price on CoinGecko at 00:00 UTC on {end} is higher than at 00:00 UTC on {start}.'), vars: ['pair', 'end', 'start'] },
  { re: new RegExp(`([A-Z]{2,6}/[A-Z]{2,6}) price on CoinGecko at 00:00 UTC on ${DATE} is above ${LEVEL}\\.`), key: T('{pair} price on CoinGecko at 00:00 UTC on {end} is above {level}.'), vars: ['pair', 'end', 'level'] },
  { re: new RegExp(`Arc chain TVL on DefiLlama at 00:00 UTC on ${DATE} is above (\\$[\\d,]+)\\.`), key: T('Arc chain TVL on DefiLlama at 00:00 UTC on {end} is above {level}.'), vars: ['end', 'level'] },
  { re: new RegExp(`Stablecoins on Arc on DefiLlama at 00:00 UTC on ${DATE} are above (\\$[\\d,]+)\\.`), key: T('Stablecoins on Arc on DefiLlama at 00:00 UTC on {end} are above {level}.'), vars: ['end', 'level'] },
]

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']

/** "Dec 4, 2026" becomes the reader's date style. Without a year, only month and day are shown. */
function localDate(text: string, lang: Lang): string {
  const m = /^([A-Z][a-z]{2}) (\d{1,2})(?:, (\d{4}))?$/.exec(text)
  if (!m) return text
  const month = MONTHS.indexOf(m[1])
  if (month < 0) return text
  const year = m[3] ? Number(m[3]) : 2000
  const date = new Date(Date.UTC(year, month, Number(m[2])))
  const format = m[3]
    ? new Intl.DateTimeFormat(localeTag(lang), { dateStyle: 'medium', timeZone: 'UTC' })
    : new Intl.DateTimeFormat(localeTag(lang), { month: 'short', day: 'numeric', timeZone: 'UTC' })
  return format.format(date)
}

function assetText(ticker: string, note: string | undefined): string {
  if (!note) return ticker
  return `${ticker} (${note === 'Gold' ? tr('Gold') : note})`
}

function fill(shape: Shape, groups: (string | undefined)[], lang: Lang): string {
  const values: Record<string, string> = {}
  let index = 0
  for (const name of shape.vars) {
    if (name === 'asset') {
      values.asset = assetText(groups[index] ?? '', groups[index + 1])
      index += 2
      continue
    }
    const raw = groups[index++] ?? ''
    values[name] = name === 'end' || name === 'start' ? localDate(raw, lang) : raw
  }
  return tr(shape.key, values)
}

/** The question in the reader's language, or the original text when it has no known shape. */
export function localizeTitle(title: string, lang: Lang): string {
  if (lang === 'en') return title
  for (const shape of TITLE_SHAPES) {
    const match = shape.re.exec(title)
    if (match) return fill(shape, match.slice(1), lang)
  }
  return title
}

/** Replaces the rule sentences inside a description. Anything else written there stays as it was. */
export function localizeDescription(description: string, lang: Lang): string {
  if (lang === 'en') return description
  let result = description
  for (const shape of RULE_SHAPES) {
    result = result.replace(shape.re, (...args) => {
      const groups = args.slice(1, 1 + shape.vars.length) as string[]
      return fill(shape, groups, lang)
    })
  }
  return result
}

/** The question as shown on screen: in the reader's language, with the local time next to every UTC time. */
export function displayTitle(title: string, resultTime: number | null, lang: Lang): string {
  const text = localizeTitle(title, lang)
  return resultTime === null ? text : localizeUtcTimes(text, resultTime, lang)
}

/** The rule text as shown on screen: no machine tags, local time next to every UTC time. */
export function displayDescription(description: string, resultTime: number | null, lang: Lang): string {
  const text = localizeDescription(description, lang).replace(/ \[t=\d+\]/g, '')
  return resultTime === null ? text : localizeUtcTimes(text, resultTime, lang)
}
