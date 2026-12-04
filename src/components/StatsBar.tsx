import { useMemo } from 'react'
import { useBetEvents } from '@/hooks/useBetEvents'
import { useT } from '@/lib/i18n'
import type { MarketView } from '@/lib/market'
import { formatUsdc } from '@/onchain-money'

/** Numbers read from the blockchain, not typed by hand. */
export function StatsBar({ markets }: { markets: MarketView[] }) {
  const t = useT()
  const events = useBetEvents()

  const { wallets, volume } = useMemo(() => {
    const people = new Set<string>()
    for (const m of markets) people.add(m.creator.toLowerCase())
    for (const e of events.data?.events ?? []) people.add(e.user.toLowerCase())
    return { wallets: people.size, volume: markets.reduce((sum, m) => sum + m.totalYes + m.totalNo, 0n) }
  }, [markets, events.data])

  const items = [
    { label: t('Markets'), value: String(markets.length) },
    { label: t('Wallets'), value: String(wallets) },
    { label: t('Total bet (USDC)'), value: formatUsdc(volume) },
    { label: t('Settlement'), value: t('USDC on Arc') },
  ]

  return (
    <dl className="glass mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-2xl sm:grid-cols-4" style={{ background: 'var(--border)' }}>
      {items.map((item) => (
        <div key={item.label} className="px-4 py-3" style={{ background: 'var(--surface)' }}>
          <dt className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
            {item.label}
          </dt>
          <dd className="mt-0.5 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  )
}
