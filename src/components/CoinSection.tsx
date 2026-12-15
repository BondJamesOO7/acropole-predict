import type { ReactNode } from 'react'
import { ASSET_TABS, type AssetId } from '@/lib/assets'
import { COIN_FRAMES } from '@/lib/coinFrames'
import { AssetIcon } from './AssetIcon'

/** One coin inside the Crypto field: its name, how many markets it has, and its markets below. */
export function CoinSection({ asset, count, children }: { asset: AssetId; count: number; children: ReactNode }) {
  const tab = ASSET_TABS.find((a) => a.id === asset)
  const frame = COIN_FRAMES[asset]
  return (
    <section aria-label={tab?.name}>
      <header className="mb-3 flex items-center gap-3">
        <span className="glass-inner flex size-11 items-center justify-center rounded-full" aria-hidden="true">
          <AssetIcon id={asset} size={30} />
        </span>
        <h2 className="display text-xl font-semibold" style={{ color: 'var(--ink)' }}>
          {tab?.name}
        </h2>
        <span className="rounded-full px-2.5 py-0.5 text-xs font-bold tabular-nums" style={{ background: 'var(--surface-strong)', color: 'var(--ink-2)' }}>
          {count}
        </span>
        <span aria-hidden="true" className="h-0.5 flex-1 rounded-full opacity-70" style={{ background: frame ?? 'var(--border)' }} />
      </header>
      {children}
    </section>
  )
}
