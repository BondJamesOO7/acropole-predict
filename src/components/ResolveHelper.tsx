import { useState } from 'react'
import { Loader2, SearchCheck } from 'lucide-react'
import { useT } from '@/lib/i18n'
import {
  fetchArcStablecoinsOn,
  fetchArcTvlOn,
  fetchPairPrice,
  formatCompactUsd, formatUsdPrice,
  parseRule,
} from '@/lib/marketData'

type Outcome = { lines: string[]; suggestion: boolean | null }

/**
 * For the person who sets the result: reads the source named in the rule (CoinGecko or DefiLlama) and shows the
 * numbers and a suggested answer. The result is always set by the resolver in the wallet.
 */
export function ResolveHelper({ description }: { description: string }) {
  const t = useT()
  const rule = parseRule(description)
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<Outcome | null>(null)
  const [failed, setFailed] = useState(false)

  if (!rule) return null

  const run = async () => {
    setBusy(true)
    setFailed(false)
    setOutcome(null)
    try {
      if (rule.kind === 'price') {
        const [start, end] = await Promise.all([
          fetchPairPrice(rule.base, rule.quote, rule.startDay),
          fetchPairPrice(rule.base, rule.quote, rule.endDay),
        ])
        if (start === null || end === null) throw new Error('missing')
        const digits = rule.quote === 'USD' ? 2 : 6
        const change = ((end - start) / start) * 100
        setOutcome({
          lines: [
            t('Start price: {value}', { value: start.toFixed(digits) }),
            t('End price: {value}', { value: end.toFixed(digits) }),
            t('Change: {value}%', { value: change.toFixed(2) }),
          ],
          suggestion: end > start,
        })
      } else if (rule.kind === 'price-level') {
        const value = await fetchPairPrice(rule.base, 'USD', rule.day)
        if (value === null) throw new Error('missing')
        setOutcome({
          lines: [
            t('End price: {value}', { value: value.toFixed(2) }),
            t('Limit in the market: {value}', { value: formatUsdPrice(rule.level) }),
          ],
          suggestion: rule.below ? value < rule.level : value > rule.level,
        })
      } else if (rule.kind === 'arc-tvl') {
        const value = await fetchArcTvlOn(rule.day)
        if (value === null) throw new Error('missing')
        setOutcome({
          lines: [t('Arc TVL at that time: {value}', { value: formatCompactUsd(value) })],
          suggestion: value > rule.threshold,
        })
      } else {
        const value = await fetchArcStablecoinsOn(rule.day)
        if (value === null) throw new Error('missing')
        setOutcome({
          lines: [t('Stablecoins on Arc at that time: {value}', { value: formatCompactUsd(value) })],
          suggestion: value > rule.threshold,
        })
      }
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="glass-inner rounded-2xl p-4 text-sm">
      <button
        onClick={() => void run()}
        disabled={busy}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-semibold transition-colors hover:bg-[var(--hover)] disabled:opacity-50"
        style={{ color: 'var(--accent)' }}
      >
        {busy ? <Loader2 className="size-4 animate-spin" /> : <SearchCheck className="size-4" />}
        {t('Check the data source')}
      </button>

      {outcome && (
        <div className="mt-2 space-y-1 tabular-nums" aria-live="polite">
          {outcome.lines.map((line) => (
            <p key={line} style={{ color: 'var(--muted)' }}>
              {line}
            </p>
          ))}
          {outcome.suggestion !== null && (
            <p className="font-semibold" style={{ color: outcome.suggestion ? 'var(--success)' : 'var(--danger)' }}>
              {outcome.suggestion ? t('The data suggests YES.') : t('The data suggests NO.')}
            </p>
          )}
          <p className="text-xs" style={{ color: 'var(--subtle)' }}>
            {t('You still confirm the result in your wallet. Save a screenshot as proof.')}
          </p>
        </div>
      )}

      {failed && (
        <p className="mt-2 text-xs" style={{ color: 'var(--danger)' }}>
          {t('Could not read the data source. For crypto prices, use CoinMarketCap as the backup.')}
        </p>
      )}
    </div>
  )
}
