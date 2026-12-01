import { ExternalLink, Loader2, ShieldCheck } from 'lucide-react'
import { localeTag, useI18n } from '@/lib/i18n'
import { evidenceLinks, useEvidence, type EvidenceData } from '@/lib/evidence'
import { formatCompactUsd, formatUsdPrice } from '@/lib/marketData'

interface EvidencePanelProps {
  description: string
  /** True once the result time has passed. */
  ready: boolean
  /** What the contract says, so the page can show whether it matches the source. */
  onchain: { proposedOrFinal: boolean; yesWins: boolean }
}

function priceText(value: number, quote: string): string {
  return quote === 'USD' ? formatUsdPrice(value) : `${value.toFixed(6)} ${quote}`
}

/**
 * Shows, for everyone, the numbers the result is based on, with links to the public source so anybody can check
 * that what the page shows is what really happened.
 */
export function EvidencePanel({ description, ready, onchain }: EvidencePanelProps) {
  const { t, lang } = useI18n()
  const { rule, data, isLoading } = useEvidence(description, ready)
  if (!rule || !ready) return null

  const day = (unix: number) =>
    new Intl.DateTimeFormat(localeTag(lang), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(unix * 1000))
  const links = evidenceLinks(rule)

  const lines = (d: EvidenceData): string[] => {
    if (d.kind === 'price') {
      const change = ((d.end - d.start) / d.start) * 100
      return [
        t('Price at the start ({date}): {value}', { date: day(d.startDay), value: priceText(d.start, d.quote) }),
        t('Price at the end ({date}): {value}', { date: day(d.endDay), value: priceText(d.end, d.quote) }),
        t('Change: {value}%', { value: change.toFixed(2) }),
      ]
    }
    return [
      d.kind === 'arc-tvl'
        ? t('Arc TVL at that time: {value}', { value: formatCompactUsd(d.value) })
        : t('Stablecoins on Arc at that time: {value}', { value: formatCompactUsd(d.value) }),
      t('Limit in the market: {value}', { value: formatCompactUsd(d.threshold) }),
    ]
  }

  const source = rule.kind === 'price' ? 'CoinGecko' : 'DefiLlama'

  return (
    <div className="glass-inner mt-3 rounded-2xl p-4 text-sm" aria-live="polite">
      <p className="flex items-center gap-2 font-semibold" style={{ color: 'var(--ink)' }}>
        <ShieldCheck className="size-4 shrink-0" style={{ color: 'var(--accent)' }} />
        {t('Result evidence')} <span className="text-xs font-normal" style={{ color: 'var(--subtle)' }}>· {source}</span>
      </p>

      {isLoading && (
        <p className="mt-2 flex items-center gap-2 text-xs" style={{ color: 'var(--subtle)' }}>
          <Loader2 className="size-3.5 animate-spin" /> {t('Loading the source data...')}
        </p>
      )}

      {!isLoading && !data && (
        <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
          {t('The source data is not available yet. We check again every minute.')}
        </p>
      )}

      {data && (
        <div className="mt-2 space-y-1 tabular-nums">
          {lines(data).map((line) => (
            <p key={line} style={{ color: 'var(--muted)' }}>
              {line}
            </p>
          ))}
          <p className="font-semibold" style={{ color: data.yesWins ? 'var(--success)' : 'var(--danger)' }}>
            {data.yesWins ? t('The data suggests YES.') : t('The data suggests NO.')}
          </p>
          {onchain.proposedOrFinal && (
            <p className="text-xs font-semibold" style={{ color: data.yesWins === onchain.yesWins ? 'var(--success)' : 'var(--danger)' }}>
              {t('Onchain result: {side}', { side: onchain.yesWins ? t('YES') : t('NO') })}{' · '}
              {data.yesWins === onchain.yesWins
                ? t('Matches the onchain result.')
                : t('Warning: the onchain result differs from the source data.')}
            </p>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {links.map((link) => (
          <a
            key={link.url}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-8 items-center gap-1 text-xs font-semibold underline"
            style={{ color: 'var(--accent)' }}
          >
            {link.key === 'coingecko'
              ? t('Verify on CoinGecko')
              : link.key === 'defillama'
                ? t('Verify on DefiLlama')
                : t('Raw data')}
            <ExternalLink className="size-3" />
          </a>
        ))}
      </div>
    </div>
  )
}
