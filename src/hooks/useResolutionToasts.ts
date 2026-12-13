import { useEffect, useRef } from 'react'
import { toast } from 'sonner'
import { tr } from '@/lib/i18n'
import { EVEN_TEXT } from '@/lib/evenText'
import { evenReasonOf, formatCents, getStatus, parseQuestion, userResult, type MarketStatus, type MarketView } from '@/lib/market'
import { localizeTitle } from '@/lib/questionText'
import { getLang } from '@/lib/i18n'
import { useWallet } from '@/lib/wallet'

/**
 * Tells the user the moment a market they were watching gets its result: "You Won +$12.50", "You Lost -$5.00",
 * or a plain "Market resolved" for markets without their bets. The first load only records what is already settled.
 */
export function useResolutionToasts(markets: MarketView[]) {
  const { address } = useWallet()
  const previous = useRef<Map<string, MarketStatus> | null>(null)

  useEffect(() => {
    if (markets.length === 0) return
    const nowSec = Math.floor(Date.now() / 1000)
    const next = new Map<string, MarketStatus>()
    for (const m of markets) next.set(m.uid, getStatus(m, nowSec))
    const before = previous.current
    previous.current = next
    if (!before) return

    for (const m of markets) {
      const was = before.get(m.uid)
      const is = next.get(m.uid)
      const justSettled = (was === 'open' || was === 'awaiting') && (is === 'proposed' || is === 'resolved')
      if (!justSettled) continue
      const title = localizeTitle(parseQuestion(m.question).title, getLang())
      const result = userResult(m, nowSec)
      if (result?.kind === 'won') toast.success(tr('You Won +${amount}', { amount: formatCents(result.net) }), { description: title, duration: 12000 })
      else if (result?.kind === 'lost') toast.error(tr('You Lost -${amount}', { amount: formatCents(result.net) }), { description: title, duration: 12000 })
      else if (result?.kind === 'even') {
        // The creator's opening liquidity is not announced: it just comes back.
        const reason = evenReasonOf(m, address)
        if (reason !== 'creator') toast.info(tr('Break-even'), { description: `${title}. ${tr(EVEN_TEXT[reason])}`, duration: 12000 })
      }
      else if (result) toast.info(tr('Market resolved'), { description: title, duration: 8000 })
      else toast.info(tr('Market resolved: {side}', { side: m.yesWins ? tr('YES') : tr('NO') }), { description: title, duration: 6000 })
    }
  }, [markets, address])
}
