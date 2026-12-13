import { useState } from 'react'
import { ArrowLeft, ChevronDown, ExternalLink } from 'lucide-react'
import { useEvidence, evidenceLinks } from '@/lib/evidence'
import { T, useI18n } from '@/lib/i18n'
import { ARC_CHAIN_ID, getStatus, marketAddressFor, parseQuestion, shortAddress, type MarketView } from '@/lib/market'
import { MARKET_NOTES } from '@/lib/marketNotes'
import { evidenceText, parseRule, type ParsedRule } from '@/lib/marketData'
import { displayTitle } from '@/lib/questionText'
import { buildAddressExplorerUrl, buildTxExplorerUrl } from '@/onchain-facts'
import { tieNote } from '@/lib/evidenceLines'
import { formatRatio6, formatUsd2 } from '@/lib/priceSources'
import { formatUtcLocal } from '@/lib/timeFormat'
import { useRecords, type ResolutionRecord } from '@/hooks/useRecords'
import type { HiddenEntry } from '@/hooks/useHidden'
import { ClosingNote } from './EvidencePanel'
import { REASON_EXPLAIN, REASON_LABELS } from '@/lib/hideReasons'

const PAGE = 10

type Verdict = 'matches' | 'differs' | 'manual' | 'waiting' | 'refunded' | 'open' | 'sources-differ'

const VERDICT_STYLE: Record<Verdict, { label: string; color: string }> = {
  matches: { label: T('Matches the source'), color: 'var(--success)' },
  differs: { label: T('Differs from the source'), color: 'var(--danger)' },
  manual: { label: T('Manual check'), color: 'var(--ink-2)' },
  waiting: { label: T('Waiting for the result'), color: 'var(--ink-2)' },
  refunded: { label: T('Refunded, no result was set'), color: 'var(--ink-2)' },
  open: { label: T('Open for bets'), color: 'var(--ink-2)' },
  'sources-differ': { label: T('Sources differ, no automatic result'), color: 'var(--danger)' },
}

/** The reference of a batch market and what the resolver saw, with the time of every price. */
function BatchDetails({ rule, record, resultTime }: { rule: ParsedRule; record: ResolutionRecord | undefined; resultTime: number }) {
  const { t, lang } = useI18n()
  if (rule.kind !== 'price-window' && rule.kind !== 'stock-open') return null
  const money = (v: number | null | undefined) => (v === null || v === undefined ? '-' : rule.kind === 'price-window' && rule.quote !== 'USD' ? formatRatio6(v, rule.quote) : formatUsd2(v))
  const when = (unix: number | null | undefined) => (unix ? formatUtcLocal(unix, lang) : '-')
  const lines: string[] = []
  if (rule.kind === 'price-window') {
    lines.push(t('Reference price: {value} at {time}', { value: money(rule.reference), time: when(rule.refTime) }))
    lines.push(t('At the reference: CoinGecko {a}, DefiLlama {b}', { a: money(rule.refCoingecko), b: money(rule.refLlama) }))
  } else {
    lines.push(t('Opening price: {value}', { value: money(rule.reference) }))
  }
  if (record) {
    if (record.kind === 'price-window') {
      lines.push(t('CoinGecko at {time}: {value}', { time: when(record.coingeckoAt), value: money(record.coingecko) }))
      lines.push(t('DefiLlama at {time}: {value}', { time: when(record.llamaAt), value: money(record.llama) }))
      lines.push(t('Average used: {value}. Difference between the sources: {spread}%', { value: money(record.average), spread: record.spread === null || record.spread === undefined ? '-' : (record.spread * 100).toFixed(2) }))
    } else {
      lines.push(t('Official close: {value}', { value: money(record.close) }))
    }
  }
  return (
    <div className="glass-inner mt-3 rounded-xl px-3 py-2 text-xs leading-relaxed tabular-nums" style={{ color: 'var(--ink-2)' }}>
      {lines.map((line) => (
        <p key={line}>{line}</p>
      ))}
      {record?.status === 'resolved' && (
        <p className="font-semibold" style={{ color: 'var(--success)' }}>
          {t('Result recorded {time}', { time: when(record.at) })}
          {record.tx && (
            <>
              {' · '}
              <a href={buildTxExplorerUrl(ARC_CHAIN_ID, record.tx)} target="_blank" rel="noopener noreferrer" className="underline">
                {t('Transaction')}
              </a>
            </>
          )}
        </p>
      )}
      {record?.status === 'skipped' && (
        <p className="font-semibold" style={{ color: 'var(--danger)' }}>
          {t('Not resolved {time}: the two sources differ by more than 0.5%. The 3 day refund applies.', { time: when(record.at) })}
        </p>
      )}
      {!record && rule.kind === 'price-window' && <p style={{ color: 'var(--subtle)' }}>{t('The result is due {time}.', { time: when(resultTime) })}</p>}
    </div>
  )
}

function Row({ m, now, review, record }: { m: MarketView; now: number; review: boolean; record: ResolutionRecord | undefined }) {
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
  const disagree = evidence.data?.kind === 'price-window' && evidence.data.disagree
  let verdict: Verdict
  if (status === 'open') verdict = 'open'
  else if (!rule) verdict = status === 'refund' ? 'refunded' : 'manual'
  else if (status === 'refund') verdict = 'refunded'
  else if (disagree) verdict = 'sources-differ'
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
        <span className="flex flex-wrap items-center gap-2">
          {review && (
            <span className="rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.06em]" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger)' }}>
              {t('Result under review')}
            </span>
          )}
          <span className="rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-[0.06em]" style={{ border: `1px solid ${style.color}`, color: style.color }}>
            {t(style.label)}
          </span>
        </span>
      </div>
      <h3 className="mt-2 text-balance text-base font-semibold" title={meta.title} style={{ color: 'var(--ink)' }}>
        {displayTitle(meta.title, resultTime, lang)}
      </h3>
      {resultTime !== null && (
        <p className="mt-1 text-xs tabular-nums" style={{ color: 'var(--subtle)' }}>
          {t('Result time: {date}', { date: formatUtcLocal(resultTime, lang) })}
        </p>
      )}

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
            {evidence.data && !disagree ? side(evidence.data.yesWins) : rule ? (ready ? (disagree ? t('Sources differ') : t('Loading the source data...')) : '-') : t('No automatic check')}
          </dd>
        </div>
      </dl>

      {rule && <BatchDetails rule={rule} record={record} resultTime={resultTime ?? m.closeTime} />}
      {rule && ready && status !== 'open' && rule.kind !== 'price-window' && rule.kind !== 'stock-open' && <ClosingNote description={text} ready />}

      <p className="mt-3 text-xs" style={{ color: 'var(--subtle)' }}>
        {tieNote(rule, t)}
      </p>

      {note && (
        <p className="mt-3 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
          {t(note)}
        </p>
      )}

      <p className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold">
        {links.map((link) => (
          <a key={link.url} href={link.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 underline" style={{ color: 'var(--ink-2)' }}>
            {link.key === 'coingecko'
              ? t('Verify on CoinGecko')
              : link.key === 'defillama'
                ? t('Verify on DefiLlama')
                : link.key === 'yahoo'
                  ? t('Verify on Yahoo Finance')
                  : link.key === 'nasdaq'
                    ? t('Verify on Nasdaq')
                    : link.key === 'fred'
                      ? t('Verify on FRED')
                      : t('Raw data')}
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

/** Markets an admin hid (they had no bets). Collapsed by default, with the reason, the date and the admin. */
function HiddenSection({ hidden }: { hidden: Array<{ m: MarketView; entry: HiddenEntry | undefined }> }) {
  const { t, lang } = useI18n()
  if (hidden.length === 0) return null
  return (
    <details className="glass mt-6 rounded-3xl p-5" open={hidden.length === 1}>
      <summary className="flex min-h-10 cursor-pointer list-none items-center justify-between gap-2 text-base font-semibold" style={{ color: 'var(--ink)' }}>
        {t('Hidden by admin ({n})', { n: hidden.length })}
        <ChevronDown className="size-4" />
      </summary>
      <ul className="mt-3 space-y-2">
        {hidden.map(({ m, entry }) => {
          const meta = parseQuestion(m.question)
          return (
            <li key={m.uid} className="glass-inner rounded-2xl px-4 py-3 text-sm">
              <p className="font-semibold" style={{ color: 'var(--ink)' }}>
                {displayTitle(meta.title, m.resultTime ?? meta.resultTime, lang)}
              </p>
              <p className="mt-0.5 text-xs tabular-nums" style={{ color: 'var(--subtle)' }}>
                {t('Market #{id}', { id: m.id + 1 })} · {t('Reason')}: {entry ? t(REASON_LABELS[entry.reason]) : '-'}
                {entry && entry.at > 0 && ` · ${formatUtcLocal(entry.at, lang)}`}
                {entry?.admin && ` · ${shortAddress(entry.admin)}`}
              </p>
              {entry && REASON_EXPLAIN[entry.reason] && (
                <p className="mt-1.5 text-xs leading-relaxed" style={{ color: 'var(--muted)' }}>
                  {t(REASON_EXPLAIN[entry.reason] ?? '')}
                </p>
              )}
            </li>
          )
        })}
      </ul>
    </details>
  )
}

/** Every market, what the contract recorded, and what the public sources say. Anyone can check it. */
export function Transparency({
  markets,
  hiddenMarkets,
  flagged,
  now,
  focusUid,
  onShowAll,
  onBack,
}: {
  markets: MarketView[]
  hiddenMarkets: Array<{ m: MarketView; entry: HiddenEntry | undefined }>
  flagged: (m: MarketView) => boolean
  now: number
  /** Opens the page on the proof of a single market (the Proof button on a market card). */
  focusUid?: string | null
  onShowAll?: () => void
  onBack: () => void
}) {
  const { t } = useI18n()
  const [limit, setLimit] = useState(PAGE)
  const records = useRecords()
  const shown = markets.slice(0, limit)
  const hiddenFocus = focusUid ? hiddenMarkets.find((h) => h.m.uid === focusUid) : undefined
  const focused = focusUid ? (markets.find((m) => m.uid === focusUid) ?? hiddenFocus?.m ?? null) : null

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
        {t('Every market of this app is read live from the blockchain and compared with the public source written in its rule. Hidden markets are listed separately with the reason.')}
      </p>
      {records.data && !records.data.persistent && (
        <p className="mt-2 max-w-2xl text-xs" style={{ color: 'var(--subtle)' }}>
          {t('The saved source prices are kept in the server memory only. Set up the key-value store to keep them for good.')}
        </p>
      )}
      {focused ? (
        <>
          <div className="glass mt-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm" style={{ color: 'var(--ink-2)' }}>
            <span>{t('Showing the proof of this market only.')}</span>
            <button
              onClick={onShowAll}
              className="min-h-9 rounded-full px-4 text-xs font-semibold"
              style={{ background: 'var(--surface-strong)', color: 'var(--ink)' }}
            >
              {t('Show all proofs')}
            </button>
          </div>
          <ul className="mt-4 space-y-4">
            <Row m={focused} now={now} review={flagged(focused)} record={records.data?.records[focused.uid]} />
          </ul>
          {hiddenFocus && <HiddenSection hidden={[hiddenFocus]} />}
        </>
      ) : (
        <>
      <ul className="mt-5 space-y-4">
        {shown.map((m) => (
          <Row key={m.uid} m={m} now={now} review={flagged(m)} record={records.data?.records[m.uid]} />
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
          <HiddenSection hidden={hiddenMarkets} />
        </>
      )}
    </section>
  )
}
