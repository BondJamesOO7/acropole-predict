import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { MotionConfig, motion } from 'framer-motion'
import { useQueryClient } from '@tanstack/react-query'
import { erc20Abi } from 'viem'
import { useReadContract } from 'wagmi'
import { useGetTestUsdc } from './hooks/useGetTestUsdc'
import { ConnectKitButton } from 'connectkit'
import { Fingerprint, Moon, Sun, TriangleAlert } from 'lucide-react'
import { useTheme } from './lib/theme'
import { T, useT } from './lib/i18n'
import { LanguageSwitcher } from './components/LanguageSwitcher'
import { ActivityFeed } from './components/ActivityFeed'
import { MarketDataStrip } from './components/MarketDataStrip'
import { BetSheet } from './components/BetSheet'
import { NetworkSheet } from './components/NetworkSheet'
import { PasskeySheet } from './components/PasskeySheet'
import { Roadmap } from './components/Roadmap'
import { AppLogo } from './components/AppLogo'
import { usePasskey } from './lib/passkey'
import { LeaderboardSheet } from './components/LeaderboardSheet'
import { CreateSheet } from './components/CreateSheet'
import { Footer } from './components/Footer'
import { MarketCard } from './components/MarketCard'
import { MyBets } from './components/MyBets'
import { WalletPanel } from './components/WalletPanel'
import { useMarkets } from './hooks/useMarkets'
import { useNow } from './hooks/useNow'
import { countBettorsByMarket, useBetEvents } from './hooks/useBetEvents'
import { ARC_CHAIN_ID, CATEGORIES, CATEGORY_LABELS, CURRENT_VERSION, MARKET_ADDRESS, USDC_ADDRESS, getStatus, parseQuestion, type Category, type MarketView } from './lib/market'

// The bridge pulls in Circle App Kit, a large bundle, so it loads only when opened.
const BridgeSheet = lazy(() => import('./components/BridgeSheet').then((m) => ({ default: m.BridgeSheet })))

type Filter = 'all' | 'open' | 'pending' | 'settled' | 'mine'

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: T('All') },
  { id: 'open', label: T('Open') },
  { id: 'pending', label: T('Awaiting resolution') },
  { id: 'settled', label: T('Settled') },
  { id: 'mine', label: T('My bets') },
]

/** A market link carries "<version>-<id>". A plain number is a market from the first contract. */
/** Refresh this long after a market's result time. */
const REFRESH_AFTER_RESULT_SECONDS = 5 * 60
/** Timers longer than this are not set (browsers cap very long timers). */
const MAX_TIMER_SECONDS = 20 * 24 * 60 * 60

function initialFocus(): string | null {
  const raw = new URLSearchParams(window.location.search).get('market')
  if (raw === null) return null
  if (/^[12]-\d+$/.test(raw)) return raw
  return /^\d+$/.test(raw) ? `1-${raw}` : null
}

export default function App() {
  const t = useT()
  const now = useNow()
  const queryClient = useQueryClient()
  const betEvents = useBetEvents()
  const { theme, toggle: toggleTheme } = useTheme()
  const { markets, total, roles, isLoading, isError, refetchAll } = useMarkets()
  const [filter, setFilter] = useState<Filter>('all')
  const [creating, setCreating] = useState(false)
  const [leaderboard, setLeaderboard] = useState(false)
  const [bridging, setBridging] = useState(false)
  const [passkeyOpen, setPasskeyOpen] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [view, setView] = useState<'market' | 'roadmap'>('market')
  const passkey = usePasskey()
  const [category, setCategory] = useState<Category | 'all'>('all')
  const [focusId, setFocusId] = useState<string | null>(initialFocus)
  const [bet, setBet] = useState<{ market: MarketView; isYes: boolean } | null>(null)

  const bettors = useMemo(() => countBettorsByMarket(betEvents.data?.events ?? []), [betEvents.data])
  const bettorsReady = !!betEvents.data

  const refreshAll = () => {
    refetchAll()
    void queryClient.invalidateQueries({ queryKey: ['bet-events'] })
  }

  // A brand new passkey wallet has no coins, so it gets a small welcome amount of test USDC once, when the
  // automatic faucet is on. Wallets that already have coins are never touched.
  const faucet = useGetTestUsdc()
  const passkeyBalance = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: passkey.address ? [passkey.address] : undefined,
    chainId: ARC_CHAIN_ID,
    query: { enabled: !!passkey.address },
  })
  useEffect(() => {
    const address = passkey.address
    if (!address || !faucet.auto || passkeyBalance.data !== 0n) return
    try {
      const flag = `acropole-welcome-drip:${address.toLowerCase()}`
      if (localStorage.getItem(flag)) return
      localStorage.setItem(flag, '1')
    } catch {
      return
    }
    void faucet.run(address)
    // faucet.run is recreated on every render, so it is left out on purpose.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passkey.address, faucet.auto, passkeyBalance.data])

  // Keep the latest refresh function for timers and listeners that are set up only once.
  const refreshRef = useRef(refreshAll)
  refreshRef.current = refreshAll

  const refreshResults = () => {
    refreshRef.current()
    // Only look again for source data that was missing; numbers already found never change.
    void queryClient.invalidateQueries({ queryKey: ['evidence'], predicate: (q) => !q.state.data })
  }

  // Five minutes after a market reaches its result time, refresh on its own so the result and the outcome of
  // every bet show up without anyone touching the page.
  const firedRef = useRef(new Set<number>())
  useEffect(() => {
    const nowSec = Math.floor(Date.now() / 1000)
    let next: number | null = null
    for (const m of markets) {
      if (m.resolved || m.refundable) continue
      const base = m.resultTime ?? parseQuestion(m.question).resultTime ?? m.closeTime
      const target = base + REFRESH_AFTER_RESULT_SECONDS
      if (target > nowSec && !firedRef.current.has(target) && (next === null || target < next)) next = target
    }
    if (next === null || next - nowSec > MAX_TIMER_SECONDS) return
    const target = next
    const timer = setTimeout(() => {
      firedRef.current.add(target)
      refreshResults()
      toast.info(t('Results refreshed'))
    }, (target - nowSec) * 1000 + 500)
    return () => clearTimeout(timer)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [markets])

  // When the person comes back to the tab, load the newest results straight away.
  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshResults()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const visible = markets.filter((m) => {
    const status = getStatus(m, now)
    if (category !== 'all' && parseQuestion(m.question).category !== category) return false
    if (filter === 'open') return status === 'open'
    if (filter === 'pending') return status === 'awaiting' || status === 'proposed'
    if (filter === 'settled') return status === 'resolved' || status === 'refund'
    return true
  })

  const focusReady = focusId !== null && markets.some((m) => m.uid === focusId)
  useEffect(() => {
    if (focusId === null || !focusReady) return
    document.getElementById(`market-${focusId}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    const timer = setTimeout(() => setFocusId(null), 5000)
    return () => clearTimeout(timer)
  }, [focusId, focusReady])

  const showCreated = (id: number | null) => {
    refreshAll()
    if (id === null) return
    setFilter('all')
    setCategory('all')
    const uid = `${CURRENT_VERSION}-${id}`
    setFocusId(uid)
    window.history.replaceState(null, '', `?market=${uid}`)
  }

  return (
    <MotionConfig reducedMotion="user">
    <div className="mx-auto min-h-dvh max-w-6xl px-4 pb-24 pt-6">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3 sm:gap-4">
          <AppLogo className="size-16 shrink-0 sm:size-[4.5rem]" />
          <div>
            <h1 className="display text-balance text-3xl font-bold sm:text-4xl">Acropole Predict</h1>
            <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>
              {t("Bet USDC on YES or NO. Winners share the losing side's pool.")}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={toggleTheme}
            aria-label={theme === 'dark' ? t('Switch to light theme') : t('Switch to dark theme')}
            title={theme === 'dark' ? t('Light theme') : t('Dark theme')}
            className="glass flex size-11 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--hover)]"
            style={{ color: 'var(--ink)' }}
          >
            {theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
          </button>
          <button
            onClick={() => setView(view === 'roadmap' ? 'market' : 'roadmap')}
            aria-pressed={view === 'roadmap'}
            className="glass flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
            style={{ color: 'var(--ink)' }}
          >
            {t('Roadmap')}
          </button>
          <button
            onClick={() => setPasskeyOpen(true)}
            className="glass flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
            style={{ color: 'var(--ink)' }}
          >
            <Fingerprint className="size-4" />
            {passkey.address ? `${passkey.address.slice(0, 6)}...${passkey.address.slice(-4)}` : t('Passkey login')}
          </button>
          {!passkey.address && <ConnectKitButton />}
          <LanguageSwitcher />
        </div>
      </header>

      {!MARKET_ADDRESS && (
        <div
          className="glass mb-6 flex items-start gap-3 rounded-2xl p-4 text-sm"
          style={{ borderColor: 'var(--danger)' }}
        >
          <TriangleAlert className="mt-0.5 size-4 shrink-0" style={{ color: 'var(--danger)' }} />
          <span>{t('Contract address missing. Set VITE_MARKET_ADDRESS in .env and restart the dev server.')}</span>
        </div>
      )}

      {view === 'roadmap' ? (
        <Roadmap onBack={() => setView('market')} />
      ) : (
      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        <WalletPanel
          markets={markets}
          total={total}
          onCreate={() => setCreating(true)}
          onLeaderboard={() => setLeaderboard(true)}
          onBridge={() => setBridging(true)}
          onSetup={() => setSetupOpen(true)}
        />

        <main>
          <MarketDataStrip />

          <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={t('Filter markets')}>
            {FILTERS.map((f) => (
              <button
                key={f.id}
                role="tab"
                aria-selected={filter === f.id}
                onClick={() => setFilter(f.id)}
                className="min-h-10 shrink-0 rounded-full px-4 text-sm font-semibold transition-colors"
                style={{
                  background: filter === f.id ? 'var(--accent)' : 'var(--surface)',
                  color: filter === f.id ? 'var(--accent-ink)' : 'var(--ink-2)',
                  border: '1px solid var(--border)',
                }}
              >
                {t(f.label)}
              </button>
            ))}
          </div>

          {filter === 'mine' ? (
            <MyBets markets={markets} now={now} onChanged={refreshAll} />
          ) : (
            <>
          <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t('Filter by category')}>
            {(['all', ...CATEGORIES] as const).map((c) => (
              <button
                key={c}
                onClick={() => setCategory(c)}
                aria-pressed={category === c}
                className="min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold transition-colors"
                style={{
                  background: category === c ? 'var(--surface-strong)' : 'transparent',
                  color: category === c ? 'var(--ink)' : 'var(--subtle)',
                  border: `1px solid ${category === c ? 'var(--border-strong)' : 'var(--border)'}`,
                }}
              >
                {c === 'all' ? t('All categories') : t(CATEGORY_LABELS[c])}
              </button>
            ))}
          </div>

          {isLoading && (
            <div className="space-y-4" aria-busy="true">
              <p className="sr-only">{t('Loading markets from Arc Testnet...')}</p>
              {[0, 1].map((i) => (
                <div key={i} className="glass animate-pulse space-y-4 rounded-3xl p-6" aria-hidden="true">
                  <div className="h-4 w-24 rounded-full" style={{ background: 'var(--surface-strong)' }} />
                  <div className="h-7 w-3/4 rounded-xl" style={{ background: 'var(--surface-strong)' }} />
                  <div className="h-4 w-full rounded-full" style={{ background: 'var(--surface-strong)' }} />
                  <div className="h-24 rounded-2xl" style={{ background: 'var(--inner-bg)' }} />
                </div>
              ))}
            </div>
          )}

          {isError && !isLoading && (
            <div className="glass rounded-3xl p-6 text-sm" style={{ color: 'var(--muted)' }}>
              {t('Could not load markets. Check your connection.')}{' '}
              <button onClick={refreshAll} className="font-semibold underline" style={{ color: 'var(--accent)' }}>
                {t('Try again')}
              </button>
            </div>
          )}

          {!isLoading && !isError && visible.length === 0 && (
            <div className="glass rounded-3xl p-10 text-center">
              <p className="display text-xl font-semibold">
                {total === 0 ? t('No markets yet') : t('Nothing here')}
              </p>
              <p className="mx-auto mt-1 max-w-xs text-sm" style={{ color: 'var(--muted)' }}>
                {total === 0
                  ? t('Create the first market and let people bet on the answer.')
                  : t('No markets match this filter right now.')}
              </p>
            </div>
          )}

          <div className="space-y-4">
            {visible.map((m, index) => (
              <motion.div
                key={m.uid}
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1], delay: Math.min(index, 5) * 0.045 }}
              >
                <MarketCard
                  data={m}
                  now={now}
                  roles={roles[m.version]}
                  bettors={bettorsReady ? (bettors.get(m.uid) ?? 0) : undefined}
                  highlight={focusId === m.uid}
                  onBet={(market, isYes) => setBet({ market, isYes })}
                  onChanged={refreshAll}
                />
              </motion.div>
            ))}
          </div>
            </>
          )}

          <ActivityFeed markets={markets} now={now} />
        </main>
      </div>
      )}

      <Footer />

      <NetworkSheet open={setupOpen} onClose={() => setSetupOpen(false)} />
      <PasskeySheet open={passkeyOpen} onClose={() => setPasskeyOpen(false)} />
      {bridging && (
        <Suspense fallback={null}>
          <BridgeSheet open onClose={() => setBridging(false)} onBridged={refreshAll} />
        </Suspense>
      )}
      <LeaderboardSheet open={leaderboard} onClose={() => setLeaderboard(false)} />
      <CreateSheet open={creating} onClose={() => setCreating(false)} onCreated={showCreated} />
      <BetSheet
        target={bet}
        onClose={() => setBet(null)}
        onDone={refreshAll}
        onViewBets={() => setFilter('mine')}
      />
    </div>
    </MotionConfig>
  )
}
