import { ExternalLink, Loader2 } from 'lucide-react'
import { buildTxExplorerUrl } from '@/onchain-facts'
import { formatUsdc } from '@/onchain-money'
import { useBetEvents } from '@/hooks/useBetEvents'
import { useI18n } from '@/lib/i18n'
import { displayTitle } from '@/lib/questionText'
import { ARC_CHAIN_ID, formatAgo, parseQuestion, resultTimeOf, shortAddress, type MarketView } from '@/lib/market'

interface ActivityFeedProps {
  markets: MarketView[]
  now: number
}

const FEED_SIZE = 10

export function ActivityFeed({ markets, now }: ActivityFeedProps) {
  const { t, lang } = useI18n()
  const { data, isLoading, isError, refetch } = useBetEvents()
  const events = data?.events.slice(0, FEED_SIZE) ?? []
  const questions = new Map(markets.map((m) => [m.uid, m.question]))
  const resultTimes = new Map(markets.map((m) => [m.uid, resultTimeOf(m)]))

  return (
    <section className="glass mt-6 rounded-3xl p-5" aria-label={t('Live activity')}>
      <div className="mb-4 flex items-center justify-between">
        <h2 className="display text-lg font-semibold">{t('Live activity')}</h2>
        <span className="flex items-center gap-1.5 text-xs" style={{ color: 'var(--subtle)' }}>
          <span className="size-1.5 rounded-full" style={{ background: 'var(--success)' }} />
          {t('Latest bets onchain')}
        </span>
      </div>

      {isLoading && (
        <div className="flex items-center justify-center gap-2 py-6 text-sm" style={{ color: 'var(--muted)' }}>
          <Loader2 className="size-4 animate-spin" /> {t('Loading bets...')}
        </div>
      )}

      {isError && !isLoading && (
        <p className="py-4 text-sm" style={{ color: 'var(--muted)' }}>
          {t('Could not load activity.')}{' '}
          <button onClick={() => void refetch()} className="font-semibold underline" style={{ color: 'var(--accent)' }}>
            {t('Try again')}
          </button>
        </p>
      )}

      {!isLoading && !isError && events.length === 0 && (
        <p className="py-4 text-sm" style={{ color: 'var(--muted)' }}>
          {t('No bets yet. The first bet will show up here.')}
        </p>
      )}

      <ul className="divide-y" style={{ borderColor: 'var(--border)' }}>
        {events.map((e) => (
          <li
            key={`${e.txHash}-${e.logIndex}`}
            className="flex items-center justify-between gap-3 py-3 first:pt-0 last:pb-0"
            style={{ borderColor: 'var(--border)' }}
          >
            <div className="min-w-0">
              <p className="truncate text-sm">
                <span className="mono" style={{ color: 'var(--ink-2)' }}>
                  {shortAddress(e.user)}
                </span>{' '}
                {t('bet')}{' '}
                <span className="font-semibold tabular-nums">{formatUsdc(e.amount)} USDC</span> ·{' '}
                <span className="font-semibold" style={{ color: e.isYes ? 'var(--success)' : 'var(--danger)' }}>
                  {e.isYes ? t('YES') : t('NO')}
                </span>
              </p>
              <p className="truncate text-xs" style={{ color: 'var(--subtle)' }}>
                {questions.get(e.uid) ? displayTitle(parseQuestion(questions.get(e.uid) ?? '').title, resultTimes.get(e.uid) ?? null, lang) : t('Market #{id}', { id: e.marketId + 1 })}
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-2 text-xs tabular-nums" style={{ color: 'var(--subtle)' }}>
              {e.timestamp > 0 && <span>{formatAgo(Math.max(0, now - e.timestamp))}</span>}
              {e.txHash && (
                <a
                  href={buildTxExplorerUrl(ARC_CHAIN_ID, e.txHash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('View bet on explorer')}
                  className="flex size-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--hover)]"
                >
                  <ExternalLink className="size-3.5" />
                </a>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
