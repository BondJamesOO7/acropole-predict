import { T } from './i18n'
import type { HideReason } from './hideMessage'

export const REASON_LABELS: Record<HideReason, string> = {
  duplicate: T('Duplicate'),
  'wrong-result': T('Wrong result'),
  'earlier-rule': T('Created under an earlier rule'),
  'imprecise-reference': T('Imprecise reference price'),
  other: T('Other'),
}

/** A sentence for the reasons that need more than a label, so the page explains why without anyone asking. */
export const REASON_EXPLAIN: Partial<Record<HideReason, string>> = {
  'imprecise-reference': T(
    'The reference price of this market came from a source that rounded it to whole dollars (a bug that is now fixed), and betting closed 30 minutes after creation under an earlier rule. The market stays on the blockchain and is still resolved and paid as usual.',
  ),
  'earlier-rule': T(
    'Betting closed 30 minutes after this market was created, long before its result time. Markets created now keep betting open until 2 hours before the result. This market stays on the blockchain and is still resolved and paid as usual.',
  ),
}
