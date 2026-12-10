import { useState } from 'react'
import { X } from 'lucide-react'
import { useWallet } from '@/lib/wallet'
import { useI18n } from '@/lib/i18n'
import { displayTitle } from '@/lib/questionText'
import { parseQuestion, resultTimeOf, userResult, type MarketView } from '@/lib/market'
import { ResultBanner } from './ResultBanner'

const RECENT_SECONDS = 24 * 60 * 60
const MAX_SHOWN = 3

function seenKey(address: string, uid: string): string {
  return `acropole-seen:${address.toLowerCase()}:${uid}`
}

function isSeen(address: string, uid: string): boolean {
  try {
    return localStorage.getItem(seenKey(address, uid)) === '1'
  } catch {
    return false
  }
}

/**
 * A banner at the top of the page for markets you bet on that were resolved in the last day: "You Won +$12.50" or
 * "You Lost -$5.00". It stays until you close it, and remembers that in this browser.
 */
export function ResolvedBanner({ markets, now, onOpenBets }: { markets: MarketView[]; now: number; onOpenBets: () => void }) {
  const { t, lang } = useI18n()
  const { address } = useWallet()
  const [, setClosed] = useState(0)
  if (!address) return null

  const alerts = markets
    .map((m) => ({ m, r: userResult(m, now) }))
    .filter(({ m, r }) => r !== null && r.kind !== 'refund' && now - resultTimeOf(m) < RECENT_SECONDS && !isSeen(address, m.uid))
  if (alerts.length === 0) return null

  const close = (uid: string) => {
    try {
      localStorage.setItem(seenKey(address, uid), '1')
    } catch {
      // The banner just comes back after a reload.
    }
    setClosed((n) => n + 1)
  }

  return (
    <div className="sticky top-2 z-30 mb-4 space-y-2" role="region" aria-label={t('Resolved markets')}>
      {alerts.slice(0, MAX_SHOWN).map(({ m, r }) =>
        r ? (
          <div key={m.uid} className="rounded-3xl p-1.5 shadow-xl" style={{ background: 'var(--bg, #090d16)', border: '1px solid var(--border)' }}>
            <ResultBanner kind={r.kind} net={r.net} final={r.final} finalizesAt={m.finalizesAt} now={now} note={displayTitle(parseQuestion(m.question).title, resultTimeOf(m), lang)} />
            <div className="mt-1.5 flex items-center justify-end gap-1.5 px-1">
              <button
                type="button"
                onClick={() => {
                  onOpenBets()
                  close(m.uid)
                }}
                className="rounded-full px-3 py-1 text-xs font-semibold"
                style={{ background: 'var(--surface-strong)', color: 'var(--ink)' }}
              >
                {t('My bets')}
              </button>
              <button
                type="button"
                onClick={() => close(m.uid)}
                aria-label={t('Close')}
                className="flex size-7 items-center justify-center rounded-full"
                style={{ background: 'var(--surface-strong)', color: 'var(--ink)' }}
              >
                <X className="size-3.5" />
              </button>
            </div>
          </div>
        ) : null,
      )}
      {alerts.length > MAX_SHOWN && (
        <p className="text-center text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>
          {t('{n} more resolved markets in My bets', { n: alerts.length - MAX_SHOWN })}
        </p>
      )}
    </div>
  )
}
