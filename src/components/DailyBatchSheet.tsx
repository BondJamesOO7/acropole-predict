import { Fragment, useMemo, useRef, useState } from 'react'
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
/** The columns of the crypto grid. ETH/BTC only has the 24h one. */
const HORIZONS = [4, 8, 12, 24] as const
const SELECTION_KEY = 'acropole:batch-selection'
/** The first transaction has to leave betting open for a while, so a batch is refused when it is too late to finish. */
const MIN_LEAD_SECONDS = 120

/** Thrown when the creator pressed Stop: nothing more is sent, and what is done stays. */
class Stopped extends Error {}

type RowState = 'waiting' | 'creating' | 'created' | 'seeding' | 'done' | 'failed'

/** Key of a crypto market in the selection (the same key the planned market gets). */
const cryptoKey = (symbol: string, hours: number) => `${symbol}-${hours}`
const stockKey = (ticker: string) => `stock-${ticker}`

/** What is ticked when the creator never chose: the 4h and 8h markets of the four coins. */
function defaultSelection(): Set<string> {
  return new Set(LADDER_PAIRS.filter((p) => !p.quote).flatMap((p) => [4, 8].map((h) => cryptoKey(p.symbol, h))))
}

function loadSelection(): Set<string> {
  try {
    const raw = window.localStorage.getItem(SELECTION_KEY)
    if (!raw) return defaultSelection()
    const valid = new Set<string>([...LADDER_PAIRS.flatMap((p) => hoursFor(p.symbol).map((h) => cryptoKey(p.symbol, h))), ...STOCKS.map((s) => stockKey(s.ticker))])
    return new Set((JSON.parse(raw) as string[]).filter((k) => valid.has(k)))
  } catch {
    return defaultSelection()
  }
}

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

/** "Select all" / "Clear" for a group of ticks. */
function GroupToggle({ keys, selected, onToggle }: { keys: string[]; selected: Set<string>; onToggle: (keys: string[]) => void }) {
  const { t } = useI18n()
  const all = keys.every((k) => selected.has(k))
  return (
    <button type="button" onClick={() => onToggle(keys)} className="min-h-9 rounded-full px-3 text-xs font-semibold" style={{ background: 'var(--surface-strong)', color: 'var(--ink)' }}>
      {all ? t('Clear selection') : t('Select all')}
    </button>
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
  /** The markets the creator ticked. It is remembered between visits. */
  const [selected, setSelected] = useState<Set<string>>(loadSelection)
  const change = (next: Set<string>) => {
    setSelected(next)
    try {
      window.localStorage.setItem(SELECTION_KEY, JSON.stringify([...next]))
    } catch {
      // Remembering the choice is a convenience only.
    }
  }
  /** Ticks every key of a group, or clears them when all of them are ticked already. */
  const toggleGroup = (keys: string[]) => {
    const next = new Set(selected)
    const all = keys.every((k) => next.has(k))
    for (const k of keys) {
      if (all) next.delete(k)
      else next.add(k)
    }
    change(next)
  }
  const selectedStocks = STOCKS.filter((x) => selected.has(stockKey(x.ticker)))
  const withStocks = selectedStocks.length > 0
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

  const cryptoCount = LADDER_PAIRS.reduce((n, p) => n + hoursFor(p.symbol).filter((h) => selected.has(cryptoKey(p.symbol, h))).length, 0)
  const stockCount = withStocks && session.block === null ? selectedStocks.length : 0
  const total = plan ? plan.length : cryptoCount + stockCount
  const seedRaw = toRaw(seed)
  const seedTotal = seedRaw * 2n * BigInt(total)
  const stopRequested = useRef(false)
  const [stopping, setStopping] = useState(false)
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
        return t('The Nasdaq does not trade at the weekend. No stock markets today.')
      case 'holiday':
        return t('Today is a US market holiday. No stock markets today.')
      case 'early-close':
        return t('The Nasdaq stops trading early today, which leaves too little time for the 2 hour rule. No stock markets today.')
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
   * Only the markets the creator ticked are built.
   */
  const prepare = async (start: number): Promise<{ list: PlannedMarket[]; problems: string[]; blocked: boolean }> => {
    const found: string[] = []
    let blocked = false
    const list: PlannedMarket[] = []
    if (cryptoCount > 0) {
      const spot = await fetchSpot(LADDER_COINS.map((c) => c.id))
      if (!spot) {
        found.push(t('The price sources could not be reached. Try again in a moment.'))
        blocked = true
      } else {
        for (const pair of LADDER_PAIRS) {
          const hours = hoursFor(pair.symbol).filter((h) => selected.has(cryptoKey(pair.symbol, h)))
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
    if (withStocks) {
      const s = stockSession(start)
      if (s.block) found.push(blockText(s.block))
      else {
        const missing: string[] = []
        const fetched = await Promise.all(selectedStocks.map((stock) => fetchStockOpen(stock.ticker, s.dayStart)))
        selectedStocks.forEach((stock, i) => {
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
    stopRequested.current = false
    setStopping(false)
    // Checked before every wallet request, so Stop takes effect at the next confirmation and nothing is sent after it.
    const checkStop = () => {
      if (stopRequested.current) throw new Stopped()
    }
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
          checkStop()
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
          checkStop()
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
          checkStop()
          const approveHash = await wallet.write(approveCall)
          await client.waitForTransactionReceipt({ hash: approveHash })
          countConfirmed()
        }
        for (const m of todo) {
          if (!done.ids.has(m.key)) {
            setState(m.key, 'creating')
            checkStop()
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
              checkStop()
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
      const text = error instanceof Stopped ? null : parseTxError(error)
      if (error instanceof Stopped) toast.info(t('Stopped. Nothing else will be sent.'))
      if (text) toast.error(text)
      if (done.ids.size > 0) toast.info(t('{done} of {total} markets created', { done: done.ids.size, total: items.length }))
      onCreated(null)
      setStates((prev) => Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, v === 'creating' || v === 'seeding' ? 'failed' : v])))
      // What is left (not created, or created and not seeded) can be finished from where it stopped.
      setResumable(items.filter((m) => !done.ids.has(m.key) || (seedRaw > 0n && !(done.yes.has(m.key) && done.no.has(m.key)))))
      stopRunning()
    }
  }

  const run = async () => {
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
    const { list, problems: prepared, blocked } = await prepare(start)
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
  const disabled = running || total === 0 || insufficient
  // About what the network charges (in USDC) for the transactions of this batch. A passkey wallet pays nothing.
  const feeEstimate = wallet.isPasskey ? 0 : total * 0.0113 + (seedRaw > 0n ? total * 2 * 0.0028 + 0.002 : 0)

  return (
    <div className="space-y-4">
      <p className="text-sm" style={{ color: 'var(--muted)' }}>
        {t('Tick the markets you want to create. Times and prices are fixed when you press the button, and your choice is remembered.')}
      </p>

      {!running && (
        <div className="glass-inner space-y-5 rounded-2xl p-4 text-sm">
          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                {t('Crypto')} <span className="font-normal tabular-nums" style={{ color: 'var(--subtle)' }}>· {cryptoCount}</span>
              </span>
              <GroupToggle keys={LADDER_PAIRS.flatMap((p) => hoursFor(p.symbol).map((h) => cryptoKey(p.symbol, h)))} selected={selected} onToggle={toggleGroup} />
            </div>
            <div className="grid grid-cols-[minmax(4.5rem,auto)_repeat(4,minmax(0,1fr))] items-center gap-1.5">
              <span />
              {HORIZONS.map((h) => (
                <button
                  key={h}
                  type="button"
                  onClick={() => toggleGroup(LADDER_PAIRS.filter((p) => hoursFor(p.symbol).includes(h)).map((p) => cryptoKey(p.symbol, h)))}
                  className="min-h-9 rounded-lg text-xs font-bold tabular-nums hover:bg-[var(--hover)]"
                  style={{ color: 'var(--ink-2)' }}
                  title={t('Tick or clear the whole column')}
                >
                  {h}h
                </button>
              ))}
              {LADDER_PAIRS.map((pair) => (
                <Fragment key={pair.symbol}>
                  <button
                    type="button"
                    onClick={() => toggleGroup(hoursFor(pair.symbol).map((h) => cryptoKey(pair.symbol, h)))}
                    className="min-h-11 rounded-lg px-2 text-left text-sm font-semibold hover:bg-[var(--hover)]"
                    style={{ color: 'var(--ink)' }}
                    title={t('Tick or clear the whole row')}
                  >
                    {pair.symbol}
                  </button>
                  {HORIZONS.map((h) =>
                    hoursFor(pair.symbol).includes(h) ? (
                      <label key={h} className="flex min-h-11 cursor-pointer items-center justify-center rounded-lg hover:bg-[var(--hover)]">
                        <input
                          type="checkbox"
                          className="size-5 accent-[var(--accent)]"
                          aria-label={`${pair.symbol} ${h}h`}
                          checked={selected.has(cryptoKey(pair.symbol, h))}
                          onChange={() => toggleGroup([cryptoKey(pair.symbol, h)])}
                        />
                      </label>
                    ) : (
                      <span key={h} className="text-center text-xs" style={{ color: 'var(--subtle)' }} aria-hidden="true">
                        -
                      </span>
                    ),
                  )}
                </Fragment>
              ))}
            </div>
            <p className="mt-2 text-xs" style={{ color: 'var(--muted)' }}>
              {t('The reference is the average of CoinGecko and DefiLlama, and the batch is blocked if they differ by more than 0.5%.')}
            </p>
          </div>

          <div>
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold" style={{ color: 'var(--ink)' }}>
                {t('Nasdaq stocks')} <span className="font-normal tabular-nums" style={{ color: 'var(--subtle)' }}>· {selectedStocks.length}</span>
              </span>
              <GroupToggle keys={STOCKS.map((x) => stockKey(x.ticker))} selected={selected} onToggle={toggleGroup} />
            </div>
            <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
              {STOCKS.map((stock, i) => {
                const price = opens[i].data
                return (
                  <label key={stock.ticker} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-lg px-2 hover:bg-[var(--hover)]">
                    <input
                      type="checkbox"
                      className="size-5 shrink-0 accent-[var(--accent)]"
                      aria-label={stock.ticker}
                      checked={selected.has(stockKey(stock.ticker))}
                      onChange={() => toggleGroup([stockKey(stock.ticker)])}
                    />
                    <span className="min-w-0">
                      <span className="block text-sm font-semibold" style={{ color: 'var(--ink)' }}>{stock.ticker}</span>
                      {session.block === null && (
                        <span className="block text-[11px] tabular-nums" style={{ color: 'var(--subtle)' }}>
                          {typeof price === 'number' ? formatUsd2(price) : '...'}
                        </span>
                      )}
                    </span>
                  </label>
                )
              })}
            </div>
            {stockBlock && (
              <p className="mt-2 flex items-start gap-1.5 text-xs font-semibold" style={{ color: 'var(--danger)' }}>
                <TriangleAlert className="mt-0.5 size-3.5 shrink-0" /> {blockText(stockBlock)}
              </p>
            )}
            {withStocks && session.block === null && STOCKS.some((x, i) => selected.has(stockKey(x.ticker)) && typeof opens[i].data !== 'number') && (
              <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
                {t('The opening price is not available yet for {list}. These markets were not created. Try again in a minute.', { list: STOCKS.filter((x, i) => selected.has(stockKey(x.ticker)) && typeof opens[i].data !== 'number').map((x) => x.ticker).join(', ') })}
              </p>
            )}
          </div>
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
          {running && (
            <button
              type="button"
              disabled={stopping}
              onClick={() => {
                stopRequested.current = true
                setStopping(true)
              }}
              className="glass-inner mt-3 flex min-h-11 w-full items-center justify-center rounded-xl text-sm font-semibold disabled:opacity-60"
              style={{ color: 'var(--danger)' }}
            >
              {stopping ? t('Working...') : t('Stop after this confirmation')}
            </button>
          )}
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
                  {t('Betting ends {close}. Result {result}.', { close: formatUtcLocal(m.closeTime, lang, false), result: formatUtcLocal(m.resultTime, lang, false) })}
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
      {!wallet.isPasskey && total > 0 && (
        <p className="text-xs tabular-nums" style={{ color: 'var(--subtle)' }}>
          {t('Network fees: about {fee} USDC', { fee: feeEstimate.toFixed(3) })}
        </p>
      )}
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
          onClick={() => void run()}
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

    </div>
  )
}
