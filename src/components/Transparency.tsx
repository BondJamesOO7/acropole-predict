import { useState } from 'react'
import { ArrowLeft, ExternalLink } from 'lucide-react'
import { useEvidence, evidenceLinks } from '@/lib/evidence'
import { T, useI18n } from '@/lib/i18n'
import { ARC_CHAIN_ID, getStatus, marketAddressFor, parseQuestion, type MarketView } from '@/lib/market'
import { MARKET_NOTES } from '@/lib/marketNotes'
import { evidenceText, parseRule } from '@/lib/marketData'
import { localizeTitle } from '@/lib/questionText'
import { buildAddressExplorerUrl } from '@/onchain-facts'
import { ClosingNote } from './EvidencePanel'

const PAGE = 10

type Verdict = 'matches' | 'differs' | 'manual' | 'waiting' | 'refunded' | 'open'

const VERDICT_STYLE: Record<Verdict, { label: string; color: string }> = {
  matches: { label: T('Matches the source'), color: 'var(--success)' },
  differs: { label: T('Differs from the source'), color: 'var(--danger)' },
  manual: { label: T('Manual check'), color: 'var(--ink-2)' },
  waiting: { label: T('Waiting for the result'), color: 'var(--ink-2)' },
  refunded: { label: T('Refunded, no result was set'), color: 'var(--ink-2)' },
  open: { label: T('Open for bets'), color: 'var(--ink-2)' },
}

function Row({ m, now }: { m: MarketView; now: number }) {
  const { t, lang } = useI18n()
  const meta = parseQuestion(m.question)
  const status = getStatus(m, now)
  const resultTime = m.resultTime ?? meta.resultTime
  const ready = now >= (resultTime ?? m.closeTime)
  const text = evidenceText(meta.title, meta.description, resultTime, m.closeTime)
  const rule = parseRule(text)
  const evidence = useEvidence(text, ready && !!rule && status !== 'open')
  const note = MARKET_NOTES[m.uid]

  const recorded = status === 'resolved' || status === 'proposed' ? m.yesWins : null
  let verdict: Verdict
  if (status === 'open') verdict = 'open'
  else if (!rule) verdict = status === 'refund' ? 'refunded' : 'manual'
  else if (status === 'refund') verdict = 'refunded'
  else if (recorded === null || !evidence.data) verdict = 'waiting'
  else verdict = evidence.data.yesWins === recorded ? 'matches' : 'differs'

  const side = (yes: boolean) => (yes ? t('YES') : t('NO'))
  const links = rule ? evidenceLinks(rule) : []
  const style = VERDICT_STYLE[verdict]

  return (
    <li className="glass rounded-3xl p-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="font-mono text-xs" style={{ color: 'var(--subtle)' }}>
          {t('Market #{id}', { id: m.id + 1 })} · v{m.version}
        </p>
        <span className="rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.06em]" style={{ border: `1px solid ${style.color}`, color: style.color }}>
          {t(style.label)}
        </span>
      </div>
      <h3 className="mt-2 text-balance text-base font-semibold" title={meta.title} style={{ color: 'var(--ink)' }}>
        {localizeTitle(meta.title, lang)}
      </h3>

      <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
        <div className="glass-inner rounded-xl px-3 py-2">
          <dt className="text-xs" style={{ color: 'var(--subtle)' }}>{t('Recorded result')}</dt>
          <dd className="font-semibold" style={{ color: 'var(--ink)' }}>
            {status === 'refund' ? t('Refund available') : recorded === null ? '-' : `${side(recorded)}${status === 'proposed' ? ` · ${t('Result proposed')}` : ''}`}
          </dd>
        </div>
        <div className="glass-inner rounded-xl px-3 py-2">
          <dt className="text-xs" style={{ color: 'var(--subtle)' }}>{t('The source says')}</dt>
          <dd className="font-semibold" style={{ color: 'var(--ink)' }}>
            {evidence.data ? side(evidence.data.yesWins) : rule ? (ready ? t('Loading the source data...') : '-') : t('No automatic check')}
          </dd>
        </div>
      </dl>

      {rule && ready && status !== 'open' && <ClosingNote description={text} ready />}

      {note && (
        <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
          {t(note)}
        </p>
      )}

      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold">
        {links.map((link) => (
          <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline" style={{ color: 'var(--ink-2)' }}>
            {link.key === 'coingecko' ? t('Verify on CoinGecko') : link.key === 'defillama' ? t('Verify on DefiLlama') : t('Raw data')}
            <ExternalLink className="size-3" />
          </a>
        ))}
        <a href={buildAddressExplorerUrl(ARC_CHAIN_ID, marketAddressFor(m.version) ?? '')} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline" style={{ color: 'var(--ink-2)' }}>
          {t('Contract')} <ExternalLink className="size-3" />
        </a>
      </p>
    </li>
  )
}

/** Every market, what the contract recorded, and what the public source says. Anyone can check it. */
export function Transparency({ markets, now, onBack }: { markets: MarketView[]; now: number; onBack: () => void }) {
  const { t } = useI18n()
  const [limit, setLimit] = useState(PAGE)
  const shown = markets.slice(0, limit)

  return (
    <section aria-label={t('Transparency')}>
      <button
        onClick={onBack}
        className="glass mb-5 inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
        style={{ color: 'var(--ink)' }}
      >
        <ArrowLeft className="size-4" /> {t('Back to markets')}
      </button>
      <h2 className="display text-3xl font-semibold tracking-tight">{t('Transparency')}</h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
        {t('Every market of this app is read live from the blockchain and compared with the public source written in its rule. Hidden markets are not listed.')}
      </p>
      <ul className="mt-5 space-y-4">
        {shown.map((m) => (
          <Row key={m.uid} m={m} now={now} />
        ))}
      </ul>
      {limit < markets.length && (
        <div className="mt-5 flex justify-center">
          <button
            onClick={() => setLimit((n) => n + PAGE)}
            className="glass min-h-11 rounded-full px-6 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
            style={{ color: 'var(--ink)' }}
          >
            {t('Show more ({n} left)', { n: markets.length - limit })}
          </button>
        </div>
      )}
    </section>
  )
}
