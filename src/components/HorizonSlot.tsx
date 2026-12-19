import { ChevronRight } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { getPhase, parseQuestion, resultTimeOf, yesPercent, type MarketView } from '@/lib/market'
import { displayTitle } from '@/lib/questionText'
import { formatUsdc } from '@/onchain-money'
import { BetButtons } from './BetButtons'
import { ChanceRing } from './ChanceRing'
import { MarketStatus } from './MarketStatus'
import { ResultChip } from './MarketTile'
import { ProofButton } from './ProofButton'
import { ClaimedChip, TileClaim } from './TileClaim'

/**
 * One fixed place for a horizon (4h, 8h, 12h or 24h) of a coin: it always shows the newest market of that horizon, and
 * says so when there is none yet. People never have to hunt for the market that is open.
 */
export function HorizonSlot({
  label,
  m,
  now,
  flagged,
  highlight,
  onOpen,
  onChanged,
  onBet,
  onProof,
}: {
  label: string
  m: MarketView | null
  now: number
  flagged: boolean
  highlight: boolean
  onOpen: () => void
  onChanged?: () => void
  onBet: (isYes: boolean) => void
  onProof?: () => void
}) {
  const { t, lang } = useI18n()
  const phase = m ? getPhase(m, now) : null
  return (
    <article
      id={m ? `market-${m.uid}` : undefined}
      className="glass flex h-full flex-col rounded-3xl p-4"
      style={{ borderStyle: m ? undefined : 'dashed', boxShadow: highlight ? '0 0 0 2px var(--accent)' : undefined }}
    >
      <header className="flex items-center justify-between gap-2">
        <span className="display text-2xl font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          {label}
        </span>
        {m && <ChanceRing percent={yesPercent(m)} size={42} label={false} />}
      </header>

      {m ? (
        <>
          <button type="button" onClick={onOpen} className="mt-2 text-left">
            <p className="line-clamp-3 text-xs font-medium leading-snug" style={{ color: 'var(--ink-2)' }} title={parseQuestion(m.question).title}>
              {displayTitle(parseQuestion(m.question).title, resultTimeOf(m), lang)}
            </p>
          </button>
          <div className="mt-3 flex-1">
            <div className="flex min-h-[3.75rem] flex-wrap items-start justify-between gap-2">
              <MarketStatus m={m} now={now} />
              <span className="flex items-center gap-1.5">
                {flagged && (
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                    {t('Result under review')}
                  </span>
                )}
                <ResultChip m={m} now={now} />
                <ClaimedChip m={m} now={now} />
              </span>
            </div>
          </div>
          <div className="mt-3">
            <BetButtons onBet={onBet} disabled={phase !== 'open'} yesPercent={yesPercent(m)} />
            {onChanged && (
              <div className="mt-2">
                <TileClaim m={m} now={now} onChanged={onChanged} />
              </div>
            )}
          </div>
          <footer className="mt-3 flex items-center justify-between gap-2 border-t pt-3 text-xs tabular-nums" style={{ borderColor: 'var(--border)', color: 'var(--subtle)' }}>
            <span className="flex min-h-8 items-center font-semibold" style={{ color: 'var(--ink-2)' }}>
              {t('{amount} USDC pooled', { amount: formatUsdc(m.totalYes + m.totalNo) })}
            </span>
            <span className="flex flex-wrap items-center justify-end gap-2">
              {phase !== 'open' && onProof && <ProofButton onClick={onProof} />}
              <button type="button" onClick={onOpen} className="inline-flex items-center gap-0.5 font-semibold underline-offset-2 hover:underline" style={{ color: 'var(--ink-2)' }}>
                {t('Check the details')} <ChevronRight className="size-3.5" aria-hidden="true" />
              </button>
            </span>
          </footer>
        </>
      ) : (
        <p className="mt-3 flex-1 text-xs leading-snug" style={{ color: 'var(--subtle)' }}>
          {t('No market for this horizon yet')}
        </p>
      )}
    </article>
  )
}
