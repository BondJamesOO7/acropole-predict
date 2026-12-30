import { CircleCheck, CircleX, Undo2 } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { EVEN_TEXT } from '@/lib/evenText'
import { formatCents, formatCountdown, kindOfNet, type ResultKind } from '@/lib/market'

interface ResultBannerProps {
  kind: ResultKind
  /** Profit (positive) or loss (negative) in USDC units. */
  net: bigint
  /** False while the result can still be corrected. */
  final: boolean
  /** Unix seconds when the result becomes final. Used for the "payout opens in" line. */
  finalizesAt?: number
  now: number
  /** Smaller layout, for rows in My bets. */
  compact?: boolean
  /** A short line under the title, for example that the amount covers both of your bets. */
  note?: string
  /** For break-even: says plainly why, and that the stake comes back. */
  evenReason?: 'creator' | 'generic' | 'alone'
}


const TONE = {
  won: { color: 'var(--success)', bg: 'var(--success-bg)', border: 'var(--success-border)', Icon: CircleCheck },
  lost: { color: 'var(--danger)', bg: 'var(--danger-bg)', border: 'var(--danger-border)', Icon: CircleX },
  even: { color: 'var(--ink-2)', bg: 'var(--surface-strong)', border: 'var(--border)', Icon: Undo2 },
  refund: { color: 'var(--ink-2)', bg: 'var(--surface-strong)', border: 'var(--border)', Icon: Undo2 },
} as const

/** The first thing a bettor sees after a result: "You Won +$12.50" in green or "You Lost -$5.00" in red. */
export function ResultBanner({ kind: requested, net, final, finalizesAt, now, compact, note, evenReason }: ResultBannerProps) {
  const t = useT()
  // Never show "You Won +$0.00": a net of zero is break-even, whatever kind was asked for.
  const kind = requested === 'won' || requested === 'lost' ? (kindOfNet(net) === 'even' ? 'even' : requested) : requested
  const tone = TONE[kind]
  const title =
    kind === 'won'
      ? t('You Won')
      : kind === 'lost'
        ? t('You Lost')
        : kind === 'refund'
          ? t('Stake refunded')
          : evenReason === 'creator'
            ? t('Creator liquidity')
            : evenReason === 'alone'
              ? t('Nobody bet against you, so your stake comes back.')
              : t('No gain and no loss: your stake comes back.')
  // A result of zero is explained in words, not shown as "$0.00".
  const amount = kind === 'won' ? `+$${formatCents(net)}` : kind === 'lost' ? `-$${formatCents(net)}` : null
  const waitLeft = finalizesAt !== undefined ? Math.max(0, finalizesAt - now) : 0

  return (
    <div
      role="status"
      className={`flex items-center justify-between gap-3 rounded-2xl ${compact ? 'px-3.5 py-2.5' : 'px-4 py-3.5'}`}
      style={{ background: tone.bg, border: `1px solid ${tone.border}`, color: tone.color }}
    >
      <div className="min-w-0">
        <p className="flex items-center gap-2 font-bold uppercase tracking-[0.06em]">
          <tone.Icon className={compact ? 'size-4 shrink-0' : 'size-5 shrink-0'} aria-hidden="true" />
          <span className={compact ? 'text-sm' : 'text-base'}>{title}</span>
        </p>
        {note && (
          <p className="mt-1 text-xs font-medium" style={{ color: 'var(--ink-2)' }}>
            {note}
          </p>
        )}
        {kind === 'even' && evenReason === 'creator' && (
          <p className="mt-1 text-xs font-medium" style={{ color: 'var(--ink-2)' }}>
            {t(EVEN_TEXT[evenReason])}
          </p>
        )}
        {!final && (
          <p className="mt-1 text-xs font-medium" style={{ color: 'var(--ink-2)' }}>
            {waitLeft > 0
              ? t('Result recorded. Payouts open in {time}.', { time: formatCountdown(waitLeft) })
              : t('Result recorded. Payouts are opening now.')}
          </p>
        )}
      </div>
      {amount && (
        <p className={`display shrink-0 font-bold tabular-nums ${compact ? 'text-xl' : 'text-3xl'}`}>{amount}</p>
      )}
    </div>
  )
}
