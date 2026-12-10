import type { ReactNode } from 'react'
import { Layers } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { formatRatio6, formatUsd2 } from '@/lib/priceSources'
import { formatUtcLocal } from '@/lib/timeFormat'

/** The horizons (4h, 8h, 12h, 24h) of one coin from one batch, together under their shared reference price. */
export function LadderGroup({
  pair,
  refTime,
  reference,
  quote,
  children,
}: {
  pair: string
  refTime: number
  reference: number
  quote: string
  children: ReactNode
}) {
  const { t, lang } = useI18n()
  return (
    <section className="space-y-3 rounded-[2rem] p-2 sm:p-3" style={{ border: '1px dashed var(--border-strong)' }} aria-label={t('{pair} ladder', { pair })}>
      <header className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 pt-2 text-sm">
        <span className="inline-flex items-center gap-1.5 font-bold" style={{ color: 'var(--ink)' }}>
          <Layers className="size-4" style={{ color: 'var(--accent)' }} /> {pair}
        </span>
        <span className="tabular-nums" style={{ color: 'var(--ink-2)' }}>
          {t('Shared reference {price}', { price: quote === 'USD' ? formatUsd2(reference) : formatRatio6(reference, quote) })}
        </span>
        <span className="text-xs tabular-nums" style={{ color: 'var(--subtle)' }}>
          {formatUtcLocal(refTime, lang)}
        </span>
      </header>
      {children}
    </section>
  )
}
