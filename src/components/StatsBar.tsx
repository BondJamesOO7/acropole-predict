import { useMemo } from 'react'
import { useBetEvents } from '@/hooks/useBetEvents'
import { useStats } from '@/hooks/useStats'
import { useT } from '@/lib/i18n'
import type { MarketView } from '@/lib/market'
import { AnimatedNumber } from './AnimatedNumber'

/** Numbers read from the blockchain, not typed by hand. */
export function StatsBar({ markets }: { markets: MarketView[] }) {
  const t = useT()
  const events = useBetEvents()
  const stats = useStats()

  const { bettors, volumeUsdc } = useMemo(() => {
    const rawVolume = markets.reduce((sum, m) => sum + m.totalYes + m.totalNo, 0n)
    // The server counts every bet on the blockchain. Without a server, the bets this browser could load are counted.
    if (stats.data) return { bettors: stats.data.bettors, volumeUsdc: Number(rawVolume) / 1_000_000 }
    const creator = new Map(markets.map((m) => [m.uid, m.creator.toLowerCase()]))
    const people = new Set<string>()
    for (const e of events.data?.events ?? []) if (creator.get(e.uid) !== e.user.toLowerCase()) people.add(e.user.toLowerCase())
    return { bettors: people.size, volumeUsdc: Number(rawVolume) / 1_000_000 }
  }, [markets, events.data, stats.data])

  return (
    <dl className="glass mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-2xl sm:grid-cols-4" style={{ background: 'var(--border)' }}>
      <div className="px-4 py-3" style={{ background: 'var(--surface)' }}>
        <dt
          className="text-[11px] font-semibold uppercase tracking-[0.08em]"
          style={{ color: 'var(--subtle)' }}
          title={t('Every market listed on this page, with betting open or ended. Hidden markets are not counted.')}
        >
          {t('Markets')}
        </dt>
        <dd className="mt-0.5 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          <AnimatedNumber value={markets.length} />
        </dd>
      </div>

      <div className="px-4 py-3" style={{ background: 'var(--surface)' }}>
        <dt
          className="text-[11px] font-semibold uppercase tracking-[0.08em]"
          style={{ color: 'var(--subtle)' }}
          title={t("Different wallets that bet on a market created by someone else. The creator's own opening liquidity is not counted.")}
        >
          {t('Bettors')}
        </dt>
        <dd className="mt-0.5 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          <AnimatedNumber value={bettors} />
        </dd>
      </div>

      <div className="px-4 py-3" style={{ background: 'var(--surface)' }}>
        <dt className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('Total bet (USDC)')}
        </dt>
        <dd className="mt-0.5 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          <AnimatedNumber value={volumeUsdc} decimals={volumeUsdc % 1 === 0 ? 0 : 2} />
        </dd>
      </div>

      <div className="px-4 py-3" style={{ background: 'var(--surface)' }}>
        <dt className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('Settlement')}
        </dt>
        <dd className="mt-0.5 flex items-center gap-2 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          <span className="relative flex size-2">
            <span
              className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
              style={{ background: 'var(--success)' }}
            />
            <span className="relative inline-flex size-2 rounded-full" style={{ background: 'var(--success)' }} />
          </span>
          <span>{t('USDC on Arc')}</span>
        </dd>
      </div>
    </dl>
  )
}
