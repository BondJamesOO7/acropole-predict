import { useI18n } from '@/lib/i18n'
import { formatCountdown, getPhase, resultTimeOf, type MarketView } from '@/lib/market'

/**
 * Where a market is in its life, in words nobody can mistake, plus the two clocks that matter:
 * "Betting open" (bets are accepted, with the time left to bet and to the result), "Betting closed" (no more bets, waiting
 * for the result), "Resolving..." (the result time was reached), and "Resolved" (with the answer).
 */
export function MarketStatus({ m, now, compact = false }: { m: MarketView; now: number; compact?: boolean }) {
  const { t } = useI18n()
  const phase = getPhase(m, now)
  const resultTime = resultTimeOf(m)
  const settled = m.resolved || m.proposed
  const style: Record<typeof phase, { label: string; color: string }> = {
    open: { label: t('Betting open'), color: 'var(--success)' },
    closed: { label: t('Betting closed'), color: 'var(--accent)' },
    resolving: { label: t('Resolving...'), color: 'var(--accent)' },
    resolved: { label: settled ? `${t('Resolved')} · ${m.yesWins ? t('YES') : t('NO')}` : t('Resolved'), color: 'var(--ink-2)' },
    refund: { label: t('Refund available'), color: 'var(--accent)' },
  }
  const lines: string[] = []
  if (phase === 'open') {
    lines.push(t('Betting ends in {time}', { time: formatCountdown(Math.max(0, m.closeTime - now)) }))
    lines.push(t('Result in {time}', { time: formatCountdown(Math.max(0, resultTime - now)) }))
  } else if (phase === 'closed') {
    lines.push(t('Result in {time}', { time: formatCountdown(Math.max(0, resultTime - now)) }))
  } else if (phase === 'resolving') {
    lines.push(t('Result time reached'))
  }
  const s = style[phase]
  return (
    <div className={compact ? 'text-right' : ''}>
      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.08em]" style={{ color: s.color }}>
        <span className={`inline-block size-2 rounded-full ${phase === 'resolving' ? 'animate-pulse' : ''}`} style={{ background: s.color }} aria-hidden="true" />
        {s.label}
      </span>
      {lines.map((line) => (
        <p key={line} className="mt-0.5 text-xs font-semibold tabular-nums" style={{ color: 'var(--ink-2)' }}>
          {line}
        </p>
      ))}
      {!compact && phase === 'closed' && (
        <p className="mt-0.5 text-[11px] leading-snug" style={{ color: 'var(--subtle)' }}>
          {t('No more bets can be placed. The result comes at the result time.')}
        </p>
      )}
    </div>
  )
}
