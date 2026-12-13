import { Sheet } from './Sheet'
import { T, useI18n } from '@/lib/i18n'

const STEPS: { title: string; detail: string }[] = [
  {
    title: T('Pick or create a question'),
    detail: T('Anyone can create a market. The question, the source of the result and the times are written in the market.'),
  },
  {
    title: T('Bet YES or NO'),
    detail: T('Every bet goes into a pool. The odds are the share of money on each side. There is no fee.'),
  },
  {
    title: T('Creators add opening liquidity'),
    detail: T('A creator may put the same amount on YES and NO so the market does not open empty. It is shown on the market as creator liquidity, and it can win or lose like any bet.'),
  },
  {
    title: T('Betting ends early'),
    detail: T('Betting closes at least 2 hours before the result time, so nobody bets knowing the answer.'),
  },
  {
    title: T('The result is set'),
    detail: T('The creator, or the resolver, sets the result from the source written in the market. For 2 hours, the owner can correct a mistake.'),
  },
  {
    title: T('Claim your winnings'),
    detail: T('Winners share the pool in proportion to their bets. If nobody sets a result within 3 days, or nobody bet on the winner, everyone gets their bet back.'),
  },
  {
    title: T('Break-even and refunds'),
    detail: T('Break-even: your bets cancel out (for example the same amount on YES and NO) or nobody bet against you, so you get back exactly what you staked. Refund: if nobody bet on the winning side, or no result is set within 3 days, every bet is returned in full. In both cases you claim the money like any payout. There is no fee.'),
  },
  {
    title: T('Test USDC only'),
    detail: T('The Arc Testnet has no real value. Use a test wallet and never share a private key or recovery phrase.'),
  },
]

/** A short, plain explanation for people who have never used a prediction market. */
export function HowItWorksSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useI18n()
  return (
    <Sheet open={open} title={t('How it works')} onClose={onClose}>
      <p className="text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
        {t('Acropole Predict is a prediction market on the Arc Testnet. You bet test USDC on YES or NO. Nothing here is real money.')}
      </p>
      <ol className="mt-4 space-y-3">
        {STEPS.map((step, index) => (
          <li key={step.title} className="glass-inner flex gap-3 rounded-2xl p-4">
            <span
              className="flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold tabular-nums"
              style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
              aria-hidden="true"
            >
              {index + 1}
            </span>
            <div>
              <p className="font-semibold" style={{ color: 'var(--ink)' }}>
                {t(step.title)}
              </p>
              <p className="mt-0.5 text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
                {t(step.detail)}
              </p>
            </div>
          </li>
        ))}
      </ol>
    </Sheet>
  )
}
