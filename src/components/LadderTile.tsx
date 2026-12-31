import { Layers } from 'lucide-react'
import { useId, useState, type CSSProperties } from 'react'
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
import { ClaimedChip, TileClaim } from './TileClaim'
import type { AssetId } from '@/lib/assets'

/** The height of one open horizon row (question status, YES and NO buttons, claim line), in pixels. Open rows keep it so a tile does not jump when a bet is placed. */
const ROW_HEIGHT = 166
/** A closed horizon has nothing left to bet on, so its row is compact: status and chips only. Closed tiles go back to the standard size. */
const CLOSED_ROW_HEIGHT = 104
const ROW_GAP = 8
/** A ladder tile has room for two horizon rows, as in the standard tile. A tab with more rows makes its tile taller, and the tiles next to it follow. */
const STANDARD_ROWS = 2

type Tab = 'open' | 'closed'

/** The horizons (4h, 8h, 12h, 24h) of one coin from one batch in one tile, under their shared reference price. The Open and Closed tabs choose which of those horizons are listed. */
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
  slots = STANDARD_ROWS,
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
  /** How many rows the list area keeps room for, so every ladder tile has the same height. */
  slots?: number
}) {
  const { t, lang } = useI18n()
  const uid = useId()
  const pooled = items.reduce((sum, m) => sum + m.totalYes + m.totalNo, 0n)
  const entries = items.map((m, i) => ({ m, i, phase: getPhase(m, now) }))
  const openEntries = entries.filter((e) => e.phase === 'open')
  const closedEntries = entries.filter((e) => e.phase !== 'open')
  const tabOf = (phase: ReturnType<typeof getPhase>): Tab => (phase === 'open' ? 'open' : 'closed')
  const [picked, setPicked] = useState<Tab | null>(null)
  // A market the page is pointing at (for example from a link) is always on the tab that shows it.
  const focused = entries.find((e) => e.m.uid === highlightUid)
  const focusedTab = focused ? tabOf(focused.phase) : null
  // Remember that tab once the highlight is gone (state adjusted while rendering, so the market is already on screen when the page scrolls to it).
  const [seenFocus, setSeenFocus] = useState<string | null>(null)
  if (focused && focusedTab && seenFocus !== focused.m.uid) {
    setSeenFocus(focused.m.uid)
    setPicked(focusedTab)
  }
  const tab: Tab = focusedTab ?? picked ?? (openEntries.length > 0 ? 'open' : 'closed')
  const shown = tab === 'open' ? openEntries : closedEntries
  const closedTab = tab === 'closed'
  // Open tab: room for two rows. Closed tab: just the rows it has, in the compact size.
  const rowsReserved = closedTab ? Math.max(shown.length, 1) : Math.max(slots, shown.length, 1)
  const rowHeight = closedTab ? CLOSED_ROW_HEIGHT : ROW_HEIGHT
  const tabs: Array<{ id: Tab; label: string; count: number }> = [
    { id: 'open', label: t('Betting open'), count: openEntries.length },
    { id: 'closed', label: t('Betting ended'), count: closedEntries.length },
  ]
  const onTabKey = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight' && e.key !== 'Home' && e.key !== 'End') return
    e.preventDefault()
    const next: Tab = e.key === 'Home' || e.key === 'ArrowLeft' ? 'open' : 'closed'
    setPicked(next)
    document.getElementById(`${uid}-${next}`)?.focus()
  }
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

      <div role="tablist" aria-label={t('Betting open or ended')} className="mt-3 grid grid-cols-2 gap-1 rounded-xl p-1" style={{ background: 'var(--surface-strong)' }}>
        {tabs.map((x) => (
          <button
            key={x.id}
            type="button"
            role="tab"
            id={`${uid}-${x.id}`}
            aria-selected={tab === x.id}
            aria-controls={`${uid}-panel`}
            tabIndex={tab === x.id ? 0 : -1}
            onClick={() => setPicked(x.id)}
            onKeyDown={onTabKey}
            className={`min-h-9 rounded-lg px-2 text-xs font-bold transition-colors ${tab === x.id ? 'btn-primary' : ''}`}
            style={tab === x.id ? undefined : { color: 'var(--ink-2)' }}
          >
            {x.label} <span className="tabular-nums opacity-70">{x.count}</span>
          </button>
        ))}
      </div>

      <ul
        role="tabpanel"
        id={`${uid}-panel`}
        aria-labelledby={`${uid}-${tab}`}
        // Tiles line up side by side only from the sm breakpoint. On a phone they are stacked, so there is no
        // neighbour to match and the tile takes just the rows it has, instead of leaving an empty second row.
        className="mt-2 flex-1 space-y-2 sm:min-h-[var(--rows-min)]"
        style={{ '--rows-min': `${rowsReserved * rowHeight + (rowsReserved - 1) * ROW_GAP}px` } as CSSProperties}
      >
        {shown.length === 0 && (
          <li className="glass-inner flex items-center justify-center rounded-2xl p-4 text-center text-xs font-semibold" style={{ minHeight: rowHeight, color: 'var(--subtle)' }}>
            {tab === 'open' ? t('No open markets in this ladder.') : t('No markets with betting ended in this ladder yet.')}
          </li>
        )}
        {shown.map(({ m, i, phase }) => {
          return (
            <li
              key={m.uid}
              id={`market-${m.uid}`}
              className="glass-inner rounded-2xl p-2.5"
              style={{ minHeight: rowHeight, ...(highlightUid === m.uid ? { boxShadow: '0 0 0 2px var(--accent)' } : {}) }}
            >
              <div className={`flex items-center gap-2.5 ${closedTab ? 'min-h-11' : 'min-h-[3.75rem]'}`}>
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
              {!closedTab && (
                <div className="mt-2">
                  <BetButtons size="sm" onBet={(isYes) => onBet(m, isYes)} disabled={phase !== 'open'} yesPercent={yesPercent(m)} />
                </div>
              )}
              {onChanged && (
                <div className="mt-2">
                  <TileClaim m={m} now={now} onChanged={onChanged} />
                </div>
              )}
              <div className="mt-2 flex min-h-8 flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <ResultChip m={m} now={now} />
                  <ClaimedChip m={m} now={now} />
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
