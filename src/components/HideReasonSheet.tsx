import { useState } from 'react'
import { Loader2 } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { REASON_EXPLAIN, REASON_LABELS } from '@/lib/hideReasons'
import { HIDE_REASONS, type HideReason } from '@/lib/hideMessage'
import { Sheet } from './Sheet'

/** The admin picks why a market is hidden or flagged, then signs. A market with bets can only be flagged. */
export function HideReasonSheet({
  uid,
  hasBets,
  busy,
  onClose,
  onConfirm,
}: {
  /** Null keeps the sheet closed. */
  uid: string | null
  hasBets: boolean
  busy: boolean
  onClose: () => void
  onConfirm: (reason: HideReason) => void
}) {
  const { t } = useI18n()
  const [reason, setReason] = useState<HideReason>('duplicate')
  return (
    <Sheet open={uid !== null} title={hasBets ? t('Flag: result under review') : t('Hide market')} onClose={busy ? () => undefined : onClose}>
      <p className="text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
        {hasBets
          ? t('This market has bets, so it cannot be hidden. It stays visible with the label "Result under review".')
          : t('The market leaves the main feed. It is listed under "Hidden by admin" on the Transparency page with the reason.')}
      </p>
      <fieldset className="mt-4 space-y-2">
        <legend className="mb-1 text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('Reason')}
        </legend>
        {HIDE_REASONS.map((r) => (
          <label key={r} className="glass-inner flex min-h-12 cursor-pointer items-center gap-3 rounded-2xl px-4 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
            <input type="radio" name="hide-reason" className="size-4 accent-[var(--accent)]" checked={reason === r} onChange={() => setReason(r)} />
            {t(REASON_LABELS[r])}
          </label>
        ))}
      </fieldset>
      {REASON_EXPLAIN[reason] && (
        <p className="mt-3 text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
          {t(REASON_EXPLAIN[reason])}
        </p>
      )}
      <p className="mt-3 text-xs" style={{ color: 'var(--subtle)' }}>
        {t('You sign a message in your wallet. The reason, the date and your address are saved with it.')}
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => onConfirm(reason)}
        className="btn-primary mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold disabled:opacity-40"
      >
        {busy && <Loader2 className="size-4 animate-spin" />}
        {hasBets ? t('Sign and flag') : t('Sign and hide')}
      </button>
    </Sheet>
  )
}
