import { useT } from '@/lib/i18n'
import type { MarketStatus } from '@/lib/market'

interface OutcomeInput {
  status: MarketStatus
  /** The side of the bet. */
  isYes: boolean
  /** Result from the contract (proposed or final). */
  yesWins: boolean
  /** What the public source says, once it is known. */
  sourceYesWins?: boolean
}

/** What happened to one side of a bet, for the person who made it. Null when there is nothing to say yet. */
export function outcomeOf({ status, isYes, yesWins, sourceYesWins }: OutcomeInput): 'won' | 'lost' | 'refunded' | 'likely-won' | 'likely-lost' | null {
  if (status === 'refund') return 'refunded'
  if (status === 'resolved') return yesWins === isYes ? 'won' : 'lost'
  if (status === 'proposed') return yesWins === isYes ? 'likely-won' : 'likely-lost'
  if (status === 'awaiting' && sourceYesWins !== undefined) return sourceYesWins === isYes ? 'likely-won' : 'likely-lost'
  return null
}

export function OutcomeChip({ outcome }: { outcome: NonNullable<ReturnType<typeof outcomeOf>> }) {
  const t = useT()
  const good = outcome === 'won' || outcome === 'likely-won'
  const neutral = outcome === 'refunded'
  const label =
    outcome === 'won'
      ? t('Won')
      : outcome === 'lost'
        ? t('Lost')
        : outcome === 'refunded'
          ? t('Refunded')
          : outcome === 'likely-won'
            ? t('Likely won')
            : t('Likely lost')
  const provisional = outcome === 'likely-won' || outcome === 'likely-lost'
  return (
    <span
      title={provisional ? t('Based on the source data. The final result is set onchain.') : undefined}
      className="rounded-full px-2 py-0.5 text-[11px] font-bold uppercase tracking-[0.06em]"
      style={{
        background: neutral ? 'var(--surface-strong)' : good ? 'var(--success-bg)' : 'var(--danger-bg)',
        color: neutral ? 'var(--ink-2)' : good ? 'var(--success)' : 'var(--danger)',
        border: `1px solid ${neutral ? 'var(--border)' : good ? 'var(--success-border)' : 'var(--danger-border)'}`,
      }}
    >
      {label}
    </span>
  )
}
