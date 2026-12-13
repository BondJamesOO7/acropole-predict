import { useMemo, useRef, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Check, Clock, Loader2, TriangleAlert } from 'lucide-react'
import { ConnectKitButton } from 'connectkit'
import { erc20Abi, parseEventLogs, type Address } from 'viem'
import { usePublicClient, useReadContract } from 'wagmi'
import { useWallet, type ContractCall } from '@/lib/wallet'
import { useNow } from '@/hooks/useNow'
import { formatUsdc, parseUsdc } from '@/onchain-money'
import { Sheet } from './Sheet'
import { useI18n } from '@/lib/i18n'
import { marketAbiV2 } from '@/lib/marketAbiV2'
import {
  ARC_CHAIN_ID,
  CURRENT_VERSION,
  MARKET_ADDRESS,
  USDC_ADDRESS,
  encodeQuestion,
  market,
  parseTxError,
  type MarketView,
} from '@/lib/market'
import { findDuplicate, fingerprintOf } from '@/lib/duplicates'
import { BATCH_WARNING_SECONDS, LADDER_COINS, LADDER_PAIRS, hoursFor, ladderMarket, stockOpenMarket, stockSession, type LadderReference, type PlannedMarket, type StockBlock } from '@/lib/ladder'
import { fetchSpot, fetchStockOpen } from '@/lib/marketData'
import { checkSources, formatRatio6, formatUsd2, roundTo, type SourcePrices } from '@/lib/priceSources'
import { STOCKS } from '@/lib/stocks'
import { formatUtcLocal } from '@/lib/timeFormat'

const SEEDS = ['0', '1', '2', '5']
/** The horizons that have their own button. 24h also carries the ETH/BTC market. */
const HORIZON_BUTTONS = [4, 8, 12, 24] as const
/** The first transaction has to leave betting open for a while, so a batch is refused when it is too late to finish. */
const MIN_LEAD_SECONDS = 120

type RowState = 'waiting' | 'creating' | 'created' | 'seeding' | 'done' | 'failed'

/** The whole batch, or only the crypto markets of one horizon (in hours). */
/** The whole batch, or only the crypto markets of the horizons picked (one or several at once). */
type Scope = 'all' | readonly number[]

function toRaw(value: string): bigint {
  try {
    return parseUsdc(value)
  } catch {
    return 0n
  }
}

/** Both sources for ETH/BTC, from the ETH and BTC prices of each source. */
function ratioPrices(eth: SourcePrices, btc: SourcePrices): SourcePrices {
  const div = (a: number | null, b: number | null) => (a !== null && b !== null && b > 0 ? a / b : null)
  return {
    coingecko: div(eth.coingecko, btc.coingecko),
    llama: div(eth.llama, btc.llama),
    coingeckoAt: eth.coingeckoAt !== null && btc.coingeckoAt !== null ? Math.min(eth.coingeckoAt, btc.coingeckoAt) : null,
    llamaAt: eth.llamaAt !== null && btc.llamaAt !== null ? Math.min(eth.llamaAt, btc.llamaAt) : null,
  }
}

/**
 * The daily batch, started by hand from the creator wallet. It builds the crypto ladder (4h, 8h, 12h and 24h of BTC,
 * ETH, SOL and HYPE, plus ETH/BTC at 24h) and the Nasdaq "close higher than the open" markets. Every time is fixed once,
 * when the creator presses start.
 */
export function DailyBatchSheet({
  open,
  onClose,
  onCreated,
  markets,
}: {
  open: boolean
  onClose: () => void
  onCreated: (marketId: number | null) => void
  markets: MarketView[]
}) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  return (
    <Sheet open={open} title={t("Create today's markets")} onClose={busy ? () => undefined : onClose} wide>
      {open && <DailyBatchBody onClose={onClose} onCreated={onCreated} onBusy={setBusy} markets={markets} />}
    </Sheet>
  )
}

function DailyBatchBody({
  onClose,
  onCreated,
  onBusy,
  markets,
}: {
  onClose: () => void
  onCreated: (marketId: number | null) => void
  onBusy: (busy: boolean) => void
  markets: MarketView[]
}) {
  const { t, lang } = useI18n()
  const wallet = useWallet()
  const client = usePublicClient({ chainId: ARC_CHAIN_ID })
  const now = useNow()
  const [seed, setSeed] = useState('1')
  const [withCrypto, setWithCrypto] = useState(true)
  const [withStocks, setWithStocks] = useState(true)
  const [running, setRunning] = useState(false)
  /** Fixed once, when the batch starts. Null before that. */
  const [startedAt, setStartedAt] = useState<number | null>(null)
  const [plan, setPlan] = useState<PlannedMarket[] | null>(null)
  const [problems, setProblems] = useState<string[]>([])
  const [states, setStates] = useState<Record<string, RowState>>({})
  const [confirmed, setConfirmed] = useState(0)
  /** What is already done on chain (market ids and seed bets), kept so a stopped batch can continue with the same times. */
  const progress = useRef<{ ids: Map<string, number>; yes: Set<string>; no: Set<string> }>({ ids: new Map(), yes: new Set(), no: new Set() })
  const [resumable, setResumable] = useState<PlannedMarket[] | null>(null)
  const [planConfirmations, setPlanConfirmations] = useState(0)

  const session = useMemo(() => stockSession(Math.floor(now / 60) * 60), [now])
  const stockBlock: StockBlock | null = withStocks ? session.block : null
  const opens = useQueries({
    queries: STOCKS.map((s) => ({
      queryKey: ['stock-open', s.ticker, session.dayStart],
      queryFn: () => fetchStockOpen(s.ticker, session.dayStart),
      enabled: withStocks && session.block === null,
      staleTime: 30_000,
      refetchInterval: 60_000,
    })),
  })
  const stocksReady = STOCKS.filter((_, i) => typeof opens[i].data === 'number').length

  const cryptoCount = withCrypto ? LADDER_PAIRS.reduce((n, p) => n + hoursFor(p.symbol).length, 0) : 0
  const stockCount = withStocks && session.block === null ? stocksReady : 0
  const total = plan ? plan.length : cryptoCount + stockCount
  const seedRaw = toRaw(seed)
  const seedTotal = seedRaw * 2n * BigInt(total)
  /** Wallet confirmations for n markets: a normal wallet signs every transaction, a passkey wallet signs them in groups. */
  const confirmationsFor = (n: number) => (wallet.isPasskey ? (seedRaw > 0n ? 2 : 1) : n + (seedRaw > 0n ? 1 + 2 * n : 0))
  const confirmations = plan ? planConfirmations : confirmationsFor(total)

  const balance = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: wallet.address ? [wallet.address] : undefined,
    chainId: ARC_CHAIN_ID,
    query: { enabled: !!wallet.address },
  })
  const insufficient = balance.data !== undefined && seedTotal > balance.data
  const late = startedAt !== null && running && now - startedAt > BATCH_WARNING_SECONDS

  const blockText = (block: StockBlock): string => {
    switch (block) {
      case 'weekend':
        return t('The Nasdaq is closed at the weekend. No stock markets today.')
      case 'holiday':
        return t('Today is a US market holiday. No stock markets today.')
      case 'early-close':
        return t('The market closes early today, which leaves too little time for the 2 hour rule. No stock markets today.')
      case 'before-open':
        return t('The Nasdaq opens at {time}. Stock markets can be created after the open.', { time: formatUtcLocal(session.open, lang) })
      case 'too-late':
        return t('Too late for stock markets today. The last start is {time}.', { time: formatUtcLocal(session.close - 9000, lang) })
    }
  }

  const setState = (key: string, state: RowState) => setStates((prev) => ({ ...prev, [key]: state }))
  const countConfirmed = () => setConfirmed((n) => n + 1)

  /**
   * Reads both price sources and builds the markets of the batch. Nothing is sent to the wallet here.
   * scope "all" is the whole batch (crypto and stocks as ticked). A list of hours is only the crypto markets of those
   * horizons, and nothing else.
   */
  const prepare = async (start: number, scope: Scope): Promise<{ list: PlannedMarket[]; problems: string[]; blocked: boolean }> => {
    const found: string[] = []
    let blocked = false
    const list: PlannedMarket[] = []
    if (scope !== 'all' || withCrypto) {
      const spot = await fetchSpot(LADDER_COINS.map((c) => c.id))
      if (!spot) {
        found.push(t('The price sources could not be reached. Try again in a moment.'))
        blocked = true
      } else {
        for (const pair of LADDER_PAIRS) {
          const hours = hoursFor(pair.symbol).filter((h) => scope === 'all' || scope.includes(h))
          if (hours.length === 0) continue
          const prices = pair.quote ? ratioPrices(spot[pair.base], spot[pair.quote]) : spot[pair.base]
          const decimals = pair.quote ? 6 : 2
          const check = checkSources(prices, decimals)
          const show = (v: number | null) => (v === null ? '-' : pair.quote ? formatRatio6(v, pair.quoteSymbol) : formatUsd2(v))
          if (!check.ok) {
            // One pair with sources that disagree (or a source that is down) blocks the whole batch.
            blocked = true
            found.push(
              check.reason === 'spread'
                ? t('{pair}: CoinGecko {a} and DefiLlama {b} differ by {spread}%, more than the 0.5% limit.', { pair: pair.symbol, a: show(prices.coingecko), b: show(prices.llama), spread: ((check.spread ?? 0) * 100).toFixed(2) })
                : t('{pair}: one of the two price sources did not answer.', { pair: pair.symbol }),
            )
            continue
          }
          const ref: LadderReference = { average: check.average, coingecko: roundTo(prices.coingecko ?? 0, decimals), llama: roundTo(prices.llama ?? 0, decimals) }
          for (const h of hours) list.push(ladderMarket(pair.symbol, h, start, ref))
        }
      }
    }
    if (scope === 'all' && withStocks) {
      const s = stockSession(start)
      if (s.block) found.push(blockText(s.block))
      else {
        const missing: string[] = []
        const fetched = await Promise.all(STOCKS.map((stock) => fetchStockOpen(stock.ticker, s.dayStart)))
        STOCKS.forEach((stock, i) => {
          const price = fetched[i]
          if (price === null) missing.push(stock.ticker)
          else list.push(stockOpenMarket(stock.ticker, start, s, price))
        })
        if (missing.length > 0) found.push(t('The opening price is not available yet for {list}. These markets were not created. Try again in a minute.', { list: missing.join(', ') }))
      }
    }
    return { list: blocked ? [] : list, problems: found, blocked }
  }

  const stopRunning = () => {
    setRunning(false)
    onBusy(false)
  }

  /**
   * Sends the transactions for a plan. The seed approval comes first, then each market is created and seeded one after
   * the other, so a market that exists is never left empty if the creator stops half way. What is already done is
   * remembered, so "Continue" picks up exactly where it stopped, with the same times.
   */
  const execute = async (items: PlannedMarket[]) => {
    if (!client || !wallet.address || !MARKET_ADDRESS || CURRENT_VERSION !== 2) return
    const marketAddress: Address = MARKET_ADDRESS
    const done = progress.current
    setRunning(true)
    onBusy(true)
    setResumable(null)
    const todo = items.filter((m) => !(done.ids.has(m.key) && done.yes.has(m.key) && done.no.has(m.key)) || seedRaw === 0n)
    const pending = todo.filter((m) => !done.ids.has(m.key))
    // A market that is not created yet needs betting to still be open when it is created.
    if (pending.some((m) => m.closeTime < Math.floor(Date.now() / 1000) + MIN_LEAD_SECONDS)) {
      setProblems([t('The window changed. Close this window and open it again.')])
      setResumable(null)
      stopRunning()
      return
    }
    const sides = (m: PlannedMarket) => (seedRaw === 0n ? 0 : (done.yes.has(m.key) ? 0 : 1) + (done.no.has(m.key) ? 0 : 1))
    const seedLeft = todo.reduce((n, m) => n + BigInt(sides(m)) * seedRaw, 0n)
    const createArgs = (m: PlannedMarket) => [encodeQuestion(m.category, m.title, `${m.rule} ${m.policy}`), BigInt(m.closeTime), BigInt(m.resultTime)]
    const betCall = (id: number, isYes: boolean): ContractCall => ({ address: marketAddress, ...market, functionName: 'bet' as const, args: [BigInt(id), isYes, seedRaw] as const })
    const approveCall: ContractCall = { address: USDC_ADDRESS, abi: erc20Abi, functionName: 'approve' as const, args: [marketAddress, seedLeft] as const }
    const readIds = async (hash: `0x${string}`, list: PlannedMarket[]) => {
      const receipt = await client.waitForTransactionReceipt({ hash })
      const logs = parseEventLogs({ abi: marketAbiV2, eventName: 'MarketCreated', logs: receipt.logs })
      list.forEach((m, i) => {
        if (logs[i]) done.ids.set(m.key, Number(logs[i].args.marketId))
      })
    }
    try {
      if (wallet.isPasskey) {
        if (pending.length > 0) {
          pending.forEach((m) => setState(m.key, 'creating'))
          const hash = await wallet.writeBatch(pending.map((m) => ({ address: marketAddress, ...market, functionName: 'createMarket' as const, args: createArgs(m) })))
          await readIds(hash, pending)
          countConfirmed()
          pending.forEach((m) => setState(m.key, 'created'))
          onCreated(done.ids.get(pending[0].key) ?? null)
        }
        if (seedLeft > 0n) {
          const calls: ContractCall[] = [approveCall]
          for (const m of todo) {
            const id = done.ids.get(m.key)
            if (id === undefined) continue
            if (!done.yes.has(m.key)) calls.push(betCall(id, true))
            if (!done.no.has(m.key)) calls.push(betCall(id, false))
          }
          todo.forEach((m) => setState(m.key, 'seeding'))
          const h = await wallet.writeBatch(calls)
          await client.waitForTransactionReceipt({ hash: h })
          countConfirmed()
          for (const m of todo) {
            done.yes.add(m.key)
            done.no.add(m.key)
          }
        }
        todo.forEach((m) => setState(m.key, 'done'))
      } else {
        if (seedLeft > 0n) {
          const approveHash = await wallet.write(approveCall)
          await client.waitForTransactionReceipt({ hash: approveHash })
          countConfirmed()
        }
        for (const m of todo) {
          if (!done.ids.has(m.key)) {
            setState(m.key, 'creating')
            const hash = await wallet.write({ address: marketAddress, ...market, functionName: 'createMarket', args: createArgs(m) })
            await readIds(hash, [m])
            countConfirmed()
            setState(m.key, 'created')
            onCreated(done.ids.get(m.key) ?? null)
          }
          const id = done.ids.get(m.key)
          if (id !== undefined && seedRaw > 0n) {
            for (const isYes of [true, false]) {
              const set = isYes ? done.yes : done.no
              if (set.has(m.key)) continue
              setState(m.key, 'seeding')
              const h = await wallet.write(betCall(id, isYes))
              await client.waitForTransactionReceipt({ hash: h })
              set.add(m.key)
              countConfirmed()
            }
          }
          setState(m.key, 'done')
        }
      }
      toast.success(t('{done} of {total} markets created', { done: done.ids.size, total: items.length }))
      onCreated(null)
      onClose()
    } catch (error) {
      const text = parseTxError(error)
      if (text) toast.error(text)
      if (done.ids.size > 0) toast.info(t('{done} of {total} markets created', { done: done.ids.size, total: items.length }))
      onCreated(null)
      setStates((prev) => Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, v === 'creating' || v === 'seeding' ? 'failed' : v])))
      // What is left (not created, or created and not seeded) can be finished from where it stopped.
      setResumable(items.filter((m) => !done.ids.has(m.key) || (seedRaw > 0n && !(done.yes.has(m.key) && done.no.has(m.key)))))
      stopRunning()
    }
  }

  const run = async (scope: Scope) => {
    if (!client || !wallet.address || !MARKET_ADDRESS || CURRENT_VERSION !== 2) return
    setProblems([])
    setResumable(null)
    progress.current = { ids: new Map(), yes: new Set(), no: new Set() }
    setRunning(true)
    onBusy(true)
    // Every time of the batch comes from this one moment.
    const start = Math.floor(Date.now() / 1000 / 60) * 60
    setStartedAt(start)
    setConfirmed(0)
    setStates({})
    const { list, problems: prepared, blocked } = await prepare(start, scope)
    let found = prepared
    const fresh = list.filter((m) => !findDuplicate(markets, fingerprintOf(m.title, m.rule, m.resultTime)))
    if (fresh.length < list.length) found = [...found, t('{n} markets already exist and were skipped.', { n: list.length - fresh.length })]
    setProblems(found)
    if (fresh.length === 0 || blocked) {
      setPlan(null)
      setStartedAt(null)
      stopRunning()
      return
    }
    setPlan(fresh)
    setPlanConfirmations(confirmationsFor(fresh.length))
    await execute(fresh)
  }

  const label = running
    ? t('Working...')
    : total === 0
      ? t('Nothing to create right now')
      : insufficient
        ? t('Seed is higher than your USDC balance')
        : t('Create {n} markets', { n: total })
  const disabled = running || total === 0 || insufficient || (!withCrypto && !withStocks)
  /** Crypto markets of one horizon: the four coins, and ETH/BTC too at 24 hours. */
  const marketsAt = (h: number) => LADDER_PAIRS.filter((p) => hoursFor(p.symbol).includes(h)).length
  const [picked, setPicked] = useState<number[]>([])
  const pickedMarkets = picked.reduce((n, h) => n + marketsAt(h), 0)
  const pickedTooMuch = balance.data !== undefined && seedRaw * 2n * BigInt(pickedMarkets) > balance.data

  return (
    <div className="space-y-4">
      <p className="text-sm" style={{ color: 'var(--muted)' }}>
        {t('One batch creates four markets for each coin with the same reference price, and the Nasdaq markets after the open. Times and prices are fixed when you press the button.')}
      </p>

      {!running && (
        <div className="glass-inner space-y-3 rounded-2xl p-4 text-sm">
          <label className="flex min-h-10 cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={withCrypto} onChange={(e) => setWithCrypto(e.target.checked)} />
            <span>
              <span className="block font-semibold" style={{ color: 'var(--ink)' }}>
                {t('Crypto ladder')} <span className="font-normal tabular-nums" style={{ color: 'var(--subtle)' }}>· {LADDER_PAIRS.reduce((n, p) => n + hoursFor(p.symbol).length, 0)}</span>
              </span>
              <span className="mt-0.5 block text-xs" style={{ color: 'var(--muted)' }}>
                {t('BTC, ETH, SOL and HYPE at 4h, 8h, 12h and 24h, plus ETH/BTC at 24h. The reference is the average of CoinGecko and DefiLlama, and the batch is blocked if they differ by more than 0.5%.')}
              </span>
            </span>
          </label>
          <label className="flex min-h-10 cursor-pointer items-start gap-3">
            <input type="checkbox" className="mt-1 size-4 accent-[var(--accent)]" checked={withStocks} onChange={(e) => setWithStocks(e.target.checked)} />
            <span className="min-w-0">
              <span className="block font-semibold" style={{ color: 'var(--ink)' }}>
                {t('Nasdaq stocks')} <span className="font-normal tabular-nums" style={{ color: 'var(--subtle)' }}>· {session.block === null ? `${stocksReady}/${STOCKS.length}` : 0}</span>
              </span>
              <span className="mt-0.5 block text-xs" style={{ color: 'var(--muted)' }}>
                {t('"Will NVDA close higher today than its open?" for {list}. Weekdays only, after the open.', { list: STOCKS.map((s) => s.ticker).join(', ') })}
              </span>
              {stockBlock && (
                <span className="mt-1 flex items-start gap-1.5 text-xs font-semibold" style={{ color: 'var(--danger)' }}>
                  <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {blockText(stockBlock)}
                </span>
              )}
              {withStocks && session.block === null && stocksReady < STOCKS.length && (
                <span className="mt-1 block text-xs" style={{ color: 'var(--subtle)' }}>
                  {t('The opening price is not available yet for {list}. These markets were not created. Try again in a minute.', { list: STOCKS.filter((_, i) => typeof opens[i].data !== 'number').map((s) => s.ticker).join(', ') })}
                </span>
              )}
            </span>
          </label>
          <p className="flex items-start gap-1.5 text-xs" style={{ color: 'var(--subtle)' }}>
            <Clock className="mt-0.5 size-3.5 shrink-0" />
            {t('Betting stays open until 2 hours before the result: 2 hours for the 4h market, 6 hours for 8h, 10 hours for 12h and 22 hours for 24h. Stocks take bets until 2 hours before the Nasdaq close.')}
          </p>
        </div>
      )}

      {problems.length > 0 && (
        <ul className="space-y-1.5 rounded-2xl p-3 text-xs font-semibold" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger)' }} role="alert">
          {problems.map((p) => (
            <li key={p} className="flex items-start gap-1.5">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {p}
            </li>
          ))}
        </ul>
      )}

      {startedAt !== null && (
        <div className="glass-inner rounded-2xl p-4 text-sm tabular-nums">
          <p className="font-semibold" style={{ color: 'var(--ink)' }}>
            {t('Batch start')}: {formatUtcLocal(startedAt, lang)}
          </p>
          <p className="mt-1" style={{ color: 'var(--ink-2)' }} aria-live="polite">
            {t('{done} of {total} confirmed', { done: confirmed, total: confirmations })}
          </p>
          {late && (
            <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold" style={{ color: 'var(--danger)' }} role="alert">
              <TriangleAlert className="mt-0.5 size-3.5 shrink-0" />
              {t('More than 10 minutes have passed since the batch start. The reference prices were read at the start, so markets created now begin from older prices. Confirm faster or start again.')}
            </p>
          )}
        </div>
      )}

      {plan && (
        <ul className="max-h-72 space-y-1.5 overflow-y-auto pr-1">
          {plan.map((m) => (
            <li key={m.key} className="glass-inner flex items-start gap-2.5 rounded-xl px-3 py-2 text-xs">
              <span className="mt-0.5 shrink-0" aria-hidden>
                {states[m.key] === 'creating' || states[m.key] === 'seeding' ? (
                  <Loader2 className="size-3.5 animate-spin" style={{ color: 'var(--subtle)' }} />
                ) : states[m.key] === 'done' || states[m.key] === 'created' ? (
                  <Check className="size-3.5" style={{ color: 'var(--success)' }} />
                ) : states[m.key] === 'failed' ? (
                  <TriangleAlert className="size-3.5" style={{ color: 'var(--danger)' }} />
                ) : (
                  <span className="inline-block size-3.5" />
                )}
              </span>
              <span className="min-w-0">
                <span className="block font-semibold" style={{ color: 'var(--ink)' }}>{m.title}</span>
                <span className="block tabular-nums" style={{ color: 'var(--subtle)' }}>
                  {t('Betting closes {close}. Result {result}.', { close: formatUtcLocal(m.closeTime, lang, false), result: formatUtcLocal(m.resultTime, lang, false) })}
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}

      {!running && (
        <div>
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
            {t('Seed per side (USDC)')}
          </span>
          <div className="flex flex-wrap gap-2">
            {SEEDS.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setSeed(s)}
                aria-pressed={seed === s}
                className="glass-inner min-h-10 min-w-14 rounded-full px-4 text-sm font-semibold"
                style={{ color: 'var(--ink)', borderColor: seed === s ? 'var(--accent)' : undefined, background: seed === s ? 'var(--surface-strong)' : undefined }}
              >
                {s === '0' ? t('No seed') : s}
              </button>
            ))}
          </div>
        </div>
      )}

      <dl className="glass-inner grid grid-cols-3 gap-3 rounded-2xl p-4 text-center tabular-nums">
        <div>
          <dt className="text-xs" style={{ color: 'var(--subtle)' }}>{t('Markets')}</dt>
          <dd className="display text-2xl font-bold" style={{ color: 'var(--ink)' }}>{total}</dd>
        </div>
        <div>
          <dt className="text-xs" style={{ color: 'var(--subtle)' }}>{t('Total seed')}</dt>
          <dd className="display text-2xl font-bold" style={{ color: 'var(--ink)' }}>{formatUsdc(seedTotal)}</dd>
        </div>
        <div>
          <dt className="text-xs" style={{ color: 'var(--subtle)' }}>{t('Wallet confirmations')}</dt>
          <dd className="display text-2xl font-bold" style={{ color: 'var(--ink)' }}>{confirmations}</dd>
        </div>
      </dl>
      <p className="text-xs" style={{ color: 'var(--subtle)' }}>
        {seedTotal > 0n ? `${t('The same amount goes on YES and NO, and it is shown on each market as creator liquidity.')} ` : ''}
        {t('USDC. The seed is spent from your wallet.')}
      </p>

      {resumable && resumable.length > 0 && !running && (
        <div className="glass-inner space-y-2 rounded-2xl p-4 text-sm">
          <p className="text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>
            {t('Stopped half way. The markets already created stay, and you can continue with the same times.')}
          </p>
          <button type="button" onClick={() => void execute(resumable)} className="btn-primary flex min-h-12 w-full items-center justify-center rounded-2xl text-sm font-semibold">
            {t('Continue the remaining {n} markets', { n: resumable.length })}
          </button>
        </div>
      )}

      {wallet.isConnected ? (
        <button
          type="button"
          disabled={disabled}
          onClick={() => void run('all')}
          className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold disabled:opacity-40"
        >
          {running && <Loader2 className="size-4 animate-spin" />} {label}
        </button>
      ) : (
        <ConnectKitButton.Custom>
          {({ show }) => (
            <button type="button" onClick={show} className="btn-primary min-h-12 w-full rounded-2xl text-sm font-semibold">
              {t('Connect wallet')}
            </button>
          )}
        </ConnectKitButton.Custom>
      )}

      {wallet.isConnected && !running && !resumable && (
        <div>
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
            {t('Create only the horizons you pick')}
          </span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4" role="group" aria-label={t('Create only the horizons you pick')}>
            {HORIZON_BUTTONS.map((h) => {
              const on = picked.includes(h)
              return (
                <button
                  key={h}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => setPicked((prev) => (prev.includes(h) ? prev.filter((x) => x !== h) : [...prev, h]))}
                  className="glass-inner flex min-h-16 flex-col items-center justify-center rounded-2xl px-3 py-2 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
                  style={{ color: 'var(--ink)', outline: on ? '2px solid var(--accent)' : undefined, background: on ? 'var(--surface-strong)' : undefined }}
                >
                  <span className="flex items-center gap-1.5">
                    <span className="inline-flex size-4 items-center justify-center rounded border" style={{ borderColor: on ? 'var(--accent)' : 'var(--border-strong)', background: on ? 'var(--accent)' : 'transparent' }} aria-hidden="true">
                      {on && <Check className="size-3" style={{ color: 'var(--on-accent, #fff)' }} />}
                    </span>
                    {t('{h}h markets', { h })}
                  </span>
                  <span className="text-[11px] font-normal tabular-nums" style={{ color: 'var(--subtle)' }}>
                    {t('{n} markets', { n: marketsAt(h) })}
                  </span>
                </button>
              )
            })}
          </div>
          <button
            type="button"
            disabled={picked.length === 0 || pickedTooMuch}
            onClick={() => void run([...picked].sort((x, y) => x - y))}
            className="btn-primary mt-2 flex min-h-12 w-full items-center justify-center rounded-2xl px-3 text-sm font-semibold disabled:opacity-40"
          >
            {picked.length === 0
              ? t('Pick one or more horizons')
              : pickedTooMuch
                ? t('Seed is higher than your USDC balance')
                : `${t('Create the selected horizons')} · ${t('{n} markets, {c} confirmations', { n: pickedMarkets, c: confirmationsFor(pickedMarkets) })}`}
          </button>
          <p className="mt-1.5 text-xs" style={{ color: 'var(--subtle)' }}>
            {t('Only the crypto markets of the horizons you pick are created, with the same rules as the full batch, and no stocks.')}
          </p>
        </div>
      )}
    </div>
  )
}
