import { Suspense, lazy, useEffect, useMemo, useRef, useState, type ComponentProps } from 'react'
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
import { TestnetNotice } from './components/TestnetNotice'
import { Transparency } from './components/Transparency'
import { AdminPanel, ResolverLowBalance } from './components/AdminPanel'
import { HideReasonSheet } from './components/HideReasonSheet'
import { LadderTile } from './components/LadderTile'
import { MarketTile } from './components/MarketTile'
import { FeaturedRow } from './components/FeaturedRow'
import { MarketDetailSheet } from './components/MarketDetailSheet'
import { useResolverStatus } from './hooks/useResolverStatus'
import { HORIZONS, batchInfo, groupForFeed, type FeedBlock, type Horizon } from './lib/feedGroups'
import { CoinFrame } from './components/CoinFrame'
import { CoinSection } from './components/CoinSection'
import { problemOf } from './lib/problems'
import { COIN_SYMBOL, CRYPTO_COINS } from './lib/coinFrames'
import { HorizonSlot } from './components/HorizonSlot'
import { TileFlow } from './components/TileFlow'
import type { HideReason } from './lib/hideMessage'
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
import { useAutoResolve } from './hooks/useAutoResolve'
import { useResolutionToasts } from './hooks/useResolutionToasts'
import { ResolvedBanner } from './components/ResolvedBanner'
import { countBettorsByMarket, creatorStakes, useBetEvents } from './hooks/useBetEvents'
import { useStats } from './hooks/useStats'
import { ARC_CHAIN_ID, CATEGORIES, CATEGORY_LABELS, CURRENT_VERSION, MARKET_ADDRESS, USDC_ADDRESS, getStatus, parseQuestion, resultTimeOf, type Category, type MarketView } from './lib/market'

const BridgeSheet = lazy(() => import('./components/BridgeSheet').then((m) => ({ default: m.BridgeSheet })))

type Filter = 'all' | 'open' | 'pending' | 'settled' | 'mine'

const PAGE_SIZE = 8

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: T('All') },
  { id: 'open', label: T('Betting open') },
  { id: 'pending', label: T('Awaiting resolution') },
  { id: 'settled', label: T('Resolved') },
  { id: 'mine', label: T('My bets') },
]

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
  const [view, setView] = useState<'market' | 'roadmap' | 'transparency' | 'admin'>('market')
  const [horizon, setHorizon] = useState<Horizon>('all')
  const [sectionPages, setSectionPages] = useState<Record<string, number>>({})
  const [earlierOpen, setEarlierOpen] = useState<Record<string, boolean>>({})
  const [detailUid, setDetailUid] = useState<string | null>(null)
  // The market whose proof the Proofs tab shows on its own (the Proof button of a card).
  const [proofUid, setProofUid] = useState<string | null>(null)
  const openProof = (uid: string) => {
    setDetailUid(null)
    setProofUid(uid)
    setView('transparency')
    window.scrollTo({ top: 0 })
  }
  const [hideTarget, setHideTarget] = useState<{ uid: string; hasBets: boolean } | null>(null)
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
  const enterApp = () => {
    setEntered(true)
    try {
      window.sessionStorage.setItem('acropole_entered', '1')
    } catch {}
  }
  const creatorOf = useMemo(() => new Map(markets.map((m) => [m.uid, m.creator.toLowerCase()])), [markets])
  const siteStats = useStats()
  // The server counts every bet on the blockchain. A browser alone can only load the newest events.
  const bettors = useMemo(
    () => (siteStats.data ? new Map(Object.entries(siteStats.data.perMarket)) : countBettorsByMarket(betEvents.data?.events ?? [], creatorOf)),
    [siteStats.data, betEvents.data, creatorOf],
  )
  const seeds = useMemo(() => creatorStakes(betEvents.data?.events ?? [], creatorOf), [betEvents.data, creatorOf])

  const bettorsReady = !!siteStats.data || !!betEvents.data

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

  // Two minutes after a result time: refresh the markets, read the official source and record the result.
  useAutoResolve(markets, () => refreshRef.current())
  useResolutionToasts(markets)

  useEffect(() => {
    const onVisible = () => {
      if (document.visibilityState === 'visible') refreshResults()
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const hiddenState = useHidden()
  const resolverStatus = useResolverStatus(hiddenState.isAdmin)
  const batch = useMemo(() => new Map(markets.map((m) => [m.uid, batchInfo(m)])), [markets])
  // Bets from anybody but the creator. The creator's own opening liquidity does not stop a market from being hidden.
  const hasBets = (m: MarketView) => {
    const own = seeds.get(m.uid)
    return m.totalYes + m.totalNo > (own ? own.yes + own.no : 0n)
  }
  // A market with such bets is never fully hidden: it is flagged "Result under review" and stays visible.
  const fullyHidden = (m: MarketView) => hiddenState.hidden.has(m.uid) && !hasBets(m)
  const flagged = (m: MarketView) => hiddenState.review.has(m.uid) || (hiddenState.hidden.has(m.uid) && hasBets(m))
  const listed = markets.filter((m) => !fullyHidden(m) || (hiddenState.isAdmin && showHidden))
  const notHidden = markets.filter((m) => !fullyHidden(m))
  // Markets with a known problem that are not hidden yet. Only the admin sees them, in the Admin tab under "Hide".
  const problemMarkets = hiddenState.isAdmin
    ? markets.flatMap((m) => {
        const reason = hiddenState.entries[m.uid] ? null : problemOf(m)
        return reason ? [{ m, reason }] : []
      })
    : []
  const detailMarket = detailUid ? (markets.find((m) => m.uid === detailUid) ?? null) : null
  const hiddenMarkets = markets.filter(fullyHidden).map((m) => ({ m, entry: hiddenState.entries[m.uid] }))
  const detailCard: ComponentProps<typeof MarketCard> | null = detailMarket
    ? {
        data: detailMarket,
        now,
        roles: roles[detailMarket.version],
        bettors: bettorsReady ? (bettors.get(detailMarket.uid) ?? 0) : undefined,
        creatorStake: seeds.get(detailMarket.uid),
        review: flagged(detailMarket),
        admin: hiddenState.isAdmin
          ? {
              hidden: hiddenState.hidden.has(detailMarket.uid) || hiddenState.review.has(detailMarket.uid),
              hasBets: hasBets(detailMarket),
              busy: hiddenState.busy,
              onToggle: () => {
                if (hiddenState.hidden.has(detailMarket.uid) || hiddenState.review.has(detailMarket.uid)) void hiddenState.change(detailMarket.uid, 'unhide')
                else setHideTarget({ uid: detailMarket.uid, hasBets: hasBets(detailMarket) })
              },
            }
          : undefined,
        onBet: (market, isYes) => {
          setDetailUid(null)
          setBet({ market, isYes })
        },
        onChanged: refreshAll,
        onProof: (m) => openProof(m.uid),
      }
    : null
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
    if (f === 'pending') return status === 'awaiting'
    if (f === 'settled') return status === 'resolved' || status === 'proposed' || status === 'refund'
    if (f === 'mine') return m.yesStake > 0n || m.noStake > 0n
    return true
  }
  const matchesHorizon = (m: MarketView, h: Horizon) => {
    const info = batch.get(m.uid)
    if (h === 'all') return true
    if (h === 'stocks') return info?.kind === 'stock'
    return info?.kind === 'ladder' && String(info.hours) === h
  }
  const filterCounts = Object.fromEntries(FILTERS.map((f) => [f.id, bySearch.filter(({ m }) => matchesFilter(m, f.id)).length])) as Record<Filter, number>
  // "My bets" always counts every market where the wallet has a position, hidden or not.
  filterCounts.mine = markets.filter((m) => m.yesStake > 0n || m.noStake > 0n).length
  const horizonCounts = Object.fromEntries(HORIZONS.map((h) => [h, bySearch.filter(({ m }) => matchesFilter(m, filter) && matchesHorizon(m, h)).length])) as Record<Horizon, number>
  const visible = bySearch.filter(({ m }) => filter !== 'mine' && matchesFilter(m, filter) && matchesHorizon(m, horizon)).map(({ m }) => m)
  const blocks = groupForFeed(visible, batch)
  const pageKey = `${filter}|${category}|${asset}|${needle}|${horizon}`
  const shown = pages.key === pageKey ? pages.n : PAGE_SIZE
  const shownBlocks = blocks.slice(0, shown)
  // The daily batch filters stay visible: all of them in All topics, the four horizons in Crypto, Daily stocks in RWA.
  const horizonChips = category === 'Crypto' ? HORIZONS.filter((h) => h !== 'stocks') : category === 'RWA' ? HORIZONS.filter((h) => h === 'all' || h === 'stocks') : category === 'all' ? HORIZONS : []
  const assetOfBlock = (b: FeedBlock) => assetOf(parseQuestion(b.items[0].question).title, parseQuestion(b.items[0].question).description)
  // Inside Crypto every coin has its own section, with its markets (and their coin colour) below it.
  const coinSections =
    category === 'Crypto'
      ? [
          ...CRYPTO_COINS.filter((c) => asset === 'all' || asset === c).map((c) => ({ id: c as string, blocks: blocks.filter((b) => assetOfBlock(b) === c) })),
          ...(asset === 'all' ? [{ id: 'other', blocks: blocks.filter((b) => !(CRYPTO_COINS as readonly (string | null)[]).includes(assetOfBlock(b))) }] : []),
        ].filter((sec) => sec.blocks.length > 0)
      : []
  const SECTION_PAGE = 6
  // The horizons that exist today (for example 4h and 8h), so the slots of a coin are as many as the markets created.
  const activeHours = [...new Set([...batch.values()].flatMap((i) => (i && i.kind === 'ladder' && i.pair.indexOf('/') < 0 && i.hours ? [i.hours] : [])))].sort((a, b) => a - b)
  const renderBlock = (block: FeedBlock, index: number) => (
    <motion.div
      key={block.key}
      className="h-full"
      initial={{ opacity: 0, y: 12 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3, ease: [0.23, 1, 0.32, 1], delay: Math.min(index, 5) * 0.045 }}
    >
      <CoinFrame asset={assetOfBlock(block)} category={parseQuestion(block.items[0].question).category}>
        {block.ladder ? (
          <LadderTile
            pair={block.ladder.pair}
            asset={assetOfBlock(block)}
            refTime={block.ladder.refTime}
            reference={block.ladder.reference}
            quote={block.ladder.quote}
            items={block.items}
            hours={block.items.map((m) => batch.get(m.uid)?.hours ?? 0)}
            now={now}
            highlightUid={focusId}
            flagged={flagged}
            onOpen={(m) => setDetailUid(m.uid)}
            onChanged={refreshAll}
            onBet={(m, isYes) => setBet({ market: m, isYes })}
            onProof={(m) => openProof(m.uid)}
          />
        ) : (
          <MarketTile
            m={block.items[0]}
            now={now}
            bettors={bettorsReady ? (bettors.get(block.items[0].uid) ?? 0) : undefined}
            highlight={focusId === block.items[0].uid}
            review={flagged(block.items[0])}
            hiddenByAdmin={fullyHidden(block.items[0])}
            onOpen={() => setDetailUid(block.items[0].uid)}
            onChanged={refreshAll}
            onBet={(isYes) => setBet({ market: block.items[0], isYes })}
            onProof={() => openProof(block.items[0].uid)}
          />
        )}
      </CoinFrame>
    </motion.div>
  )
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
      <div className={`mx-auto min-h-dvh px-4 pb-28 pt-6 md:pb-24 ${view === 'market' ? 'max-w-[1480px]' : 'max-w-6xl'}`}>
        <ResolvedBanner
          markets={markets}
          now={now}
          onOpenBets={() => {
            setView('market')
            setFilter('mine')
          }}
        />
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
              onClick={() => {
                setProofUid(null)
                setView(view === 'transparency' ? 'market' : 'transparency')
              }}
              aria-pressed={view === 'transparency'}
              className="glass flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
              style={{ color: 'var(--ink)' }}
            >
              {t('Proofs')}
            </button>
            <button
              onClick={() => setView(view === 'roadmap' ? 'market' : 'roadmap')}
              aria-pressed={view === 'roadmap'}
              className="glass flex min-h-11 items-center rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
              style={{ color: 'var(--ink)' }}
            >
              {t('Roadmap')}
            </button>
            {hiddenState.isAdmin && (
              <button
                onClick={() => setView(view === 'admin' ? 'market' : 'admin')}
                aria-pressed={view === 'admin'}
                className="glass flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
                style={{ color: 'var(--ink)' }}
              >
                {resolverStatus.data?.lowBalance && <TriangleAlert className="size-4" style={{ color: 'var(--danger)' }} />}
                {t('Admin')}
                {problemMarkets.length > 0 && (
                  <span className="rounded-full px-1.5 text-[11px] font-bold tabular-nums" style={{ background: 'var(--danger-bg)', color: 'var(--danger)' }}>
                    {problemMarkets.length}
                  </span>
                )}
              </button>
            )}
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

        {hiddenState.isAdmin && view !== 'admin' && <ResolverLowBalance status={resolverStatus.data} />}
        {hiddenState.isAdmin && view === 'market' && problemMarkets.length > 0 && (
          <button
            onClick={() => setView('admin')}
            className="glass mb-4 flex min-h-11 w-full items-center justify-between gap-2 rounded-2xl px-4 text-sm font-semibold"
            style={{ color: 'var(--ink)', border: '1px dashed var(--danger-border)' }}
          >
            <span>{t('Hide')} ({problemMarkets.length})</span>
            <span className="text-xs font-normal" style={{ color: 'var(--subtle)' }}>{t('Markets with a known problem. Only you see this.')}</span>
          </button>
        )}

        {view === 'roadmap' ? (
          <Roadmap onBack={() => setView('market')} />
        ) : view === 'transparency' ? (
          <Transparency markets={notHidden} hiddenMarkets={hiddenMarkets} flagged={flagged} now={now} focusUid={proofUid} onShowAll={() => setProofUid(null)} onBack={() => setView('market')} />
        ) : view === 'admin' && hiddenState.isAdmin ? (
          <AdminPanel
            status={resolverStatus.data}
            loading={resolverStatus.isLoading}
            markets={markets}
            entries={hiddenState.entries}
            busy={hiddenState.busy}
            problems={problemMarkets}
            onHideMany={hiddenState.changeMany}
            onUnhide={(uid) => void hiddenState.change(uid, 'unhide')}
            onBack={() => setView('market')}
          />
        ) : (
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-[320px_minmax(0,1fr)]">
            <WalletPanel
              markets={notHidden}
              onCreate={() => setCreating(true)}
              onDaily={() => setDaily(true)}
              onLeaderboard={() => setLeaderboard(true)}
              onBridge={() => setBridging(true)}
              onSetup={() => setSetupOpen(true)}
            />

            <main className="min-w-0">
              <TestnetNotice />
              <StatsBar markets={notHidden} />
              <MarketDataStrip />
              {filter === 'all' && category === 'all' && horizon === 'all' && needle === '' && (
                <FeaturedRow markets={notHidden} now={now} onOpen={(m) => setDetailUid(m.uid)} onBet={(m, isYes) => setBet({ market: m, isYes })} />
              )}
              <div className="mb-3 flex gap-2 overflow-x-auto border-b pb-3" style={{ borderColor: 'var(--border)' }} role="tablist" aria-label={t('Filter by category')}>
                {(['all', ...CATEGORIES] as const).filter((c) => c === 'all' || category === c || (topicCounts.get(c) ?? 0) > 0).map((c) => {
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
                        setHorizon('all')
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

              {hiddenState.isAdmin && hiddenMarkets.length > 0 && filter !== 'mine' && (
                <button
                  onClick={() => setShowHidden((v) => !v)}
                  className="glass-inner mb-3 inline-flex min-h-9 items-center gap-2 rounded-full px-4 text-xs font-semibold"
                  style={{ color: 'var(--ink-2)' }}
                >
                  {showHidden ? t('Stop showing hidden') : t('Show hidden ({n})', { n: hiddenMarkets.length })}
                </button>
              )}
              {filter !== 'mine' && horizonChips.length > 0 && (
                <div className="mb-3 flex gap-2 overflow-x-auto pb-1" role="group" aria-label={t('Daily batch')}>
                  {horizonChips.map((h) => {
                    const active = horizon === h
                    return (
                      <button
                        key={h}
                        onClick={() => setHorizon(h)}
                        aria-pressed={active}
                        className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-full px-3 text-sm font-semibold transition-all duration-150 active:scale-95"
                        style={{ background: active ? 'var(--accent)' : 'var(--surface)', color: active ? 'var(--accent-ink)' : 'var(--ink-2)', border: '1px solid var(--border)' }}
                      >
                        {h === 'all' ? t('All horizons') : h === 'stocks' ? t('Daily stocks') : t('Crypto {h}h', { h })}
                        <span className="text-xs tabular-nums opacity-70">{horizonCounts[h]}</span>
                      </button>
                    )
                  })}
                </div>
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

                  {category === 'Crypto' ? (
                    <div className="space-y-8">
                      {coinSections.map((sec) => {
                        const key = `${pageKey}|${sec.id}`
                        const limit = sectionPages[key] ?? SECTION_PAGE
                        // With no status filter, every coin shows its four horizons in fixed places, each with the newest market.
                        const slotMode = filter === 'all' && sec.id !== 'other' && horizon !== 'stocks'
                        const flat = sec.blocks.flatMap((b) => b.items)
                        const slots: { key: string; label: string; m: MarketView | null }[] = []
                        if (slotMode) {
                          const symbol = COIN_SYMBOL[sec.id as (typeof CRYPTO_COINS)[number]]
                          const latest = (pair: string, h: number) =>
                            flat
                              .filter((m) => {
                                const info = batch.get(m.uid)
                                return info?.kind === 'ladder' && info.pair === pair && info.hours === h
                              })
                              .sort((x, y) => resultTimeOf(y) - resultTimeOf(x))[0] ?? null
                          const hoursShown = horizon === 'all' ? activeHours : [Number(horizon)]
                          for (const h of hoursShown) slots.push({ key: `${symbol}-${h}`, label: `${h}h`, m: latest(symbol, h) })
                          const ratio = sec.id === 'ethereum' && hoursShown.includes(24) ? latest('ETH/BTC', 24) : null
                          if (ratio) slots.push({ key: 'ETH/BTC-24', label: 'ETH/BTC 24h', m: ratio })
                        }
                        const used = new Set(slots.flatMap((x) => (x.m ? [x.m.uid] : [])))
                        const restBlocks = slotMode ? groupForFeed(flat.filter((m) => !used.has(m.uid)), batch) : sec.blocks
                        const earlierKey = `${key}|earlier`
                        const showRest = !slotMode || earlierOpen[earlierKey] === true
                        const body = (
                          <>
                            {slotMode && (
                              <div className="mb-4">
                                <TileFlow cols={2}>
                                {slots.map((slot) => (
                                  <CoinFrame key={slot.key} asset={sec.id as (typeof CRYPTO_COINS)[number]}>
                                    <HorizonSlot
                                      label={slot.label}
                                      m={slot.m}
                                      now={now}
                                      flagged={slot.m ? flagged(slot.m) : false}
                                      highlight={slot.m ? focusId === slot.m.uid : false}
                                      onOpen={() => slot.m && setDetailUid(slot.m.uid)}
                                      onChanged={refreshAll}
                                      onBet={(isYes) => slot.m && setBet({ market: slot.m, isYes })}
                                      onProof={() => slot.m && openProof(slot.m.uid)}
                                    />
                                  </CoinFrame>
                                ))}
                                </TileFlow>
                              </div>
                            )}
                            {slotMode && restBlocks.length > 0 && (
                              <button
                                onClick={() => setEarlierOpen((prev) => ({ ...prev, [earlierKey]: !prev[earlierKey] }))}
                                aria-expanded={showRest}
                                className="glass-inner mb-4 flex min-h-11 w-full items-center justify-center rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
                                style={{ color: 'var(--ink-2)' }}
                              >
                                {showRest ? t('Hide earlier markets') : t('Earlier markets ({n})', { n: restBlocks.reduce((n, b) => n + b.items.length, 0) })}
                              </button>
                            )}
                            {showRest && restBlocks.length > 0 && (
                              <>
                                <TileFlow cols={sec.id === 'other' ? 3 : 2}>{restBlocks.slice(0, limit).map((block, index) => renderBlock(block, index))}</TileFlow>
                                {restBlocks.length > limit && (
                                  <button
                                    onClick={() => setSectionPages((prev) => ({ ...prev, [key]: limit + SECTION_PAGE }))}
                                    className="glass-inner mt-4 flex min-h-12 w-full items-center justify-center rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
                                    style={{ color: 'var(--ink-2)' }}
                                  >
                                    {t('Show more ({n} left)', { n: restBlocks.length - limit })}
                                  </button>
                                )}
                              </>
                            )}
                          </>
                        )
                        return sec.id === 'other' ? (
                          <section key={sec.id}>
                            <h2 className="display mb-3 text-xl font-semibold">{t('Other')}</h2>
                            {body}
                          </section>
                        ) : (
                          <CoinSection key={sec.id} asset={sec.id as (typeof CRYPTO_COINS)[number]} count={sec.blocks.reduce((n, b) => n + b.items.length, 0)}>
                            {body}
                          </CoinSection>
                        )
                      })}
                    </div>
                  ) : (
                    <>
                      <TileFlow cols={3}>{shownBlocks.map((block, index) => renderBlock(block, index))}</TileFlow>
                      {blocks.length > shown && (
                        <button
                          onClick={() => setPages({ key: pageKey, n: shown + PAGE_SIZE })}
                          className="glass-inner mt-4 flex min-h-12 w-full items-center justify-center rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
                          style={{ color: 'var(--ink-2)' }}
                        >
                          {t('Show more ({n} left)', { n: blocks.length - shown })}
                        </button>
                      )}
                    </>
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
        <DailyBatchSheet open={daily} onClose={() => setDaily(false)} onCreated={showCreated} markets={markets} />
        <MarketDetailSheet card={detailCard} onClose={() => setDetailUid(null)} />
        <HideReasonSheet
          uid={hideTarget?.uid ?? null}
          hasBets={hideTarget?.hasBets ?? false}
          busy={hiddenState.busy}
          onClose={() => setHideTarget(null)}
          onConfirm={(reason: HideReason) => {
            const target = hideTarget
            if (!target) return
            void hiddenState.change(target.uid, 'hide', reason).then((ok) => {
              if (ok) setHideTarget(null)
            })
          }}
        />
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
