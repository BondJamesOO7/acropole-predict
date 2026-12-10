import { Activity } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { usePrices } from '@/hooks/useMarketData'
import { formatUsdPrice, parseRule } from '@/lib/marketData'

function valueText(value: number, quote: string): string {
  return quote === 'USD' ? formatUsdPrice(value) : `${value.toFixed(6)} ${quote}`
}

/**
 * For an open price market: where the live price is right now compared with the number it has to beat (the
 * previous close, or the level written in the market). It is only a live reading. The result is set at the result time.
 */
export function LiveGauge({ description }: { description: string }) {
  const { t } = useI18n()
  const prices = usePrices()
  const rule = parseRule(description)
  if (!rule || (rule.kind !== 'price' && rule.kind !== 'price-level' && rule.kind !== 'price-window') || (rule.kind === 'price-level' && rule.below)) return null

  const quote = rule.kind === 'price' || rule.kind === 'price-window' ? rule.quote : 'USD'
  const target = rule.kind === 'price' || rule.kind === 'price-window' ? rule.reference : rule.level
  if (target === null || target <= 0) return null

  const usd = (symbol: string) => prices.data?.find((row) => row.symbol === symbol)?.usd
  const baseUsd = usd(rule.base)
  const quoteUsd = quote === 'USD' ? 1 : usd(quote)
  if (baseUsd === undefined || quoteUsd === undefined || quoteUsd === 0) return null
  const live = baseUsd / quoteUsd

  const gap = (live - target) / target
  const position = Math.min(1, Math.max(0, 0.5 + gap / 0.06))
  const above = live > target
  const pct = Math.abs(gap * 100).toFixed(2)
  const color = above ? 'var(--success)' : '#d99a1b'

  return (
    <div className="glass-inner mt-4 rounded-2xl px-4 py-3" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="flex items-center gap-1.5 font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          <Activity className="size-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
          {t('Live {symbol}: {value}', { symbol: rule.base, value: valueText(live, quote) })}
          <span className="font-medium" style={{ color: 'var(--subtle)' }}>
            · {t('Target {value}', { value: valueText(target, quote) })}
          </span>
        </span>
        <span className="rounded-full px-2.5 py-1 font-semibold tabular-nums" style={{ background: 'var(--surface-strong)', color }}>
          {above ? t('Above the target by {pct}%', { pct }) : t('Needs +{pct}% to reach the target', { pct })}
        </span>
      </div>
      <div className="relative mt-3 h-2 rounded-full" style={{ background: 'var(--surface-strong)' }}>
        <div
          className="h-full origin-left rounded-full transition-transform duration-500"
          style={{ background: color, transform: `scaleX(${position})`, transitionTimingFunction: 'var(--ease-out)' }}
        />
        <span className="absolute -top-1 left-1/2 h-4 w-0.5 -translate-x-1/2 rounded-full" style={{ background: 'var(--ink)' }} aria-hidden="true" />
      </div>
    </div>
  )
}
