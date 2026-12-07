import { Clock, ScanSearch, ShieldCheck } from 'lucide-react'
import { T, useI18n } from '@/lib/i18n'

// The claims here match what the contract and the app really do. Settlement is not automatic: the creator or the
// resolver sets the result from a public source written in the market, and the owner can correct it for 2 hours.
const ITEMS = [
  {
    icon: ShieldCheck,
    title: T('Non-custodial USDC'),
    detail: T('Your bets stay in the smart contract until the result is final. The owner cannot withdraw them.'),
  },
  {
    icon: ScanSearch,
    title: T('Settled from public sources'),
    detail: T('Results follow CoinGecko, DefiLlama, Yahoo Finance (Nasdaq) and FRED. Every market shows how to check it, and the owner can fix a mistake for 2 hours.'),
  },
  {
    icon: Clock,
    title: T('72h refund'),
    detail: T('If no result is set within 72 hours after the result time, everyone can take back 100% of their bet.'),
  },
]

/** Three short promises, written so every one of them is true for the contract that is live. */
export function TrustStrip() {
  const { t } = useI18n()
  return (
    <ul className="mb-6 grid gap-3 md:grid-cols-3" aria-label={t('Why you can trust it')}>
      {ITEMS.map(({ icon: Icon, title, detail }, index) => (
        <li key={title} className="glass rounded-2xl p-4">
          <p className="flex items-center gap-2.5 text-sm font-bold" style={{ color: 'var(--ink)' }}>
            <span
              className="rounded-md px-1.5 py-0.5 font-mono text-[11px] font-bold tabular-nums"
              style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}
              aria-hidden="true"
            >
              {String(index + 1).padStart(2, '0')}
            </span>
            <Icon className="size-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
            {t(title)}
          </p>
          <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
            {t(detail)}
          </p>
        </li>
      ))}
    </ul>
  )
}
