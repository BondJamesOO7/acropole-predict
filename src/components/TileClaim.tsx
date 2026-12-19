import { Check, Loader2, Lock } from 'lucide-react'
import { toast } from 'sonner'
import { useTx } from '@/hooks/useTx'
import { useT } from '@/lib/i18n'
import { formatCountdown, marketFor, userResult, type MarketView } from '@/lib/market'
import { formatUsdc } from '@/onchain-money'

/**
 * The Claim button, right on the market tile, for anybody who has money to take from that market. Before payouts open it
 * says when they will, so nobody has to open the details to find out.
 */
export function TileClaim({ m, now, onChanged }: { m: MarketView; now: number; onChanged: () => void }) {
  // Cheap checks first: most tiles have nothing to claim, and they should not carry a transaction hook.
  const settled = m.resolved || m.proposed || m.refundable
  if (!settled || m.yesStake + m.noStake === 0n) return null
  return <ClaimInner m={m} now={now} onChanged={onChanged} />
}

function ClaimInner({ m, now, onChanged }: { m: MarketView; now: number; onChanged: () => void }) {
  const t = useT()
  const claimTx = useTx(() => {
    toast.success(t('USDC sent to your wallet'))
    onChanged()
  })
  const result = userResult(m, now)
  if (!result || result.kind === 'lost') return null
  const busy = claimTx.isPending || claimTx.isConfirming
  const claim = () => {
    const contract = marketFor(m.version)
    if (!contract.address) return
    void claimTx.send({ ...contract, functionName: 'claim', args: [BigInt(m.id)] })
  }

  if (m.payout > 0n && !m.claimed) {
    return (
      <button type="button" disabled={busy} onClick={claim} className="btn-primary flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold disabled:opacity-40">
        {busy && <Loader2 className="size-4 animate-spin" />}
        {claimTx.isPending ? t('Confirm in wallet...') : claimTx.isConfirming ? t('Confirming...') : m.refundable ? t('Take refund {amount} USDC', { amount: formatUsdc(m.payout) }) : t('Claim {amount} USDC', { amount: formatUsdc(m.payout) })}
      </button>
    )
  }
  const style = { background: 'var(--success-bg)', color: 'var(--success)', border: '1px solid var(--success-border)' }
  // Once the money was taken there is nothing left to do here: the small "Claimed" chip (ClaimedChip) says it, so the tile is back to its standard size.
  if (m.claimed) return null
  if (!result.final) {
    return (
      <span className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl text-sm font-bold opacity-80" style={style}>
        <Lock className="size-4" /> {t('Claim opens in {time}', { time: formatCountdown(Math.max(0, m.finalizesAt - now)) })}
      </span>
    )
  }
  return null
}

/** A small "Claimed" chip for the line of chips of a tile. It takes no extra row, so a claimed market is as tall as any other. */
export function ClaimedChip({ m, now }: { m: MarketView; now: number }) {
  const t = useT()
  const settled = m.resolved || m.proposed || m.refundable
  if (!settled || m.yesStake + m.noStake === 0n || !m.claimed) return null
  const result = userResult(m, now)
  if (!result || result.kind === 'lost') return null
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em]" style={{ background: 'var(--success-bg)', color: 'var(--success)', border: '1px solid var(--success-border)' }}>
      <Check className="size-3" aria-hidden="true" /> {t('Claimed')}
    </span>
  )
}
