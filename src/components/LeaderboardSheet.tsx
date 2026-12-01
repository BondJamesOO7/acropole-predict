import { useMemo } from 'react'
import { Loader2 } from 'lucide-react'
import { useWallet } from '@/lib/wallet'
import { formatUsdc } from '@/onchain-money'
import { rankBettors, useBetEvents } from '@/hooks/useBetEvents'
import { shortAddress } from '@/lib/market'
import { Sheet } from './Sheet'
import { useT } from '@/lib/i18n'

interface LeaderboardSheetProps {
  open: boolean
  onClose: () => void
}

const TOP_N = 10

export function LeaderboardSheet({ open, onClose }: LeaderboardSheetProps) {
  const t = useT()
  return (
    <Sheet open={open} title={t('Top bettors')} onClose={onClose}>
      {open && <Board />}
    </Sheet>
  )
}

function Board() {
  const t = useT()
  const { address } = useWallet()
  const { data, isLoading, isError, refetch } = useBetEvents()
  const ranking = useMemo(() => rankBettors(data?.events ?? []), [data])
  const top = ranking.slice(0, TOP_N)
  const mine = address ? ranking.findIndex((b) => b.address.toLowerCase() === address.toLowerCase()) : -1

  if (isLoading) {
    return (
      <div className="flex items-center justify-center gap-2 py-10 text-sm" style={{ color: 'var(--muted)' }}>
        <Loader2 className="size-4 animate-spin" /> {t('Loading bettors...')}
      </div>
    )
  }

  if (isError) {
    return (
      <p className="py-6 text-sm" style={{ color: 'var(--muted)' }}>
        {t('Could not load the ranking.')}{' '}
        <button onClick={() => void refetch()} className="font-semibold underline" style={{ color: 'var(--accent)' }}>
          {t('Try again')}
        </button>
      </p>
    )
  }

  if (top.length === 0) {
    return (
      <p className="py-6 text-center text-sm" style={{ color: 'var(--muted)' }}>
        {t('No bets yet. Be the first on the board.')}
      </p>
    )
  }

  return (
    <div>
      <p className="mb-3 text-xs" style={{ color: 'var(--subtle)' }}>
        {t('Ranked by total USDC wagered across all markets.')}
        {data?.partial && ` ${t('Showing recent activity only.')}`}
      </p>
      <ol className="space-y-2">
        {top.map((b, i) => {
          const isMe = mine === i
          return (
            <li
              key={b.address}
              className="flex items-center gap-3 rounded-2xl px-3 py-2.5"
              style={{
                background: isMe ? 'var(--surface-strong)' : 'transparent',
                border: `1px solid ${isMe ? 'var(--border-strong)' : 'var(--border)'}`,
              }}
            >
              <span
                className="display flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums"
                style={{
                  background: i === 0 ? 'var(--accent)' : 'var(--surface-strong)',
                  color: i === 0 ? 'var(--accent-ink)' : 'var(--ink-2)',
                }}
              >
                {i + 1}
              </span>
              <div className="min-w-0 flex-1">
                <p className="mono truncate text-sm">
                  {shortAddress(b.address)}
                  {isMe && (
                    <span className="ms-2 font-sans text-xs font-semibold" style={{ color: 'var(--accent)' }}>
                      {t('You')}
                    </span>
                  )}
                </p>
                <p className="text-xs tabular-nums" style={{ color: 'var(--subtle)' }}>
                  {b.bets === 1 ? t('1 bet') : t('{n} bets', { n: b.bets })}
                </p>
              </div>
              <span className="text-sm font-semibold tabular-nums">{formatUsdc(b.volume)} USDC</span>
            </li>
          )
        })}
      </ol>
      {mine >= TOP_N && (
        <p className="mt-3 text-xs tabular-nums" style={{ color: 'var(--muted)' }}>
          {t('Your rank: #{rank} with {amount} USDC wagered.', { rank: mine + 1, amount: formatUsdc(ranking[mine].volume) })}
        </p>
      )}
    </div>
  )
}
