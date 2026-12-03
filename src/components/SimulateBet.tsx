import { useState } from 'react'
import { Calculator } from 'lucide-react'
import { formatUsdc, parseUsdc } from '@/onchain-money'
import { useI18n } from '@/lib/i18n'
import { estimatePayout, type MarketView } from '@/lib/market'

const AMOUNTS = ['1', '5', '10', '25', '50']

/** What a bet of a given size would win at today's pools. It sends nothing. */
export function SimulateBet({ market }: { market: Pick<MarketView, 'totalYes' | 'totalNo'> }) {
  const { t } = useI18n()
  const [amount, setAmount] = useState('10')
  const raw = parseUsdc(amount)
  const profit = (isYes: boolean) => {
    const payout = estimatePayout(market, isYes, raw)
    return payout > raw ? payout - raw : 0n
  }

  return (
    <div className="glass-inner mt-4 rounded-2xl px-4 py-3 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-1.5 font-semibold" style={{ color: 'var(--ink-2)' }}>
          <Calculator className="size-3.5" /> {t('Simulate bet:')}
        </span>
        <div className="flex gap-1.5" role="group" aria-label={t('Simulate bet:')}>
          {AMOUNTS.map((a) => (
            <button
              key={a}
              onClick={() => setAmount(a)}
              aria-pressed={amount === a}
              className="min-h-8 rounded-full px-3 font-semibold tabular-nums transition-colors"
              style={{
                background: amount === a ? 'var(--accent)' : 'var(--surface-strong)',
                color: amount === a ? 'var(--accent-ink)' : 'var(--ink-2)',
              }}
            >
              ${a}
            </button>
          ))}
        </div>
      </div>
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t pt-2.5 font-semibold tabular-nums" style={{ borderColor: 'var(--border)' }}>
        <span style={{ color: 'var(--success)' }}>{t('If YES wins: +{amount} USDC', { amount: formatUsdc(profit(true)) })}</span>
        <span style={{ color: 'var(--danger)' }}>{t('If NO wins: +{amount} USDC', { amount: formatUsdc(profit(false)) })}</span>
      </div>
    </div>
  )
}
