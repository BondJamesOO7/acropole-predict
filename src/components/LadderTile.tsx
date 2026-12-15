import { Layers } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { getPhase, yesPercent, type MarketView } from '@/lib/market'
import { formatRatio6, formatUsd2 } from '@/lib/priceSources'
import { formatUtcLocal } from '@/lib/timeFormat'
import { formatUsdc } from '@/onchain-money'
import { AssetIcon } from './AssetIcon'
import { BetButtons } from './BetButtons'
import { ChanceRing } from './ChanceRing'
import { MarketStatus } from './MarketStatus'
import { ResultChip } from './MarketTile'
import { ProofButton } from './ProofButton'
import { TileClaim } from './TileClaim'
import type { AssetId } from '@/lib/assets'

/** The horizons (4h, 8h, 12h, 24h) of one coin from one batch in one tile, under their shared reference price. */
export function LadderTile({
  pair,
  asset,
  refTime,
  reference,
  quote,
  items,
  hours,
  now,
  highlightUid,
  flagged,
  onOpen,
  onChanged,
  onBet,
  onProof,
}: {
  pair: string
  asset: AssetId | null
  refTime: number
  reference: number
  quote: string
  items: MarketView[]
  /** Hours of each item, in the same order. */
  hours: number[]
  now: number
  highlightUid: string | null
  flagged: (m: MarketView) => boolean
  onOpen: (m: MarketView) => void
  onChanged?: () => void
  onBet: (m: MarketView, isYes: boolean) => void
  onProof?: (m: MarketView) => void
}) {
  const { t, lang } = useI18n()
  const pooled = items.reduce((sum, m) => sum + m.totalYes + m.totalNo, 0n)
  return (
    <article className="glass flex h-full flex-col rounded-3xl p-4" aria-label={t('{pair} ladder', { pair })}>
      <header className="flex items-start gap-3">
        <span className="glass-inner flex size-12 shrink-0 items-center justify-center rounded-full" aria-hidden="true">
          {asset ? <AssetIcon id={asset} size={34} /> : <Layers className="size-5" style={{ color: 'var(--accent)' }} />}
        </span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold leading-snug" style={{ color: 'var(--ink)' }}>
            {t('{pair} ladder', { pair })}
          </h3>
          <p className="mt-0.5 text-xs tabular-nums" style={{ color: 'var(--ink-2)' }}>
            {t('Shared reference {price}', { price: quote === 'USD' ? formatUsd2(reference) : formatRatio6(reference, quote) })}
          </p>
          <p className="text-[11px] tabular-nums" style={{ color: 'var(--subtle)' }}>
            {formatUtcLocal(refTime, lang)}
          </p>
        </div>
      </header>

      <ul className="mt-3 flex-1 space-y-2">
        {items.map((m, i) => {
          const phase = getPhase(m, now)
          return (
            <li
              key={m.uid}
              id={`market-${m.uid}`}
              className="glass-inner rounded-2xl p-2.5"
              style={highlightUid === m.uid ? { boxShadow: '0 0 0 2px var(--accent)' } : undefined}
            >
              <div className="flex items-center gap-2.5">
                <button type="button" onClick={() => onOpen(m)} className="flex min-h-11 shrink-0 items-center gap-2 text-left" aria-label={`${hours[i]}h`}>
                  <span className="w-9 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
                    {hours[i]}h
                  </span>
                  <ChanceRing percent={yesPercent(m)} size={34} label={false} />
                </button>
                <button type="button" onClick={() => onOpen(m)} className="min-w-0 flex-1 text-right">
                  <MarketStatus m={m} now={now} compact />
                </button>
              </div>
              {flagged(m) && (
                <div className="mt-1.5 flex items-center justify-end gap-1.5">
                  <span className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                    {t('Result under review')}
                  </span>
                </div>
              )}
              <div className="mt-2">
                <BetButtons size="sm" onBet={(isYes) => onBet(m, isYes)} disabled={phase !== 'open'} yesPercent={yesPercent(m)} />
              </div>
              {onChanged && (
                <div className="mt-2">
                  <TileClaim m={m} now={now} onChanged={onChanged} />
                </div>
              )}
              <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <ResultChip m={m} now={now} />
                  {phase !== 'open' && onProof && <ProofButton onClick={() => onProof(m)} />}
                </span>
                <button type="button" onClick={() => onOpen(m)} className="text-xs font-semibold underline-offset-2 hover:underline" style={{ color: 'var(--ink-2)' }}>
                  {t('Check the details')}
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      <footer className="mt-3 border-t pt-3 text-xs font-semibold tabular-nums" style={{ borderColor: 'var(--border)', color: 'var(--ink-2)' }}>
        {t('{amount} USDC pooled', { amount: formatUsdc(pooled) })}
      </footer>
    </article>
  )
}
