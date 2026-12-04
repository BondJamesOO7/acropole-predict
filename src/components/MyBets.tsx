import { evidenceText } from '@/lib/marketData'
import { useMemo, useState } from 'react'
import { toast } from 'sonner'
import { Loader2 } from 'lucide-react'
import { ConnectKitButton } from 'connectkit'
import { useWallet } from '@/lib/wallet'
import { T, useI18n, useT } from '@/lib/i18n'
import { localizeTitle } from '@/lib/questionText'
import { formatUsdc } from '@/onchain-money'
import { useTx } from '@/hooks/useTx'
import { useEvidence } from '@/lib/evidence'
import { OutcomeChip, outcomeOf } from './OutcomeChip'
import {
  buildBetRows,
  formatCountdown,
  formatSigned,
  marketFor,
  parseQuestion,
  summarizeBets,
  type BetRow,
  type BetStatus,
  type MarketView,
} from '@/lib/market'

interface MyBetsProps {
  markets: MarketView[]
  now: number
  onChanged: () => void
}

type StatusFilter = 'all' | BetStatus

const FILTERS: { id: StatusFilter; label: string }[] = [
  { id: 'all', label: T('All') },
  { id: 'open', label: T('Open') },
  { id: 'awaiting', label: T('Awaiting resolution') },
  { id: 'won', label: T('Won') },
  { id: 'lost', label: T('Lost') },
  { id: 'claimed', label: T('Claimed') },
  { id: 'refund', label: T('Refund') },
]

const STATUS_STYLE: Record<BetStatus, { label: string; color: string; bg: string }> = {
  open: { label: T('Open'), color: 'var(--success)', bg: 'var(--success-bg)' },
  awaiting: { label: T('Awaiting resolution'), color: 'var(--accent)', bg: 'var(--surface-strong)' },
  proposed: { label: T('Result proposed'), color: 'var(--accent)', bg: 'var(--surface-strong)' },
  won: { label: T('Won'), color: 'var(--success)', bg: 'var(--success-bg)' },
  lost: { label: T('Lost'), color: 'var(--danger)', bg: 'var(--danger-bg)' },
  claimed: { label: T('Claimed'), color: 'var(--ink-2)', bg: 'var(--surface-strong)' },
  refund: { label: T('Refund'), color: 'var(--accent)', bg: 'var(--surface-strong)' },
}

export function MyBets({ markets, now, onChanged }: MyBetsProps) {
  const t = useT()
  const { isConnected } = useWallet()
  const [filter, setFilter] = useState<StatusFilter>('all')

  const rows = useMemo(() => buildBetRows(markets, now), [markets, now])
  const summary = useMemo(() => summarizeBets(rows), [rows])
  const counts = useMemo(() => {
    const map = new Map<StatusFilter, number>([['all', rows.length]])
    for (const r of rows) map.set(r.status, (map.get(r.status) ?? 0) + 1)
    return map
  }, [rows])
  const visible = filter === 'all' ? rows : rows.filter((r) => r.status === filter)

  if (!isConnected) {
    return (
      <div className="glass rounded-3xl p-10 text-center">
        <p className="display text-xl font-semibold">{t('Connect to see your bets')}</p>
        <p className="mx-auto mt-1 max-w-xs text-sm" style={{ color: 'var(--muted)' }}>
          {t('Your open bets, wins and claims will show up here.')}
        </p>
        <ConnectKitButton.Custom>
          {({ show }) => (
            <button onClick={show} className="btn-primary mt-5 min-h-12 rounded-2xl px-6 text-sm font-semibold">
              {t('Connect wallet')}
            </button>
          )}
        </ConnectKitButton.Custom>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <section className="glass grid grid-cols-3 gap-3 rounded-3xl p-5" aria-label={t('Betting summary')}>
        <Stat label={t('Total wagered')} value={`${formatUsdc(summary.wagered)}`} />
        <Stat label={t('Total won')} value={`${formatUsdc(summary.won)}`} color="var(--success)" />
        <Stat
          label={t('PnL (approx.)')}
          value={formatSigned(summary.pnl, formatUsdc)}
          color={summary.pnl > 0n ? 'var(--success)' : summary.pnl < 0n ? 'var(--danger)' : undefined}
        />
        <p className="col-span-3 text-xs" style={{ color: 'var(--subtle)' }}>
          {t('USDC. PnL counts only settled bets (wins and refunds minus what you wagered). Open bets are not included.')}
        </p>
      </section>

      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={t('Filter bets by status')}>
        {FILTERS.map((f) => {
          const count = counts.get(f.id) ?? 0
          if (f.id !== 'all' && f.id !== 'open' && count === 0 && filter !== f.id) return null
          return (
            <button
              key={f.id}
              role="tab"
              aria-selected={filter === f.id}
              onClick={() => setFilter(f.id)}
              className="min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold tabular-nums transition-colors"
              style={{
                background: filter === f.id ? 'var(--accent)' : 'var(--surface)',
                color: filter === f.id ? 'var(--accent-ink)' : 'var(--ink-2)',
                border: '1px solid var(--border)',
              }}
            >
              {t(f.label)} {count > 0 && <span className="opacity-70">{count}</span>}
            </button>
          )
        })}
      </div>

      {visible.length === 0 ? (
        <div className="glass rounded-3xl p-10 text-center">
          <p className="display text-xl font-semibold">{rows.length === 0 ? t('No bets yet') : t('Nothing here')}</p>
          <p className="mx-auto mt-1 max-w-xs text-sm" style={{ color: 'var(--muted)' }}>
            {rows.length === 0
              ? t('Place your first bet on an open market and it will appear here.')
              : t('None of your bets match this status.')}
          </p>
        </div>
      ) : (
        <ul className="space-y-3">
          {visible.map((row) => (
            <BetRowItem key={row.key} row={row} now={now} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </div>
  )
}

function Stat({ label, value, color }: { label: string; value: string; color?: string }) {
  return (
    <div className="min-w-0">
      <dt className="truncate text-xs" style={{ color: 'var(--subtle)' }}>
        {label}
      </dt>
      <dd className="display mt-0.5 truncate text-xl font-bold tabular-nums sm:text-2xl" style={{ color: color ?? 'var(--ink)' }}>
        {value}
      </dd>
    </div>
  )
}

function BetRowItem({ row, now, onChanged }: { row: BetRow; now: number; onChanged: () => void }) {
  const { t, lang } = useI18n()
  const { market: m, isYes, stake, status, payout } = row
  const meta = parseQuestion(m.question)
  const evidence = useEvidence(evidenceText(meta.title, meta.description, m.resultTime ?? meta.resultTime, m.closeTime), (status === 'awaiting') && now >= (m.resultTime ?? meta.resultTime ?? m.closeTime))
  const outcome = outcomeOf({ status: status === 'awaiting' || status === 'proposed' ? status : m.refundable ? 'refund' : m.resolved ? 'resolved' : 'open', isYes, yesWins: m.yesWins, sourceYesWins: evidence.data?.yesWins })
  const style = STATUS_STYLE[status]

  const claimTx = useTx(() => {
    toast.success(t('USDC sent to your wallet'))
    onChanged()
  })
  const busy = claimTx.isPending || claimTx.isConfirming

  const claim = () => {
    const contract = marketFor(m.version)
    if (!contract.address) return
    void claimTx.send({
      ...contract,
      functionName: 'claim',
      args: [BigInt(m.id)],
    })
  }

  let returnLabel: string
  let returnValue: string
  if (status === 'open' || status === 'awaiting' || status === 'proposed') {
    returnLabel = t('Potential return')
    returnValue = `${formatUsdc(payout)} USDC`
  } else if (status === 'lost') {
    returnLabel = t('Return')
    returnValue = '0.00 USDC'
  } else if (status === 'refund') {
    returnLabel = t('Refund')
    returnValue = `${formatUsdc(payout)} USDC`
  } else {
    returnLabel = status === 'claimed' ? t('Received') : t('Winnings')
    returnValue = `${formatUsdc(payout)} USDC`
  }

  return (
    <li className="glass rounded-3xl p-4 sm:p-5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-pretty text-sm font-semibold leading-snug" style={{ color: 'var(--ink)' }}>
            {localizeTitle(meta.title, lang)}
          </p>
          <p className="mt-1 text-xs tabular-nums" style={{ color: 'var(--subtle)' }}>
            {t('Market #{id}', { id: m.id + 1 })}
            {status === 'open' && ` · ${t('Betting ends in {time}', { time: formatCountdown(m.closeTime - now) })}`}
          </p>
        </div>
        <span
          className="shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.08em]"
          style={{ background: style.bg, color: style.color }}
        >
          {t(style.label)}
        </span>
      </div>

      <dl className="mt-3 grid grid-cols-3 gap-3 text-sm tabular-nums">
        <div>
          <dt className="text-xs" style={{ color: 'var(--subtle)' }}>
            {t('Side')}
          </dt>
          <dd className="font-bold" style={{ color: isYes ? 'var(--success)' : 'var(--danger)' }}>
            {isYes ? t('YES') : t('NO')}
          </dd>
        </div>
        <div>
          <dt className="text-xs" style={{ color: 'var(--subtle)' }}>
            {t('Wagered')}
          </dt>
          <dd className="font-semibold">{formatUsdc(stake)} USDC</dd>
        </div>
        <div>
          <dt className="text-xs" style={{ color: 'var(--subtle)' }}>
            {returnLabel}
          </dt>
          <dd className="font-semibold" style={{ color: status === 'lost' ? 'var(--danger)' : undefined }}>
            {returnValue}
          </dd>
        </div>
      </dl>

      {outcome && (
        <p className="mt-3 flex items-center gap-2 text-xs" style={{ color: 'var(--subtle)' }}>
          <OutcomeChip outcome={outcome} />
        </p>
      )}

      {row.claimable && (
        <button
          disabled={busy}
          onClick={claim}
          className="btn-primary mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold transition-all active:scale-[0.99] disabled:opacity-40"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {claimTx.isPending
            ? t('Confirm in wallet...')
            : claimTx.isConfirming
              ? t('Confirming...')
              : status === 'refund'
                ? t('Claim refund {amount} USDC', { amount: formatUsdc(m.payout) })
                : t('Claim {amount} USDC', { amount: formatUsdc(m.payout) })}
        </button>
      )}
    </li>
  )
}
