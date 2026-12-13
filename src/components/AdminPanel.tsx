import { ArrowLeft, TriangleAlert, Wallet } from 'lucide-react'
import { useI18n } from '@/lib/i18n'
import { shortAddress, parseQuestion, type MarketView } from '@/lib/market'
import { displayTitle } from '@/lib/questionText'
import { formatUtcLocal } from '@/lib/timeFormat'
import type { HiddenEntry } from '@/hooks/useHidden'
import type { ResolverStatus } from '@/hooks/useResolverStatus'
import { REASON_EXPLAIN, REASON_LABELS } from '@/lib/hideReasons'

/** Low balance alert for the wallet that records results. Shown at the top of the app and on the admin screen. */
export function ResolverLowBalance({ status }: { status: ResolverStatus | null | undefined }) {
  const { t } = useI18n()
  if (!status?.lowBalance) return null
  return (
    <div className="mb-4 flex items-start gap-3 rounded-2xl p-4 text-sm font-semibold" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger)' }} role="alert">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" />
      <span>
        {t('The results wallet is low on USDC: {balance} left (alert level {min}). Automatic results stop when it runs out, so add USDC for gas to {address}.', {
          balance: status.balanceUsdc,
          min: status.minBalanceUsdc,
          address: shortAddress(status.resolver),
        })}
      </span>
    </div>
  )
}

/** Admin screen: the balance of the results wallet and the markets that are hidden or flagged. */
export function AdminPanel({
  status,
  loading,
  markets,
  entries,
  busy,
  earlier,
  onHideEarlier,
  onUnhide,
  onBack,
}: {
  status: ResolverStatus | null | undefined
  loading: boolean
  markets: MarketView[]
  entries: Record<string, HiddenEntry>
  busy: boolean
  /** Markets created when betting closed 30 minutes after the start, far too early for their result time. */
  earlier: MarketView[]
  onHideEarlier: () => void
  onUnhide: (uid: string) => void
  onBack: () => void
}) {
  const { t, lang } = useI18n()
  const byUid = new Map(markets.map((m) => [m.uid, m]))
  const rows = Object.entries(entries)
  return (
    <section aria-label={t('Admin')} className="space-y-5">
      <button onClick={onBack} className="glass inline-flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]" style={{ color: 'var(--ink)' }}>
        <ArrowLeft className="size-4" /> {t('Back to markets')}
      </button>
      <h2 className="display text-3xl font-semibold tracking-tight">{t('Admin')}</h2>

      <ResolverLowBalance status={status} />

      <div className="glass rounded-3xl p-5">
        <h3 className="flex items-center gap-2 text-base font-semibold">
          <Wallet className="size-4" style={{ color: 'var(--accent)' }} /> {t('Results wallet')}
        </h3>
        {loading ? (
          <p className="mt-2 text-sm" style={{ color: 'var(--muted)' }}>{t('Loading the source data...')}</p>
        ) : !status ? (
          <p className="mt-2 text-sm" style={{ color: 'var(--muted)' }}>{t('The results wallet is not set up on this server, or its balance could not be read.')}</p>
        ) : (
          <dl className="mt-3 grid gap-3 text-sm tabular-nums sm:grid-cols-3">
            <div className="glass-inner rounded-xl px-3 py-2">
              <dt className="text-xs" style={{ color: 'var(--subtle)' }}>{t('Address')}</dt>
              <dd className="mono font-semibold">{shortAddress(status.resolver)}</dd>
            </div>
            <div className="glass-inner rounded-xl px-3 py-2">
              <dt className="text-xs" style={{ color: 'var(--subtle)' }}>{t('Balance (USDC)')}</dt>
              <dd className="font-bold" style={{ color: status.lowBalance ? 'var(--danger)' : 'var(--success)' }}>{status.balanceUsdc}</dd>
            </div>
            <div className="glass-inner rounded-xl px-3 py-2">
              <dt className="text-xs" style={{ color: 'var(--subtle)' }}>{t('Alert below (USDC)')}</dt>
              <dd className="font-semibold">{status.minBalanceUsdc}</dd>
            </div>
          </dl>
        )}
      </div>

      {earlier.length > 0 && (
        <div className="glass rounded-3xl p-5">
          <h3 className="text-base font-semibold">{t('Markets created under the earlier rule ({n})', { n: earlier.length })}</h3>
          <p className="mt-2 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
            {t(REASON_EXPLAIN['earlier-rule'] ?? '')}
          </p>
          <ul className="mt-3 space-y-1.5 text-sm">
            {earlier.map((m) => (
              <li key={m.uid} className="glass-inner rounded-xl px-3 py-2 font-medium" style={{ color: 'var(--ink)' }}>
                {displayTitle(parseQuestion(m.question).title, m.resultTime, lang)}
              </li>
            ))}
          </ul>
          <button
            disabled={busy}
            onClick={onHideEarlier}
            className="btn-primary mt-4 flex min-h-12 w-full items-center justify-center rounded-2xl text-sm font-semibold disabled:opacity-40"
          >
            {t('Hide them with the reason (one signature each)')}
          </button>
        </div>
      )}

      <div className="glass rounded-3xl p-5">
        <h3 className="text-base font-semibold">{t('Hidden or flagged markets')}</h3>
        {rows.length === 0 ? (
          <p className="mt-2 text-sm" style={{ color: 'var(--muted)' }}>{t('Nothing is hidden or flagged.')}</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {rows.map(([uid, entry]) => {
              const m = byUid.get(uid)
              return (
                <li key={uid} className="glass-inner flex flex-wrap items-center justify-between gap-3 rounded-2xl px-4 py-3 text-sm">
                  <span className="min-w-0">
                    <span className="block font-semibold" style={{ color: 'var(--ink)' }}>
                      {m ? displayTitle(parseQuestion(m.question).title, m.resultTime, lang) : uid}
                    </span>
                    <span className="block text-xs tabular-nums" style={{ color: 'var(--subtle)' }}>
                      {entry.kind === 'review' ? t('Result under review') : t('Hidden by admin')} · {t(REASON_LABELS[entry.reason])}
                      {entry.at > 0 && ` · ${formatUtcLocal(entry.at, lang)}`}
                      {entry.admin && ` · ${shortAddress(entry.admin)}`}
                    </span>
                  </span>
                  <button
                    disabled={busy}
                    onClick={() => onUnhide(uid)}
                    className="min-h-9 rounded-full px-4 text-xs font-semibold disabled:opacity-40"
                    style={{ background: 'var(--surface-strong)', color: 'var(--ink)' }}
                  >
                    {entry.kind === 'review' ? t('Remove flag') : t('Unhide')}
                  </button>
                </li>
              )
            })}
          </ul>
        )}
      </div>
    </section>
  )
}
