import { T } from './i18n'
import type { HideReason } from './hideMessage'

export const REASON_LABELS: Record<HideReason, string> = {
  duplicate: T('Duplicate'),
  'wrong-result': T('Wrong result'),
  other: T('Other'),
}
