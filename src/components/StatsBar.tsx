import { useMemo } from 'react'
import { useBetEvents } from '@/hooks/useBetEvents'
import { useT } from '@/lib/i18n'
import type { MarketView } from '@/lib/market'
import { AnimatedNumber } from './AnimatedNumber'

/** Numbers read from the blockchain, not typed by hand. */
export function StatsBar({ markets }: { markets: MarketView[] }) {
  const t = useT()
  const events = useBetEvents()

  const { wallets, volumeUsdc } = useMemo(() => {
    const people = new Set<string>()
    for (const m of markets) people.add(m.creator.toLowerCase())
    for (const e of events.data?.events ?? []) people.add(e.user.toLowerCase())
    const rawVolume = markets.reduce((sum, m) => sum + m.totalYes + m.totalNo, 0n)
    return { wallets: people.size, volumeUsdc: Number(rawVolume) / 1_000_000 }
  }, [markets, events.data])

  return (
    <dl className="glass mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-2xl sm:grid-cols-4" style={{ background: 'var(--border)' }}>
      <div className="px-4 py-3" style={{ background: 'var(--surface)' }}>
        <dt className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('Markets')}
        </dt>
        <dd className="mt-0.5 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          <AnimatedNumber value={markets.length} />
        </dd>
      </div>

      <div className="px-4 py-3" style={{ background: 'var(--surface)' }}>
        <dt className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('Wallets')}
        </dt>
        <dd className="mt-0.5 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          <AnimatedNumber value={wallets} />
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
