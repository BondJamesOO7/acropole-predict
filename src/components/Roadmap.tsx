import { ArrowLeft, Check, CircleDashed, Hammer } from 'lucide-react'
import { T, useT } from '@/lib/i18n'

type Status = 'live' | 'built' | 'planned'

interface Item {
  title: string
  detail: string
  status: Status
}

interface Phase {
  name: string
  label: string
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
    ],
  },
  {
    name: T('Phase 2'),
    label: T('Circle products in the user journey'),
    items: [
      {
        title: T('Bridge USDC into Arc with Circle App Kit (CCTP)'),
        detail: T('Bring test USDC from Base, Ethereum or Arbitrum testnets to Arc with Circle\'s Forwarding Service.'),
        status: 'built',
      },
      {
        title: T('Passkey wallets with Circle Modular Wallets'),
        detail: T('Sign in with a fingerprint or face, no extension and no gas fees. Needs a Circle client key to switch on.'),
        status: 'built',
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
        title: T('Trusted result sources'),
        detail: T('Move from creator-set results to a disputable result flow with a challenge window.'),
        status: 'planned',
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
      {
        title: T('Market templates for fast resolution'),
        detail: T('One-tap 24 hour markets (price up or down, on-chain stats) to keep volume steady.'),
        status: 'planned',
      },
    ],
  },
  {
    name: T('Phase 4'),
    label: T('Ready for real money'),
    items: [
      {
        title: T('Independent security audit'),
        detail: T('Third-party review of the market contract before any mainnet use.'),
        status: 'planned',
      },
      {
        title: T('Protocol fee and admin safety'),
        detail: T('Optional small fee, multisig-controlled pause and timelock, published on the roadmap before launch.'),
        status: 'planned',
      },
      {
        title: T('Portfolio view with Zerion on mainnet'),
        detail: T('On mainnet, show balances and activity with Zerion (USDC, EURC, cirBTC and more). Today the wallet panel already reads Arc mainnet balances.'),
        status: 'planned',
      },
      {
        title: T('Mainnet deployment'),
        detail: T('Deployed and operated by the project owner after the audit. Not part of the testnet demo.'),
        status: 'planned',
      },
    ],
  },
]

const STACK = [
  [T('Arc'), T('Settlement layer. USDC is the gas token, fees are predictable.')],
  [T('USDC'), T('Every bet, payout and refund.')],
  [T('Circle App Kit (CCTP)'), T('Onboarding liquidity from other chains. Goal: any network Circle connects to Arc.')],
  [T('Circle Modular Wallets'), T('Passkey accounts with sponsored gas.')],
  [T('Circle Gateway'), T('Planned: one USDC balance across chains.')],
] as const

const STATUS: Record<Status, { label: string; color: string; Icon: typeof Check }> = {
  live: { label: T('Live on testnet'), color: 'var(--success)', Icon: Check },
  built: { label: T('Built, needs setup to test'), color: 'var(--accent)', Icon: Hammer },
  planned: { label: T('Planned'), color: 'var(--subtle)', Icon: CircleDashed },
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
              <span className="text-xs font-semibold uppercase tracking-[0.1em]" style={{ color: 'var(--subtle)' }}>
                {t(phase.name)}
              </span>
              <h3 className="display text-xl font-semibold">{t(phase.label)}</h3>
            </div>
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
