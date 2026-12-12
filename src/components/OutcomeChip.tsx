import { useT } from '@/lib/i18n'
import { outcomeOf } from '@/lib/outcome'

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
