import { useEffect, useRef } from 'react'
import { AUTO_RESOLVE_DELAY_SECONDS, getStatus, resultTimeOf, type MarketView } from '@/lib/market'

const CHECK_EVERY_MS = 2000
/** While the source has no answer yet, ask again this often. */
const RETRY_EVERY_MS = 45_000

interface AutoResolveReply {
  ok?: boolean
  settled?: Array<{ version: number; id: number }>
  waiting?: Array<{ version: number; id: number; reason: string; detail?: string }>
}

/**
 * Two minutes after a market's result time: refresh the markets, then ask the server to read the official source
 * (CoinGecko or DefiLlama) and record the result. Runs for every market in the list, whichever page is open.
 * The server enforces the same two minutes, so this only decides when to ask.
 */
export function useAutoResolve(markets: MarketView[], onRefresh: () => void) {
  const marketsRef = useRef(markets)
  const refreshRef = useRef(onRefresh)
  useEffect(() => {
    marketsRef.current = markets
    refreshRef.current = onRefresh
  }, [markets, onRefresh])

  useEffect(() => {
    const lastAsked = new Map<string, number>()
    const refreshed = new Set<string>()
    const busy = new Set<string>()
    /** Markets the server cannot settle by itself (no machine-readable rule), so asking again would not help. */
    const giveUp = new Set<string>()
    const controller = new AbortController()

    const ask = async (m: MarketView) => {
      if (busy.has(m.uid)) return
      busy.add(m.uid)
      try {
        const res = await fetch('/api/auto-resolve', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ version: m.version, marketId: m.id }),
          signal: controller.signal,
        })
        const reply = res.ok ? ((await res.json()) as AutoResolveReply) : null
        if (reply?.ok && Array.isArray(reply.settled) && reply.settled.length > 0) {
          refreshRef.current()
        } else if (reply?.waiting?.some((w) => w.reason === 'no-rule' || w.reason === 'already-set' || w.reason === 'unauthorized')) {
          const blocked = reply.waiting.find((w) => w.reason === 'unauthorized')
          if (blocked) console.warn('Automatic results are off for this market:', blocked.detail ?? 'the results wallet is not allowed to resolve it')
          giveUp.add(m.uid)
          if (reply.waiting.some((w) => w.reason === 'already-set')) refreshRef.current()
        }
      } catch {
        // The server may be unreachable. The next round asks again.
      } finally {
        busy.delete(m.uid)
      }
    }

    const tick = () => {
      const nowSec = Math.floor(Date.now() / 1000)
      let refresh = false
      for (const m of marketsRef.current) {
        if (giveUp.has(m.uid) || getStatus(m, nowSec) !== 'awaiting') continue
        const due = resultTimeOf(m) + AUTO_RESOLVE_DELAY_SECONDS
        if (nowSec < due) continue
        // The moment a market becomes due, refresh the page data once, then ask for the result.
        if (!refreshed.has(m.uid)) {
          refreshed.add(m.uid)
          if (nowSec < due + 600) refresh = true
        }
        const last = lastAsked.get(m.uid) ?? 0
        if (Date.now() - last < RETRY_EVERY_MS) continue
        lastAsked.set(m.uid, Date.now())
        void ask(m)
      }
      if (refresh) refreshRef.current()
    }

    tick()
    const id = setInterval(tick, CHECK_EVERY_MS)
    return () => {
      controller.abort()
      clearInterval(id)
    }
  }, [])
}
