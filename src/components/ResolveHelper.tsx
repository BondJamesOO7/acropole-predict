import { useState } from 'react'
import { Loader2, SearchCheck } from 'lucide-react'
import { localeTag, useI18n } from '@/lib/i18n'
import { loadEvidence } from '@/lib/evidence'
import { evidenceLines } from '@/lib/evidenceLines'
import { formatUtcLocal } from '@/lib/timeFormat'
import { parseRule } from '@/lib/marketData'

type Outcome = { lines: string[]; suggestion: boolean | null }

/**
 * For the person who sets the result by hand: reads the source named in the rule (CoinGecko, DefiLlama, Yahoo Finance
 * or FRED) and shows the numbers and a suggested answer. The result is always set by the resolver in the wallet.
 */
export function ResolveHelper({ description }: { description: string }) {
  const { t, lang } = useI18n()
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
      const data = await loadEvidence(rule)
      if (!data) throw new Error('missing')
      const day = (unix: number) =>
        new Intl.DateTimeFormat(localeTag(lang), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(unix * 1000))
      setOutcome({ lines: evidenceLines(data, t, day, (unix) => formatUtcLocal(unix, lang)), suggestion: data.kind === 'price-window' && data.disagree ? null : data.yesWins })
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
