import { useMemo } from 'react'
import { useBetEvents } from '@/hooks/useBetEvents'
import { useT } from '@/lib/i18n'
import type { MarketView } from '@/lib/market'
import { AnimatedNumber } from './AnimatedNumber'

/** Numbers read from the blockchain, not typed by hand. */
export function StatsBar({ markets }: { markets: MarketView[] }) {
  const t = useT()
  const events = useBetEvents()

  const { wallets, volumeUsdc } = useMemo(() => {
    const people = new Set<string>()
    for (const m of markets) people.add(m.creator.toLowerCase())
    for (const e of events.data?.events ?? []) people.add(e.user.toLowerCase())
    const rawVolume = markets.reduce((sum, m) => sum + m.totalYes + m.totalNo, 0n)
    return { wallets: people.size, volumeUsdc: Number(rawVolume) / 1_000_000 }
  }, [markets, events.data])

  return (
    <dl className="glass mb-4 grid grid-cols-2 gap-px overflow-hidden rounded-2xl sm:grid-cols-4" style={{ background: 'var(--border)' }}>
      <div className="px-4 py-3" style={{ background: 'var(--surface)' }}>
        <dt className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('Markets')}
        </dt>
        <dd className="mt-0.5 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          <AnimatedNumber value={markets.length} />
        </dd>
      </div>

      <div className="px-4 py-3" style={{ background: 'var(--surface)' }}>
        <dt className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('Wallets')}
        </dt>
        <dd className="mt-0.5 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          <AnimatedNumber value={wallets} />
        </dd>
      </div>

      <div className="px-4 py-3" style={{ background: 'var(--surface)' }}>
        <dt className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('Total bet (USDC)')}
        </dt>
        <dd className="mt-0.5 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          <AnimatedNumber value={volumeUsdc} decimals={volumeUsdc % 1 === 0 ? 0 : 2} />
        </dd>
      </div>

      <div className="px-4 py-3" style={{ background: 'var(--surface)' }}>
        <dt className="text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('Settlement')}
        </dt>
        <dd className="mt-0.5 flex items-center gap-2 text-base font-bold tabular-nums" style={{ color: 'var(--ink)' }}>
          <span className="relative flex size-2">
            <span
              className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-75"
              style={{ background: 'var(--success)' }}
            />
            <span className="relative inline-flex size-2 rounded-full" style={{ background: 'var(--success)' }} />
          </span>
          <span>{t('USDC on Arc')}</span>
        </dd>
      </div>
    </dl>
  )
}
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
