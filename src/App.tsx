// === PARTE 1 DE 4 ===
import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react'
import { toast } from 'sonner'
import { MotionConfig, motion } from 'framer-motion'
import { useQueryClient } from '@tanstack/react-query'
import { erc20Abi } from 'viem'
import { useReadContract } from 'wagmi'
import { useGetTestUsdc } from './hooks/useGetTestUsdc'
import { ConnectKitButton } from 'connectkit'
import { Fingerprint, Moon, Search, Sun, TriangleAlert } from 'lucide-react'
import { useTheme } from './lib/theme'
import { T, localeTag, useI18n } from './lib/i18n'
import { LanguageSwitcher } from './components/LanguageSwitcher'
import { ActivityFeed } from './components/ActivityFeed'
import { MarketDataStrip } from './components/MarketDataStrip'
import { StatsBar } from './components/StatsBar'
import { Transparency } from './components/Transparency'
import { WelcomeScreen } from './components/WelcomeScreen'
import { BetSheet } from './components/BetSheet'
import { NetworkSheet } from './components/NetworkSheet'
import { PasskeySheet } from './components/PasskeySheet'
import { Roadmap } from './components/Roadmap'
import { HowItWorksSheet } from './components/HowItWorksSheet'
import { AppLogo } from './components/AppLogo'
import { usePasskey } from './lib/passkey'
import { LeaderboardSheet } from './components/LeaderboardSheet'
import { CreateSheet } from './components/CreateSheet'
import { DailyBatchSheet } from './components/DailyBatchSheet'
import { Footer } from './components/Footer'
import { MarketCard } from './components/MarketCard'
import { MobileAppModal } from './components/MobileAppModal'
import { MobileDock } from './components/MobileDock'
import { MyBets } from './components/MyBets'
import { WalletPanel } from './components/WalletPanel'
import { ASSET_TABS, assetOf, type AssetId } from './lib/assets'
import { AssetIcon } from './components/AssetIcon'
import { useHidden } from './hooks/useHidden'
import { useMarkets } from './hooks/useMarkets'
import { useNow } from './hooks/useNow'
import { countBettorsByMarket, useBetEvents } from './hooks/useBetEvents'
import { ARC_CHAIN_ID, CATEGORIES, CATEGORY_LABELS, CURRENT_VERSION, MARKET_ADDRESS, USDC_ADDRESS, getStatus, parseQuestion, type Category, type MarketView } from './lib/market'

const BridgeSheet = lazy(() => import('./components/BridgeSheet').then((m) => ({ default: m.BridgeSheet })))

type Filter = 'all' | 'open' | 'pending' | 'settled' | 'mine'

const PAGE_SIZE = 8

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: T('All') },
  { id: 'open', label: T('Open') },
  { id: 'pending', label: T('Awaiting resolution') },
  { id: 'settled', label: T('Settled') },
  { id: 'mine', label: T('My bets') },
]

const REFRESH_AFTER_RESULT_SECONDS = 5 * 60
const MAX_TIMER_SECONDS = 20 * 24 * 60 * 60

function initialFocus(): string | null {
  const raw = new URLSearchParams(window.location.search).get('market')
  if (raw === null) return null
  if (/^[12]-\d+$/.test(raw)) return raw
  return /^\d+$/.test(raw) ? `1-${raw}` : null
}

export default function App() {
  const { t, lang } = useI18n()
  const now = useNow()
  const queryClient = useQueryClient()
  const betEvents = useBetEvents()
  const { theme, toggle: toggleTheme } = useTheme()
  const { markets, total, roles, isLoading, isError, refetchAll } = useMarkets()
  const [filter, setFilter] = useState<Filter>('all')
  const [creating, setCreating] = useState(false)
  const [daily, setDaily] = useState(false)
  const [leaderboard, setLeaderboard] = useState(false)
  const [bridging, setBridging] = useState(false)
  const [passkeyOpen, setPasskeyOpen] = useState(false)
  const [setupOpen, setSetupOpen] = useState(false)
  const [view, setView] = useState<'market' | 'roadmap' | 'transparency'>('market')
  const [entered, setEntered] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false
    if (new URLSearchParams(window.location.search).has('market')) return true
    return window.sessionStorage.getItem('acropole_entered') === '1'
  })
  const passkey = usePasskey()
  const [category, setCategory] = useState<Category | 'all'>('all')
  const [asset, setAsset] = useState<AssetId | 'all'>('all')
  const [query, setQuery] = useState('')
  const [showHidden, setShowHidden] = useState(false)
  const [howOpen, setHowOpen] = useState(false)
  const [pages, setPages] = useState<{ key: string; n: number }>({ key: '', n: PAGE_SIZE })
  const [focusId, setFocusId] = useState<string | null>(initialFocus)
  const [bet, setBet] = useState<{ market: MarketView; isYes: boolean } | null>(null)
// === PARTE 2 DE 4 ===
  const enterApp = () => {
    setEntered(true)
    try {
      window.sessionStorage.setItem('acropole_entered', '1')
    } catch {}
  }
  const bettors = useMemo(() => countBettorsByMarket(betEvents.data?.events ?? []), [betEvents.data])
  const bettorsReady = !!betEvents.data

  const refreshAll = () => {
    refetchAll()
    void queryClient.invalidateQueries({ queryKey: ['bet-events'] })
  }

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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [passkey.address, faucet.auto, passkeyBalance.data])

  const refreshRef = useRef(refreshAll)
  refreshRef.current = refreshAll

  const refreshResults = () => {
    refreshRef.current()
    void queryClient.invalidateQueries({ queryKey: ['evidence'], predicate: (q) => !q.state.data })
  }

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

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshResults()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const hiddenState = useHidden()
  const listed = markets.filter((m) => !hiddenState.hidden.has(m.uid) || (hiddenState.isAdmin && showHidden))
  const notHidden = markets.filter((m) => !hiddenState.hidden.has(m.uid))
  const parsed = listed.map((m) => ({ m, q: parseQuestion(m.question) }))
  const topicCounts = new Map<Category, number>()
  for (const { q } of parsed) topicCounts.set(q.category, (topicCounts.get(q.category) ?? 0) + 1)
  const byTopic = parsed.filter(({ q }) => category === 'all' || q.category === category)
  const assetOfRow = ({ q }: (typeof parsed)[number]) => assetOf(q.title, q.description)
  const assetCounts = new Map<AssetId, number>()
  for (const row of byTopic) {
    const id = assetOfRow(row)
    if (id) assetCounts.set(id, (assetCounts.get(id) ?? 0) + 1)
  }
  const byAsset = byTopic.filter((row) => (category !== 'Crypto' && category !== 'RWA') || asset === 'all' || assetOfRow(row) === asset)
  const needle = query.trim().toLowerCase()
  const bySearch = byAsset.filter(({ q }) => needle === '' || `${q.title} ${q.description}`.toLowerCase().includes(needle))
  const statusOf = (m: MarketView) => getStatus(m, now)
  const matchesFilter = (m: MarketView, f: Filter) => {
    const status = statusOf(m)
    if (f === 'open') return status === 'open'
    if (f === 'pending') return status === 'awaiting' || status === 'proposed'
    if (f === 'settled') return status === 'resolved' || status === 'refund'
    if (f === 'mine') return m.yesStake > 0n || m.noStake > 0n
    return true
  }
  const filterCounts = Object.fromEntries(FILTERS.map((f) => [f.id, bySearch.filter(({ m }) => matchesFilter(m, f.id)).length])) as Record<Filter, number>
  const visible = bySearch.filter(({ m }) => filter !== 'mine' && matchesFilter(m, filter)).map(({ m }) => m)
  const pageKey = `${filter}|${category}|${asset}|${needle}`
  const shown = pages.key === pageKey ? pages.n : PAGE_SIZE
  const shownMarkets = visible.slice(0, shown)
// === PARTE 3 DE 4 ===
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

  if (!entered) {
    return (
      <MotionConfig reducedMotion="user">
        <WelcomeScreen onEnter={enterApp} />
      </MotionConfig>
    )
  }

  return (
    <MotionConfig reducedMotion="user">
      <div className="mx-auto min-h-dvh max-w-6xl px-4 pb-28 pt-6 md:pb-24">
        <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
          <button
            type="button"
            onClick={() => setEntered(false)}
            className="flex items-center gap-3 text-left transition-opacity hover:opacity-90 sm:gap-4"
          >
            <AppLogo className="size-16 shrink-0 sm:size-[4.5rem]" />
            <div>
              <h1 className="display text-balance text-3xl font-bold uppercase tracking-wider sm:text-4xl">Acropole</h1>
              <p className="mt-1 text-sm" style={{ color: 'var(--muted)' }}>
                {t("Bet USDC on YES or NO. Winners share the losing side's pool.")}
              </p>
            </div>
          </button>
          <div className="flex flex-wrap items-center gap-2">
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
              onClick={() => setHowOpen(true)}
              className="glass flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
              style={{ color: 'var(--ink)' }}
            >
              {t('How it works')}
            </button>
            <button
              onClick={() => setView(view === 'transparency' ? 'market' : 'transparency')}
              aria-pressed={view === 'transparency'}
              className="glass flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
              style={{ color: 'var(--ink)' }}
            >
              Proofs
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
            <MobileAppModal />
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
        ) : view === 'transparency' ? (
          <Transparency markets={notHidden} now={now} onBack={() => setView('market')} />
        ) : (
          <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
            <WalletPanel
              markets={notHidden}
              total={total}
              onCreate={() => setCreating(true)}
              onDaily={() => setDaily(true)}
              onLeaderboard={() => setLeaderboard(true)}
              onBridge={() => setBridging(true)}
              onSetup={() => setSetupOpen(true)}
            />

            <main>
              <StatsBar markets={notHidden} />
              <MarketDataStrip />
// === PARTE 4A DE 4 ===
              <div className="mb-3 flex gap-2 overflow-x-auto border-b pb-3" style={{ borderColor: 'var(--border)' }} role="tablist" aria-label={t('Filter by category')}>
                {(['all', ...CATEGORIES] as const).map((c) => {
                  const count = c === 'all' ? parsed.length : (topicCounts.get(c) ?? 0)
                  const active = category === c
                  return (
                    <button
                      key={c}
                      role="tab"
                      aria-selected={active}
                      onClick={() => {
                        setCategory(c)
                        setAsset('all')
                      }}
                      className="relative inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors"
                      style={{ color: active ? 'var(--ink)' : 'var(--subtle)' }}
                    >
                      {active && (
                        <motion.span
                          layoutId="acropole-topic-pill"
                          transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                          className="absolute inset-0 rounded-full"
                          style={{ background: 'var(--surface-strong)', border: '1px solid var(--border-strong)' }}
                        />
                      )}
                      <span className="relative z-10">{c === 'all' ? t('All topics') : t(CATEGORY_LABELS[c])}</span>
                      <span className="relative z-10 text-xs tabular-nums opacity-70">{count}</span>
                    </button>
                  )
                })}
              </div>

              {(category === 'Crypto' || category === 'RWA') && (
                <div className="mb-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t('Filter by asset')}>
                  {([{ id: 'all', name: '' }, ...[...ASSET_TABS].filter((a) => a.topic === category).sort((x, y) => (x.id === 'gold' ? t('Gold') : x.name).localeCompare(y.id === 'gold' ? t('Gold') : y.name, localeTag(lang)))] as const).map((a) => {
                    const count = a.id === 'all' ? byTopic.length : (assetCounts.get(a.id) ?? 0)
                    const active = asset === a.id
                    return (
                      <button
                        key={a.id}
                        onClick={() => setAsset(a.id)}
                        aria-pressed={active}
                        className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-semibold transition-all duration-150 active:scale-95"
                        style={{
                          background: active ? 'var(--accent)' : 'var(--surface)',
                          color: active ? 'var(--accent-ink)' : 'var(--ink-2)',
                          border: '1px solid var(--border)',
                        }}
                      >
                        {a.id !== 'all' && <AssetIcon id={a.id} size={18} />}
                        {a.id === 'all' ? (category === 'RWA' ? t('All RWA') : t('All Crypto')) : a.id === 'gold' ? t('Gold') : a.name}
                        <span className="text-xs tabular-nums opacity-70">{count}</span>
                      </button>
                    )
                  })}
                </div>
              )}

              {filter !== 'mine' && (
                <label className="glass-inner mb-3 flex min-h-11 items-center gap-2 rounded-2xl px-3 text-sm" style={{ color: 'var(--subtle)' }}>
                  <Search className="size-4 shrink-0" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={t('Search markets...')}
                    aria-label={t('Search markets...')}
                    className="w-full bg-transparent outline-none placeholder:text-[color:var(--subtle)]"
                    style={{ color: 'var(--ink)' }}
                  />
                </label>
              )}

              {hiddenState.isAdmin && hiddenState.hidden.size > 0 && filter !== 'mine' && (
                <button
                  onClick={() => setShowHidden((v) => !v)}
                  className="glass-inner mb-3 inline-flex min-h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold"
                  style={{ color: 'var(--ink-2)' }}
                >
                  {showHidden ? t('Stop showing hidden') : t('Show hidden ({n})', { n: hiddenState.hidden.size })}
                </button>
              )}
// === PARTE 4B DE 4 ===
              <div className="mb-4 flex gap-2 overflow-x-auto pb-1" role="tablist" aria-label={t('Filter markets')}>
                {FILTERS.map((f) => {
                  const active = filter === f.id
                  return (
                    <button
                      key={f.id}
                      role="tab"
                      aria-selected={active}
                      onClick={() => setFilter(f.id)}
                      className="relative inline-flex min-h-10 shrink-0 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors"
                      style={{
                        color: active ? 'var(--accent-ink)' : 'var(--ink-2)',
                        border: active ? '1px solid transparent' : '1px solid var(--border)',
                        background: active ? 'transparent' : 'var(--surface)',
                      }}
                    >
                      {active && (
                        <motion.span
                          layoutId="acropole-filter-pill"
                          transition={{ type: 'spring', stiffness: 440, damping: 34 }}
                          className="absolute inset-0 rounded-full"
                          style={{ background: 'var(--accent)' }}
                        />
                      )}
                      <span className="relative z-10">{t(f.label)}</span>
                      <span className="relative z-10 text-xs tabular-nums opacity-75">{filterCounts[f.id]}</span>
                    </button>
                  )
                })}
              </div>

              {filter === 'mine' ? (
                <MyBets markets={markets} now={now} onChanged={refreshAll} />
              ) : (
                <>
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
                    {shownMarkets.map((m, index) => (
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
                          admin={hiddenState.isAdmin ? { hidden: hiddenState.hidden.has(m.uid), busy: hiddenState.busy, onToggle: () => void hiddenState.change(m.uid, hiddenState.hidden.has(m.uid) ? 'unhide' : 'hide') } : undefined}
                          onBet={(market, isYes) => setBet({ market, isYes })}
                          onChanged={refreshAll}
                        />
                      </motion.div>
                    ))}
                  </div>

                  {visible.length > shown && (
                    <button
                      onClick={() => setPages({ key: pageKey, n: shown + PAGE_SIZE })}
                      className="glass-inner mt-4 flex min-h-12 w-full items-center justify-center rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
                      style={{ color: 'var(--ink-2)' }}
                    >
                      {t('Show more ({n} left)', { n: visible.length - shown })}
                    </button>
                  )}
                </>
              )}

              <ActivityFeed markets={markets} now={now} />
            </main>
          </div>
        )}

        <Footer />
        <MobileDock
          activeFilter={filter}
          myBetsCount={filterCounts.mine}
          hasPasskey={!!passkey.address}
          onSelectFilter={(next) => {
            setView('market')
            setFilter(next)
          }}
          onCreate={() => setCreating(true)}
          onOpenPasskey={() => setPasskeyOpen(true)}
        />

        <NetworkSheet open={setupOpen} onClose={() => setSetupOpen(false)} />
        <PasskeySheet open={passkeyOpen} onClose={() => setPasskeyOpen(false)} />
        {bridging && (
          <Suspense fallback={null}>
            <BridgeSheet open onClose={() => setBridging(false)} onBridged={refreshAll} />
          </Suspense>
        )}
        <LeaderboardSheet open={leaderboard} onClose={() => setLeaderboard(false)} />
        <HowItWorksSheet open={howOpen} onClose={() => setHowOpen(false)} />
        <CreateSheet open={creating} onClose={() => setCreating(false)} onCreated={showCreated} markets={notHidden} />
        <DailyBatchSheet open={daily} onClose={() => setDaily(false)} onCreated={showCreated} markets={notHidden} />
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
