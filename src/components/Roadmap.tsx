import { ArrowLeft, Check, CircleDashed, Hammer, Fingerprint, QrCode, Smartphone } from 'lucide-react'
import { T, useT } from '@/lib/i18n'
import { MobileAppModal } from './MobileAppModal'

type Status = 'live' | 'built' | 'planned' | 'maybe'

interface Item {
  title: string
  detail: string
  status: Status
}

interface Phase {
  name: string
  label: string
  /** A plain note shown before the items. */
  notice?: string
  items: Item[]
}

const PHASES: Phase[] = [
  {
    name: T('Phase 1'),
    label: T('Prediction market on Arc Testnet'),
    items: [
      {
        title: T('USDC prediction market contract'),
        detail: T('YES/NO markets, bets in USDC, creator-set results, automatic refunds if nobody resolves, no fees.'),
        status: 'live',
      },
      {
        title: T('Full betting app'),
        detail: T('Live odds and pools, quick-amount bets with payout preview, My bets with claims and PnL, market creation with seed liquidity.'),
        status: 'live',
      },
      {
        title: T('Live activity and leaderboard'),
        detail: T('Latest bets and top bettors read straight from onchain events.'),
        status: 'live',
      },
      {
        title: T('Install on Android and iPhone'),
        detail: T('Open Acropole on your phone from a QR code and add it to your home screen, so it works like an app. Passkey login works on mobile too.'),
        status: 'live',
      },
      {
        title: T('Automatic results, 2 minutes after the result time'),
        detail: T('Two minutes after a market reaches its result time, the app reads the official source (CoinGecko or DefiLlama), records YES or NO onchain and updates the market to Resolved. Every bettor sees at once whether they won or lost, with the amount.'),
        status: 'live',
      },
      {
        title: T('Automatic results for Nasdaq stocks, US CPI and the Fed'),
        detail: T('Nvidia, Apple, Alphabet, Tesla, Microsoft, Amazon, Meta, Coinbase and Strategy close prices come from Yahoo Finance. US CPI inflation and the Fed funds target come from FRED. No result is set by hand.'),
        status: 'live',
      },
      {
        title: T('Payouts sent automatically to winners'),
        detail: T('Today winners press Claim once the correction window ends. Next: a contract upgrade that pays winners without any action.'),
        status: 'planned',
      },
    ],
  },
  {
    name: T('Phase 2'),
    label: T('Circle products in the user journey'),
    items: [
      {
        title: T('Bridge USDC into Arc with Circle App Kit (CCTP)'),
        detail: T('Bring test USDC from Base, Ethereum or Arbitrum testnets to Arc with Circle\'s Forwarding Service.'),
        status: 'live',
      },
      {
        title: T('Passkey wallets with Circle Modular Wallets'),
        detail: T('Sign in with a fingerprint or face, no extension and no gas fees.'),
        status: 'live',
      },
      {
        title: T('Bet with USDC from any CCTP-connected network'),
        detail: T('Today you can bring test USDC from Base, Ethereum and Arbitrum testnets. Next: more networks, then one flow that bridges and bets in a single step. The list always follows the routes Circle supports to Arc.'),
        status: 'planned',
      },
      {
        title: T('Gateway unified USDC balance'),
        detail: T('Bet from one USDC balance spread across chains, without manual bridging.'),
        status: 'planned',
      },
    ],
  },
  {
    name: T('Phase 3'),
    label: T('Better markets'),
    items: [
      {
        title: T('Market templates for fast resolution'),
        detail: T('One-tap 24 hour markets (price up or down, on-chain stats) to keep volume steady.'),
        status: 'live',
      },
      {
        title: T('Automatic daily market creation'),
        detail: T('Planned: the daily markets (ETH/BTC at 00:10 UTC, the 12 hour markets at 12:00 UTC and the Nasdaq stocks a few minutes after the New York open) are created on a schedule by a separate wallet with a small balance, a daily limit and an off switch. Today the creator makes them by hand.'),
        status: 'planned',
      },
      {
        title: T('Trusted result sources'),
        detail: T('Results come from public sources (CoinGecko, DefiLlama) and are recorded automatically, with a correction window before payouts. Next: community challenges and more sources.'),
        status: 'built',
      },
      {
        title: T('More betting tokens, starting with EURC'),
        detail: T('If people ask for it, add markets that are bet and paid in EURC, kept in their own pools. It needs the official token address and a review before mainnet.'),
        status: 'planned',
      },
      {
        title: T('Stablecoin FX markets'),
        detail: T('Markets on USDC/EURC and other stablecoin rates, settled in USDC.'),
        status: 'planned',
      },
    ],
  },
  {
    name: T('Possible next steps'),
    label: '',
    notice: T('Mainnet is under consideration, not a commitment. It depends on an independent audit, legal review, funding and community interest. This project runs on testnet only.'),
    items: [
      {
        title: T('Independent security audit'),
        detail: T('Third-party review of the market contract before any mainnet use.'),
        status: 'maybe',
      },
      {
        title: T('Protocol fee and admin safety'),
        detail: T('Optional small fee, multisig-controlled pause and timelock, published on the roadmap before launch.'),
        status: 'maybe',
      },
      {
        title: T('Portfolio view with Zerion on mainnet'),
        detail: T('On mainnet, show balances and activity with Zerion (USDC, EURC, cirBTC and more). Today the wallet panel already reads Arc mainnet balances.'),
        status: 'maybe',
      },
      {
        title: T('Mainnet deployment'),
        detail: T('Deployed and operated by the project owner after the audit. Not part of the testnet demo.'),
        status: 'maybe',
      },
    ],
  },
]

const STACK = [
  [T('Arc'), T('Settlement layer. USDC is the gas token, fees are predictable.')],
  [T('USDC'), T('Every bet, payout and refund.')],
  [T('Circle App Kit (CCTP)'), T('Onboarding liquidity from other chains. Goal: any network Circle connects to Arc.')],
  [T('Circle Modular Wallets'), T('Passkey accounts: sign with a fingerprint, face or device PIN, with no extension.')],
  [T('Circle Gateway'), T('Planned: one USDC balance across chains.')],
] as const

const STATUS: Record<Status, { label: string; color: string; Icon: typeof Check }> = {
  live: { label: T('Live on testnet'), color: 'var(--success)', Icon: Check },
  built: { label: T('Built, needs setup to test'), color: 'var(--accent)', Icon: Hammer },
  planned: { label: T('Planned'), color: 'var(--subtle)', Icon: CircleDashed },
  maybe: { label: T('Planned, not guaranteed'), color: 'var(--subtle)', Icon: CircleDashed },
}

export function Roadmap({ onBack }: { onBack: () => void }) {
  const t = useT()
  return (
    <div className="space-y-8">
      <div>
        <button
          onClick={onBack}
          className="mb-4 flex min-h-11 items-center gap-2 text-sm font-semibold"
          style={{ color: 'var(--accent)' }}
        >
          <ArrowLeft className="size-4" /> {t('Back to markets')}
        </button>
        <h2 className="display text-balance text-3xl font-bold">{t('Roadmap')}</h2>
        <p className="mt-2 max-w-2xl text-pretty text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
          {t('Where this project is today and where Arc and Circle products fit in. Everything runs on Arc Testnet with test USDC. Planned items are goals, not promises.')}
        </p>
      </div>

      <section className="glass overflow-hidden rounded-3xl p-5 sm:p-8" aria-label={t('Get the app')}>
        <div className="grid items-center gap-8 md:grid-cols-[1fr_minmax(0,420px)]">
          <div>
            <span
              className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.06em]"
              style={{ background: 'var(--surface-strong)', color: 'var(--success)' }}
            >
              <Smartphone className="size-3" />
              {t('Live on testnet')}
            </span>
            <h3 className="display mt-3 text-balance text-2xl font-bold sm:text-3xl">{t('Take Acropole with you')}</h3>
            <p className="mt-2 max-w-md text-pretty text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
              {t('Install the app on your phone in a few taps. It opens full screen like any other app, with no store and no download size.')}
            </p>
            <ul className="mt-5 space-y-3 text-sm">
              {[
                { Icon: QrCode, text: t('Scan the QR code to open it on your phone') },
                { Icon: Smartphone, text: t('Add it to your home screen from Chrome or Safari') },
                { Icon: Fingerprint, text: t('Sign in with your fingerprint or face, no seed phrase') },
              ].map(({ Icon, text }) => (
                <li key={text} className="flex items-center gap-3" style={{ color: 'var(--ink-2)' }}>
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-xl" style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}>
                    <Icon className="size-4" />
                  </span>
                  {text}
                </li>
              ))}
            </ul>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:gap-4">
            <MobileAppModal platform="android" variant="tile" />
            <MobileAppModal platform="ios" variant="tile" />
          </div>
        </div>
      </section>

      <section className="glass rounded-3xl p-5 sm:p-6" aria-label={t('Arc and Circle products used')}>
        <h3 className="display text-lg font-semibold">{t('Arc and Circle in the stack')}</h3>
        <dl className="mt-3 grid gap-3 sm:grid-cols-2">
          {STACK.map(([name, role]) => (
            <div key={name} className="glass-inner rounded-2xl px-4 py-3">
              <dt className="text-sm font-semibold">{t(name)}</dt>
              <dd className="mt-0.5 text-xs" style={{ color: 'var(--muted)' }}>
                {t(role)}
              </dd>
            </div>
          ))}
        </dl>
      </section>

      <ol className="space-y-6">
        {PHASES.map((phase) => (
          <li key={phase.name}>
            <div className="mb-3 flex items-baseline gap-3">
              {phase.label ? (
                <>
                  <span className="text-xs font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--subtle)' }}>
                    {t(phase.name)}
                  </span>
                  <h3 className="display text-xl font-semibold">{t(phase.label)}</h3>
                </>
              ) : (
                <h3 className="display text-xl font-semibold">{t(phase.name)}</h3>
              )}
            </div>
            {phase.notice && (
              <p className="mb-3 rounded-2xl px-4 py-3 text-sm leading-relaxed" style={{ background: 'var(--surface-strong)', border: '1px solid var(--border)', color: 'var(--ink-2)' }} role="note">
                {t(phase.notice)}
              </p>
            )}
            <ul className="grid gap-3 md:grid-cols-3">
              {phase.items.map((item) => {
                const s = STATUS[item.status]
                return (
                  <li key={item.title} className="glass rounded-3xl p-5">
                    <span
                      className="inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.06em]"
                      style={{ background: 'var(--surface-strong)', color: s.color }}
                    >
                      <s.Icon className="size-3" />
                      {t(s.label)}
                    </span>
                    <h4 className="mt-3 text-pretty text-base font-semibold leading-snug">{t(item.title)}</h4>
                    <p className="mt-1.5 text-pretty text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
                      {t(item.detail)}
                    </p>
                  </li>
                )
              })}
            </ul>
          </li>
        ))}
      </ol>
    </div>
  )
}
