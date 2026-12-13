import { ChevronRight, Users } from 'lucide-react'
import { T, useI18n } from '@/lib/i18n'
import { assetOf } from '@/lib/assets'
import { useWallet } from '@/lib/wallet'
import { evenReasonOf, formatCountdown, getPhase, getStatus, parseQuestion, resultTimeOf, userResult, yesPercent, type MarketView } from '@/lib/market'
import { displayTitle } from '@/lib/questionText'
import { formatUsdc } from '@/onchain-money'
import { AssetIcon } from './AssetIcon'
import { BetButtons } from './BetButtons'
import { ChanceRing } from './ChanceRing'

const PHASE_LABEL = {
  open: T('Open'),
  closed: T('Closed'),
  resolving: T('Resolving...'),
  resolved: T('Resolved'),
  refund: T('Refund available'),
} as const

/** What the signed in wallet got from a market, for the small chip on a tile. */
export function ResultChip({ m, now }: { m: MarketView; now: number }) {
  const { t } = useI18n()
  const { address } = useWallet()
  const result = userResult(m, now)
  if (!result || result.kind === 'refund') return null
  // The creator's opening liquidity just comes back, so it gets no chip.
  if (result.kind === 'even' && evenReasonOf(m, address) === 'creator') return null
  const color = result.kind === 'won' ? 'var(--success)' : result.kind === 'lost' ? 'var(--danger)' : 'var(--ink-2)'
  const label = result.kind === 'won' ? t('Won') : result.kind === 'lost' ? t('Lost') : t('Break-even')
  return (
    <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em]" style={{ border: `1px solid ${color}`, color }}>
      {label}
    </span>
  )
}

/**
 * A market as a compact tile: the question, the chance of YES, the two answer buttons while it is open, and the pool.
 * Everything else (rules, evidence, claim, admin) is in the details sheet.
 */
export function MarketTile({
  m,
  now,
  bettors,
  highlight,
  review,
  hiddenByAdmin,
  onOpen,
  onBet,
}: {
  m: MarketView
  now: number
  bettors?: number
  highlight?: boolean
  review?: boolean
  hiddenByAdmin?: boolean
  onOpen: () => void
  onBet: (isYes: boolean) => void
}) {
  const { t, lang } = useI18n()
  const meta = parseQuestion(m.question)
  const asset = assetOf(meta.title, meta.description)
  const phase = getPhase(m, now)
  const status = getStatus(m, now)
  const result = userResult(m, now)
  const pooled = m.totalYes + m.totalNo
  const tint = result?.kind === 'won' ? 'var(--success-border)' : result?.kind === 'lost' ? 'var(--danger-border)' : undefined
  const settled = status === 'resolved' || status === 'proposed'

  return (
    <article
      id={`market-${m.uid}`}
      className="glass flex h-full flex-col rounded-3xl p-4 transition-shadow duration-200 hover:shadow-lg"
      style={{
        borderColor: highlight ? 'var(--accent)' : tint,
        boxShadow: highlight ? '0 0 0 2px var(--accent)' : undefined,
        borderStyle: hiddenByAdmin ? 'dashed' : undefined,
      }}
    >
      <header className="flex items-start gap-3">
        <span className="glass-inner flex size-10 shrink-0 items-center justify-center rounded-2xl" aria-hidden="true">
          {asset ? <AssetIcon id={asset} size={24} /> : <span className="text-sm font-bold" style={{ color: 'var(--subtle)' }}>{meta.category.slice(0, 1)}</span>}
        </span>
        <button type="button" onClick={onOpen} className="min-w-0 flex-1 text-left">
          <h3 className="line-clamp-3 text-balance text-sm font-semibold leading-snug" style={{ color: 'var(--ink)' }} title={meta.title}>
            {displayTitle(meta.title, resultTimeOf(m), lang)}
          </h3>
        </button>
        <ChanceRing percent={yesPercent(m)} />
      </header>

      <div className="mt-4 flex-1">
        {phase === 'open' ? (
          <BetButtons onBet={onBet} />
        ) : (
          <div className="glass-inner flex min-h-11 flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs font-semibold">
            <span style={{ color: phase === 'resolved' ? 'var(--ink)' : 'var(--accent)' }}>
              {t(PHASE_LABEL[phase])}
              {settled && ` · ${m.yesWins ? t('YES') : t('NO')}`}
            </span>
            <span className="flex items-center gap-1.5">
              {review && (
                <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em]" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                  {t('Result under review')}
                </span>
              )}
              <ResultChip m={m} now={now} />
            </span>
          </div>
        )}
      </div>

      <footer className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-xs tabular-nums" style={{ borderColor: 'var(--border)', color: 'var(--subtle)' }}>
        <span className="flex min-w-0 flex-wrap items-center gap-x-3 gap-y-0.5">
          <span className="font-semibold" style={{ color: 'var(--ink-2)' }}>
            {t('{amount} USDC pooled', { amount: formatUsdc(pooled) })}
          </span>
          {bettors !== undefined && bettors > 0 && (
            <span className="inline-flex items-center gap-1">
              <Users className="size-3" aria-hidden="true" /> {bettors}
            </span>
          )}
          {phase === 'open' && <span>{t('Closes in {time}', { time: formatCountdown(Math.max(0, m.closeTime - now)) })}</span>}
          {review && phase === 'open' && <span style={{ color: 'var(--danger)' }}>{t('Result under review')}</span>}
        </span>
        <button type="button" onClick={onOpen} className="inline-flex shrink-0 items-center gap-0.5 font-semibold" style={{ color: 'var(--ink-2)' }} aria-label={t('Details')}>
          {t('Details')} <ChevronRight className="size-3.5" aria-hidden="true" />
        </button>
      </footer>
    </article>
  )
}
