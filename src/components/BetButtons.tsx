import { useT } from '@/lib/i18n'

/** The two big answer buttons of a market that is open for bets. */
export function BetButtons({
  onBet,
  size = 'md',
  disabled = false,
  yesPercent = null,
}: {
  onBet: (isYes: boolean) => void
  size?: 'sm' | 'md'
  disabled?: boolean
  /** Share of the pool on YES, shown on both buttons. Null when nobody has bet. */
  yesPercent?: number | null
}) {
  const t = useT()
  const h = size === 'sm' ? 'min-h-9 px-3 text-xs' : 'min-h-11 text-sm'
  return (
    <div className={`grid gap-2 ${size === 'sm' ? 'grid-flow-col auto-cols-fr' : 'grid-cols-2'}`}>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onBet(true)}
        className={`${h} rounded-xl font-bold uppercase tracking-[0.04em] transition-all duration-150 active:scale-95 disabled:opacity-40`}
        style={{ background: 'var(--success-bg)', border: '1px solid var(--success-border)', color: 'var(--success)' }}
      >
        {t('YES')}
        {yesPercent !== null && <span className="ml-1.5 font-semibold tabular-nums opacity-80">{Math.round(yesPercent)}%</span>}
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={() => onBet(false)}
        className={`${h} rounded-xl font-bold uppercase tracking-[0.04em] transition-all duration-150 active:scale-95 disabled:opacity-40`}
        style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger)' }}
      >
        {t('NO')}
        {yesPercent !== null && <span className="ml-1.5 font-semibold tabular-nums opacity-80">{Math.round(100 - yesPercent)}%</span>}
      </button>
    </div>
  )
}
