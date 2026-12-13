import { parseQuestion, type MarketView } from './market'
import { evidenceText, parseRule } from './marketData'
import type { HideReason } from './hideMessage'

/** The gap betting must leave before the result now (the contract minimum), and a little slack for clock rounding. */
const EARLY_SECONDS = 2 * 3600 + 300

/**
 * What is wrong with a market, as a reason an admin can hide it with, or null when it is fine.
 * - A batch market whose betting closed more than 2 hours before the result was made under the earlier 30 minute rule.
 * - A BTC reference price with no cents came from a source that rounded to whole dollars (a bug that is fixed).
 */
export function problemOf(m: MarketView): HideReason | null {
  const meta = parseQuestion(m.question)
  const resultTime = m.resultTime ?? meta.resultTime
  if (!resultTime) return null
  const rule = parseRule(evidenceText(meta.title, meta.description, resultTime, m.closeTime))
  if (!rule) return null
  const early = m.closeTime < resultTime - EARLY_SECONDS
  if (rule.kind === 'price-window') {
    if (rule.quote === 'USD' && rule.refCoingecko !== null && rule.refCoingecko >= 10000 && Number.isInteger(rule.refCoingecko)) return 'imprecise-reference'
    if (early) return 'earlier-rule'
  }
  if (rule.kind === 'stock-open' && early) return 'earlier-rule'
  return null
}
