import { Droplets } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { formatUsdc } from '@/onchain-money'
import type { CreatorStake } from '@/hooks/useBetEvents'

/**
 * Says openly what the market creator has put on each side. A creator who bets on both sides is adding opening
 * liquidity so the market does not start empty. It is a normal bet that can win or lose, never a hidden position.
 */
export function CreatorLiquidity({ stake }: { stake: CreatorStake }) {
  const t = useT()
  if (stake.yes === 0n && stake.no === 0n) return null
  const both = stake.yes > 0n && stake.no > 0n
  return (
    <div
      className="mt-3 flex items-start gap-2.5 rounded-2xl px-3.5 py-2.5 text-xs leading-snug"
      style={{ background: 'var(--surface-strong)', border: '1px solid var(--border)', color: 'var(--ink-2)' }}
    >
      <Droplets className="mt-0.5 size-4 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
      <div>
        <p className="font-semibold" style={{ color: 'var(--ink)' }}>
          {both ? t('Creator liquidity') : t('Creator bet')}
          <span className="ml-2 font-bold tabular-nums">
            {stake.yes > 0n && <span style={{ color: 'var(--success)' }}>{t('{amount} on YES', { amount: formatUsdc(stake.yes) })}</span>}
            {both && <span style={{ color: 'var(--subtle)' }}> · </span>}
            {stake.no > 0n && <span style={{ color: 'var(--danger)' }}>{t('{amount} on NO', { amount: formatUsdc(stake.no) })}</span>}
          </span>
        </p>
        <p className="mt-0.5">
          {both
            ? t('Put in by the creator on both sides so the market does not open empty. It is a normal bet and can win or lose.')
            : t('The creator bet on this market too. It is shown here so everyone can see it.')}
        </p>
      </div>
    </div>
  )
}
