import { T } from './i18n'
import type { HideReason } from './hideMessage'

export const REASON_LABELS: Record<HideReason, string> = {
  duplicate: T('Duplicate'),
  'wrong-result': T('Wrong result'),
  'earlier-rule': T('Created under an earlier rule'),
  other: T('Other'),
}

/** A sentence for the reasons that need more than a label, so the page explains why without anyone asking. */
export const REASON_EXPLAIN: Partial<Record<HideReason, string>> = {
  'earlier-rule': T(
    'Betting closed 30 minutes after this market was created, long before its result time. Markets created now keep betting open until 2 hours before the result. This market stays on the blockchain and is still resolved and paid as usual.',
  ),
}
