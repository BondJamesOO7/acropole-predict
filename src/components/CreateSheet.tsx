import { useState } from 'react'
import { toast } from 'sonner'
import { Check, Clock, Loader2, Users } from 'lucide-react'
import { ConnectKitButton } from 'connectkit'
import { erc20Abi, parseEventLogs } from 'viem'
import { usePublicClient, useReadContract, useSwitchChain } from 'wagmi'
import { useWallet } from '@/lib/wallet'
import { DAILY_ASSETS, buildReferenceMarket, tonightWindow } from '@/lib/templates'
import { CPI_RELEASES, FOMC_DECISIONS, FRED_CPI_SERIES, FRED_FED_SERIES } from '@/lib/stocks'
import { fetchCpiYoy, fetchFedUpper } from '@/lib/marketData'
import { formatUsdc, parseUsdc } from '@/onchain-money'
import { Sheet } from './Sheet'
import { OddsBlock } from './OddsBlock'
import { SourceNote } from './SourceNote'
import { useArcStats, usePrices } from '@/hooks/useMarketData'
import { useNow } from '@/hooks/useNow'
import { T, localeTag, useI18n, useT } from '@/lib/i18n'
import { marketAbi } from '@/lib/marketAbi'
import { marketAbiV2 } from '@/lib/marketAbiV2'
import {
  ARC_CHAIN_ID,
  CATEGORIES,
  CATEGORY_LABELS,
  CRYPTO_SOURCE_POLICY,
  DEFILLAMA_SOURCE_POLICY,
  FRED_SOURCE_POLICY,
  NASDAQ_SOURCE_POLICY,
  MIN_BUFFER_HOURS,
  MARKET_ADDRESS,
  USDC_ADDRESS,
  encodeQuestion,
  CURRENT_VERSION,
  formatClock,
  formatCountdown,
  market,
  parseTxError,
  type Category,
  type MarketView,
} from '@/lib/market'
import { findDuplicate, fingerprintOf } from '@/lib/duplicates'

interface CreateSheetProps {
  open: boolean
  onClose: () => void
  /** Called with the new market id as soon as the market exists onchain. */
  onCreated: (marketId: number | null) => void
  /** The markets that already exist, to stop the same question from being created twice. */
  markets: MarketView[]
}

const PRESETS = [
  { label: T('1 day'), seconds: 86400 },
  { label: T('3 days'), seconds: 3 * 86400 },
  { label: T('7 days'), seconds: 7 * 86400 },
  { label: T('30 days'), seconds: 30 * 86400 },
]

const MIN_LEAD_SECONDS = 120

interface Template {
  id: string
  /** CoinGecko pair, for example BTC/USD. */
  pair: string
  /** Name shown when the ticker alone is unclear. */
  note?: string
  /** Chip label. Tickers are not translated. */
  chip: string
  category: Category
}

const TEMPLATES: Template[] = [
  { id: 'btc', pair: 'BTC/USD', chip: 'BTC', category: 'Crypto' },
  { id: 'eth', pair: 'ETH/USD', chip: 'ETH', category: 'Crypto' },
  { id: 'sol', pair: 'SOL/USD', note: 'Solana', chip: 'SOL', category: 'Crypto' },
  { id: 'hype', pair: 'HYPE/USD', note: 'Hyperliquid', chip: 'HYPE', category: 'Crypto' },
  { id: 'paxg', pair: 'PAXG/USD', note: 'Gold', chip: 'PAXG', category: 'RWA' },
  { id: 'ondo', pair: 'ONDO/USD', chip: 'ONDO', category: 'RWA' },
  { id: 'ethbtc', pair: 'ETH/BTC', chip: 'ETH vs BTC', category: 'Crypto' },
]

const DAY_SECONDS = 86400

type ArcKind = 'tvl' | 'stable'

const ARC_TEMPLATES: { kind: ArcKind; chip: string }[] = [
  { kind: 'tvl', chip: T('Arc TVL') },
  { kind: 'stable', chip: T('Arc stablecoins') },
]

function utcDay(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
    timeZone: 'UTC',
  })
}

type TemplateMode = 'tonight' | 'next'

/** Result time (next 00:00 UTC that leaves the betting cutoff) and betting cutoff for a template. */
function windowFor(nowSeconds: number, mode: TemplateMode) {
  if (mode === 'tonight') {
    const earliest = nowSeconds + MIN_LEAD_SECONDS + MIN_BUFFER_HOURS * 3600 + 300
    const end = Math.ceil(earliest / DAY_SECONDS) * DAY_SECONDS
    return { end, bufferHours: MIN_BUFFER_HOURS }
  }
  let ref = (Math.floor(nowSeconds / DAY_SECONDS) + 1) * DAY_SECONDS
  if (ref - nowSeconds < 10 * 60) ref += DAY_SECONDS
  return { end: ref + DAY_SECONDS, bufferHours: 24 }
}

/** A round level near the live price, so a fixed-level market starts close to even odds. */
function niceLevel(price: number): number {
  const step = price >= 10000 ? 500 : price >= 1000 ? 50 : price >= 100 ? 5 : price >= 10 ? 0.5 : price >= 1 ? 0.05 : 0.005
  return Number((Math.round(price / step) * step).toFixed(4))
}

function levelText(value: number): string {
  return `$${value.toLocaleString('en-US', { maximumFractionDigits: 4 })}`
}

function roundUp(value: number, step: number): number {
  return Math.ceil(value / step) * step
}

/** A market about the Arc chain, read from DefiLlama. The level is set a little above today's value. */
function buildArcTemplate(kind: ArcKind, current: number, nowSeconds: number, mode: TemplateMode) {
  const { end, bufferHours } = windowFor(nowSeconds, mode)
  const threshold = roundUp(current * 1.02, kind === 'tvl' ? 10_000_000 : 50_000_000)
  const short = `$${Math.round(threshold / 1_000_000).toLocaleString('en-US')}M`
  const full = `$${threshold.toLocaleString('en-US')}`
  const title =
    kind === 'tvl'
      ? `Will Arc chain TVL be above ${short} on ${utcDay(end)} (DefiLlama)?`
      : `Will stablecoins on Arc be above ${short} on ${utcDay(end)} (DefiLlama)?`
  const rule =
    kind === 'tvl'
      ? `Arc chain TVL on DefiLlama at 00:00 UTC on ${utcDay(end)} is above ${full}.`
      : `Stablecoins on Arc on DefiLlama at 00:00 UTC on ${utcDay(end)} are above ${full}.`
  return { title, rule, resultTime: end, bufferHours }
}

/**
 * Builds a crypto market that compares two 00:00 UTC prices.
 * - tonight: the result is the next 00:00 UTC that leaves room for the 2 hour betting cutoff. The starting
 *   price (the previous 00:00 UTC) is already known. Betting closes 2 hours before the result.
 * - next: betting closes at the next 00:00 UTC (the starting price) and the result is one day later, so
 *   nobody bets knowing the starting price.
 */
function buildTemplate(tpl: Template, nowSeconds: number, mode: TemplateMode) {
  let ref: number
  let end: number
  if (mode === 'tonight') {
    const earliest = nowSeconds + MIN_LEAD_SECONDS + MIN_BUFFER_HOURS * 3600 + 300
    end = Math.ceil(earliest / DAY_SECONDS) * DAY_SECONDS
    ref = end - DAY_SECONDS
  } else {
    ref = (Math.floor(nowSeconds / DAY_SECONDS) + 1) * DAY_SECONDS
    if (ref - nowSeconds < 10 * 60) ref += DAY_SECONDS
    end = ref + DAY_SECONDS
  }
  const [base] = tpl.pair.split('/')
  const label = tpl.note ? `${base} (${tpl.note})` : base
  const title =
    tpl.id === 'ethbtc'
      ? `Will ETH outperform BTC between ${utcDay(ref)} and ${utcDay(end)}?`
      : `Will ${label} close higher on ${utcDay(end)} than on ${utcDay(ref)}?`
  const rule = `${tpl.pair} price on CoinGecko at 00:00 UTC on ${utcDay(end)} is higher than at 00:00 UTC on ${utcDay(ref)}.`
  return { title, rule, resultTime: end, bufferHours: mode === 'tonight' ? MIN_BUFFER_HOURS : (end - ref) / 3600 }
}
const MAX_LEAD_SECONDS = 365 * 86400
const BUFFER_OPTIONS = [2, 6, 12, 24, 48]

function toLocalInput(unixSeconds: number): string {
  const d = new Date(unixSeconds * 1000)
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset())
  return d.toISOString().slice(0, 16)
}

function toRaw(value: string): bigint {
  try {
    return value ? parseUsdc(value) : 0n
  } catch {
    return 0n
  }
}

function amountInput(setter: (v: string) => void) {
  return (event: { target: { value: string } }) => {
    const value = event.target.value.replace(/[^0-9.]/g, '')
    if (/^\d*\.?\d{0,6}$/.test(value)) setter(value)
  }
}

type StepStatus = 'pending' | 'active' | 'done'

export function CreateSheet({ open, onClose, onCreated, markets }: CreateSheetProps) {
  const t = useT()
  return (
    <Sheet open={open} title={t('Create a market')} onClose={onClose} wide>
      {open && <CreateForm onClose={onClose} onCreated={onCreated} markets={markets} />}
    </Sheet>
  )
}

function CreateForm({ onClose, onCreated, markets }: { onClose: () => void; onCreated: (id: number | null) => void; markets: MarketView[] }) {
  const { t, lang } = useI18n()
  const now = useNow()
  const { address, isConnected, wrongChain, write } = useWallet()
  const { switchChain } = useSwitchChain()
  const client = usePublicClient({ chainId: ARC_CHAIN_ID })

  const [title, setTitle] = useState('')
  const [description, setDescription] = useState('')
  const [priceRule, setPriceRule] = useState('')
  const [category, setCategory] = useState<Category>('Crypto')
  const [resultAt, setResultAt] = useState(() => toLocalInput(Math.floor(Date.now() / 1000) + 86400))
  const [bufferHours, setBufferHours] = useState(MIN_BUFFER_HOURS)
  const [templateMode, setTemplateMode] = useState<TemplateMode>('tonight')
  const [seedYes, setSeedYes] = useState('')
  const [seedNo, setSeedNo] = useState('')
  const [steps, setSteps] = useState<{ id: string; label: string; status: StepStatus }[] | null>(null)
  const [running, setRunning] = useState(false)

  const balance = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: ARC_CHAIN_ID,
    query: { enabled: !!address },
  })

  const resultTime = Math.floor(new Date(resultAt).getTime() / 1000)
  const closeTime = resultTime - bufferHours * 3600
  const closeValid =
    Number.isFinite(resultTime) && closeTime >= now + MIN_LEAD_SECONDS && resultTime <= now + MAX_LEAD_SECONDS
  const firstMidnight = (() => {
    const earliest = now + MIN_LEAD_SECONDS + bufferHours * 3600
    return Math.ceil(earliest / DAY_SECONDS) * DAY_SECONDS
  })()
  const midnights = [0, 1, 2, 3].map((i) => firstMidnight + i * DAY_SECONDS)
  const closeText = closeValid
    ? new Date(closeTime * 1000).toLocaleString(localeTag(lang), { dateStyle: 'medium', timeStyle: 'short' })
    : ''
  const titleOk = title.trim().length >= 5 && title.trim().length <= 100
  const yesRaw = toRaw(seedYes)
  const noRaw = toRaw(seedNo)
  const seedTotal = yesRaw + noRaw
  const insufficient = seedTotal > (balance.data ?? 0n)
  const arcStats = useArcStats()
  const [useLlama, setUseLlama] = useState(false)
  const [useFred, setUseFred] = useState(false)

  const applyArcTemplate = (kind: ArcKind) => {
    const current = kind === 'tvl' ? arcStats.data?.tvl : arcStats.data?.stablecoins
    if (current === undefined) {
      toast.error(t('Arc data is not loaded yet. Try again in a moment.'))
      return
    }
    const built = buildArcTemplate(kind, current, Math.floor(Date.now() / 1000), templateMode)
    setTitle(built.title)
    setDescription(built.rule)
    setCategory('Arc Ecosystem')
    setPriceRule('')
    setUseLlama(true)
    setUseFred(false)
    setResultAt(toLocalInput(built.resultTime))
    setBufferHours(built.bufferHours)
  }

  const [templateBusy, setTemplateBusy] = useState(false)

  /** US CPI market for the next report: "year over year inflation above the last known number". Resolves from FRED. */
  const applyCpiTemplate = async () => {
    const nowSeconds = Math.floor(Date.now() / 1000)
    const buffer = 12
    const release = Object.entries(CPI_RELEASES)
      .map(([month, date]) => ({ month, result: Date.parse(`${date}T16:00:00Z`) / 1000 }))
      .find((r) => r.result - buffer * 3600 >= nowSeconds + MIN_LEAD_SECONDS + 300)
    if (!release) {
      toast.error(t('No upcoming CPI release is listed. Write the market by hand.'))
      return
    }
    const [year, month] = release.month.split('-').map(Number)
    setTemplateBusy(true)
    // The newest month that already has a number, so the level to beat is a real, known inflation figure.
    let known: number | null = null
    for (let back = 1; back <= 4 && known === null; back++) {
      known = await fetchCpiYoy(Math.floor(Date.UTC(year, month - 1 - back, 1) / 1000))
    }
    setTemplateBusy(false)
    if (known === null) {
      toast.error(t('Could not read the reference value. Try again in a moment.'))
      return
    }
    const label = `${new Date(Date.UTC(year, month - 1, 1)).toLocaleDateString('en-US', { month: 'short', timeZone: 'UTC' })} ${year}`
    setUseLlama(false)
    setUseFred(true)
    setCategory('Economy')
    setPriceRule('')
    setTitle(`Will US CPI inflation for ${label} be above ${known.toFixed(1)}% (year over year)?`)
    setDescription(`US CPI inflation (year over year, FRED ${FRED_CPI_SERIES}) for ${label} is above ${known.toFixed(1)}%.`)
    setResultAt(toLocalInput(release.result))
    setBufferHours(buffer)
  }

  /** Fed decision market: the upper limit of the target range after the next FOMC meeting, read from FRED. */
  const applyFedTemplate = async (move: 'cut' | 'hold' | 'hike') => {
    const nowSeconds = Math.floor(Date.now() / 1000)
    const buffer = 24
    const decision = FOMC_DECISIONS.map((d) => ({ date: d, result: Date.parse(`${d}T12:00:00Z`) / 1000 + 86400 })).find(
      (d) => d.result - buffer * 3600 >= nowSeconds + MIN_LEAD_SECONDS + 300,
    )
    if (!decision) {
      toast.error(t('No upcoming FOMC meeting is listed. Write the market by hand.'))
      return
    }
    setTemplateBusy(true)
    let current: number | null = null
    const today = Math.floor(nowSeconds / DAY_SECONDS) * DAY_SECONDS
    for (let back = 0; back <= 5 && current === null; back++) current = await fetchFedUpper(today - back * DAY_SECONDS)
    setTemplateBusy(false)
    if (current === null) {
      toast.error(t('Could not read the reference value. Try again in a moment.'))
      return
    }
    const decisionDay = utcDay(Date.parse(`${decision.date}T00:00:00Z`) / 1000)
    const effectiveDay = utcDay(Date.parse(`${decision.date}T00:00:00Z`) / 1000 + DAY_SECONDS)
    const verb = move === 'cut' ? 'cut' : move === 'hike' ? 'raise' : 'hold'
    const compare = move === 'cut' ? 'below' : move === 'hike' ? 'above' : 'at'
    setUseLlama(false)
    setUseFred(true)
    setCategory('Economy')
    setPriceRule('')
    setTitle(`Will the Fed ${verb} rates at the ${decisionDay} FOMC meeting?`)
    setDescription(`Fed funds target rate upper limit (FRED ${FRED_FED_SERIES}) on ${effectiveDay} is ${compare} ${current.toFixed(2)}%.`)
    setResultAt(toLocalInput(decision.result))
    setBufferHours(buffer)
  }

  const prices = usePrices()
  const [levelAsset, setLevelAsset] = useState<string | null>(null)
  const [levelInput, setLevelInput] = useState('')

  /** A "close above a fixed level" market. The title and the rule are built from the same number. */
  const applyLevel = (id: string, level: number) => {
    const tpl = TEMPLATES.find((x) => x.id === id)
    if (!tpl || !(level > 0)) return
    const { end, bufferHours: buffer } = windowFor(Math.floor(Date.now() / 1000), templateMode)
    const [base] = tpl.pair.split('/')
    setUseLlama(false)
    setUseFred(false)
    setTitle(`Will ${base} close above ${levelText(level)} on ${utcDay(end)} at 00:00 UTC?`)
    setDescription('')
    setCategory(tpl.category)
    setPriceRule(`${base}/USD price on CoinGecko at 00:00 UTC on ${utcDay(end)} is above ${levelText(level)}.`)
    setResultAt(toLocalInput(end))
    setBufferHours(buffer)
  }

  const pickLevelAsset = (tpl: Template) => {
    const [base] = tpl.pair.split('/')
    const live = prices.data?.find((row) => row.symbol === base)?.usd
    if (live === undefined) {
      toast.error(t('Market data is unavailable right now.'))
      return
    }
    const level = niceLevel(live)
    setLevelAsset(tpl.id)
    setLevelInput(String(level))
    applyLevel(tpl.id, level)
  }
  const applyTemplate = async (tpl: Template) => {
    setUseLlama(false)
    setUseFred(false)
    const nowSeconds = Math.floor(Date.now() / 1000)
    let built = buildTemplate(tpl, nowSeconds, templateMode)
    if (templateMode === 'tonight') {
      // The starting price is already known, so it is written in the title and in the rule.
      const asset = DAILY_ASSETS.find((a) => a.id === tpl.id)
      const window = tonightWindow(nowSeconds, MIN_LEAD_SECONDS, MIN_BUFFER_HOURS)
      setTemplateBusy(true)
      const withReference = asset ? await buildReferenceMarket(asset, window.start, window.end) : null
      setTemplateBusy(false)
      if (!withReference) {
        toast.error(t('Could not read the reference price. Try again in a moment.'))
        return
      }
      built = { ...built, title: withReference.title, rule: withReference.rule }
    }
    setTitle(built.title)
    setDescription('')
    setCategory(tpl.category)
    setPriceRule(built.rule)
    setResultAt(toLocalInput(built.resultTime))
    setBufferHours(built.bufferHours)
  }

  // Crypto and real-world asset markets are both priced by CoinGecko, so both carry the price rule and the source.
  const isCrypto = category === 'Crypto' || category === 'RWA'
  // A rule about an official Nasdaq close is settled by Yahoo Finance, not CoinGecko.
  const nasdaqRule = isCrypto && /official Nasdaq closing price/.test(priceRule)
  const ruleOk = !isCrypto || priceRule.trim().length >= 10
  const fullDescription = isCrypto
    ? [priceRule.trim(), description.trim(), nasdaqRule ? NASDAQ_SOURCE_POLICY : CRYPTO_SOURCE_POLICY].filter(Boolean).join(' ')
    : useLlama
      ? [description.trim(), DEFILLAMA_SOURCE_POLICY].filter(Boolean).join(' ')
      : useFred
        ? [description.trim(), FRED_SOURCE_POLICY].filter(Boolean).join(' ')
        : description.trim()
  const previewDescription = [isCrypto ? priceRule.trim() : '', description.trim()].filter(Boolean).join(' ')
  // The same asset, target price (within 0.5%) and day, in any wording, above or below, is blocked.
  const duplicate = closeValid ? findDuplicate(markets, fingerprintOf(title, `${priceRule} ${description}`, resultTime)) : null
  const valid = titleOk && ruleOk && closeValid && !insufficient && !duplicate

  const setStep = (id: string, status: StepStatus) =>
    setSteps((prev) => prev?.map((s) => (s.id === id ? { ...s, status } : s)) ?? null)

  const submit = async () => {
    if (!MARKET_ADDRESS || !client || !address || !valid) return
    setRunning(true)
    let marketId: number | null = null
    try {
      const list = [{ id: 'create', label: t('Create market'), status: 'active' as StepStatus }]
      if (seedTotal > 0n) {
        const allowance = await client.readContract({
          address: USDC_ADDRESS,
          abi: erc20Abi,
          functionName: 'allowance',
          args: [address, MARKET_ADDRESS],
        })
        if (allowance < seedTotal) list.push({ id: 'approve', label: t('Allow USDC for seed'), status: 'pending' })
        if (yesRaw > 0n) list.push({ id: 'yes', label: t('Seed {amount} USDC on YES', { amount: formatUsdc(yesRaw) }), status: 'pending' })
        if (noRaw > 0n) list.push({ id: 'no', label: t('Seed {amount} USDC on NO', { amount: formatUsdc(noRaw) }), status: 'pending' })
      }
      setSteps(list)

      const createHash = await write({
        address: MARKET_ADDRESS,
        ...market,
        functionName: 'createMarket',
        // The newer contract stores the result time itself; the first one keeps it inside the question text.
        args:
          CURRENT_VERSION === 2
            ? [encodeQuestion(category, title, fullDescription), BigInt(closeTime), BigInt(resultTime)]
            : [encodeQuestion(category, title, fullDescription, resultTime), BigInt(closeTime)],
      })
      const receipt = await client.waitForTransactionReceipt({ hash: createHash })
      const created =
        CURRENT_VERSION === 2
          ? parseEventLogs({ abi: marketAbiV2, eventName: 'MarketCreated', logs: receipt.logs })
          : parseEventLogs({ abi: marketAbi, eventName: 'MarketCreated', logs: receipt.logs })
      marketId = created[0] ? Number(created[0].args.marketId) : null
      if (marketId === null) {
        const count = await client.readContract({ address: MARKET_ADDRESS, ...market, functionName: 'marketCount' })
        marketId = Number(count) - 1
      }
      setStep('create', 'done')
      onCreated(marketId)

      for (const step of list.slice(1)) {
        setStep(step.id, 'active')
        if (step.id === 'approve') {
          const h = await write({
            address: USDC_ADDRESS,
            abi: erc20Abi,
            functionName: 'approve',
            args: [MARKET_ADDRESS, seedTotal],
          })
          await client.waitForTransactionReceipt({ hash: h })
        } else {
          const h = await write({
            address: MARKET_ADDRESS,
            ...market,
            functionName: 'bet',
            args: [BigInt(marketId), step.id === 'yes', step.id === 'yes' ? yesRaw : noRaw],
          })
          await client.waitForTransactionReceipt({ hash: h })
        }
        setStep(step.id, 'done')
      }

      toast.success(seedTotal > 0n ? t('Market created and seeded') : t('Market created'))
      onCreated(marketId)
      onClose()
    } catch (error) {
      const text = parseTxError(error)
      if (marketId !== null) {
        toast.error(t('Your market was created, but the seed bet did not finish. You can bet from the market card.'))
        onCreated(marketId)
        onClose()
        return
      }
      if (text) toast.error(text)
      setSteps(null)
      setRunning(false)
    }
  }

  let label = t('Create market')
  if (wrongChain) label = t('Switch to Arc Testnet')
  else if (!titleOk) label = t('Add a title (at least 5 characters)')
  else if (!ruleOk) label = t('Add the price rule (at least 10 characters)')
  else if (!closeValid) label = t('Pick a result time at least 2 hours from now')
  else if (duplicate) label = t('This market already exists (Market #{id})', { id: duplicate.id + 1 })
  else if (insufficient) label = t('Seed is higher than your USDC balance')
  else if (running) label = t('Working...')
  else if (seedTotal > 0n) label = t('Create and seed {amount} USDC', { amount: formatUsdc(seedTotal) })

  const label2 = 'mb-1.5 block text-xs font-semibold uppercase tracking-[0.08em]'
  const field = 'glass-inner w-full rounded-2xl px-3 text-sm outline-none placeholder:text-[color:var(--subtle)] focus:border-[var(--accent)]'

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <div>
          <span className={label2} style={{ color: 'var(--subtle)' }}>{t('Quick templates')}</span>
          <div className="mb-2 flex flex-wrap gap-2" role="group" aria-label={t('Template timing')}>
            {(['tonight', 'next'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                onClick={() => setTemplateMode(mode)}
                aria-pressed={templateMode === mode}
                className="min-h-9 rounded-full px-3 text-xs font-semibold transition-colors"
                style={{
                  background: templateMode === mode ? 'var(--accent)' : 'var(--surface-strong)',
                  color: templateMode === mode ? 'var(--accent-ink)' : 'var(--ink-2)',
                }}
              >
                {mode === 'tonight' ? t('Ends at next 00:00 UTC') : t('Starts at next 00:00 UTC, 24 hours')}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            {TEMPLATES.map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => void applyTemplate(tpl)}
                disabled={running || templateBusy}
                className="glass-inner min-h-10 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)] disabled:opacity-40"
                style={{ color: 'var(--ink)' }}
              >
                {tpl.id === 'ethbtc' ? tpl.chip : t('{symbol} up or down', { symbol: tpl.chip })}
              </button>
            ))}
            {ARC_TEMPLATES.map((a) => (
              <button
                key={a.kind}
                type="button"
                onClick={() => applyArcTemplate(a.kind)}
                disabled={running}
                className="glass-inner min-h-10 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)] disabled:opacity-40"
                style={{ color: 'var(--ink)' }}
              >
                {t(a.chip)}
              </button>
            ))}
          </div>
          <span className={label2 + ' mt-3'} style={{ color: 'var(--subtle)' }}>{t('Economy (FRED)')}</span>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('Economy (FRED)')}>
            <button
              type="button"
              onClick={() => void applyCpiTemplate()}
              disabled={running || templateBusy}
              className="glass-inner min-h-10 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)] disabled:opacity-40"
              style={{ color: 'var(--ink)' }}
            >
              {t('US CPI')}
            </button>
            {(['cut', 'hold', 'hike'] as const).map((move) => (
              <button
                key={move}
                type="button"
                onClick={() => void applyFedTemplate(move)}
                disabled={running || templateBusy}
                className="glass-inner min-h-10 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)] disabled:opacity-40"
                style={{ color: 'var(--ink)' }}
              >
                {move === 'cut' ? t('Fed cut') : move === 'hold' ? t('Fed hold') : t('Fed hike')}
              </button>
            ))}
          </div>
          <span className={label2 + ' mt-3'} style={{ color: 'var(--subtle)' }}>{t('Price level')}</span>
          <div className="flex flex-wrap items-center gap-2" role="group" aria-label={t('Price level')}>
            {TEMPLATES.filter((tpl) => tpl.id !== 'ethbtc').map((tpl) => (
              <button
                key={tpl.id}
                type="button"
                onClick={() => pickLevelAsset(tpl)}
                aria-pressed={levelAsset === tpl.id}
                disabled={running}
                className="glass-inner min-h-10 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)] disabled:opacity-40"
                style={{ color: 'var(--ink)', borderColor: levelAsset === tpl.id ? 'var(--accent)' : undefined }}
              >
                {tpl.chip}
              </button>
            ))}
            {levelAsset && (
              <label className="glass-inner flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-semibold">
                <span style={{ color: 'var(--subtle)' }}>{t('Level (USD)')}</span>
                <input
                  value={levelInput}
                  inputMode="decimal"
                  onChange={(e) => {
                    const value = e.target.value.replace(/[^0-9.]/g, '')
                    setLevelInput(value)
                    applyLevel(levelAsset, Number(value))
                  }}
                  className="w-24 bg-transparent text-right tabular-nums outline-none"
                  style={{ color: 'var(--ink)' }}
                  aria-label={t('Level (USD)')}
                />
              </label>
            )}
          </div>
          <p className="mt-1.5 text-xs" style={{ color: 'var(--subtle)' }}>
            {t('One tap fills the form with a 24 hour market. Check the details, then create it.')}
          </p>
        </div>

        <label className="block">
          <span className={label2} style={{ color: 'var(--subtle)' }}>{t('Title')}</span>
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            maxLength={100}
            placeholder="Will BTC close above $100,000 on Friday?"
            className={`${field} min-h-12`}
            style={{ color: 'var(--ink)' }}
          />
        </label>

        <label className="block">
          <span className={label2} style={{ color: 'var(--subtle)' }}>{t('Description (optional)')}</span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={200}
            rows={2}
            placeholder={isCrypto ? t('Extra rules, if any. The source (CoinGecko) is added for you.') : t('How the result will be decided, source, extra rules...')}
            className={`${field} resize-none py-3`}
            style={{ color: 'var(--ink)' }}
          />
        </label>

        <div>
          <span className={label2} style={{ color: 'var(--subtle)' }}>{t('Category')}</span>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => {
                  if (c !== category) setUseLlama(false)
                  setCategory(c)
                }}
                aria-pressed={category === c}
                className="min-h-11 rounded-xl text-xs font-semibold transition-colors"
                style={{
                  background: category === c ? 'var(--accent)' : 'var(--surface-strong)',
                  color: category === c ? 'var(--accent-ink)' : 'var(--ink-2)',
                }}
              >
                {t(CATEGORY_LABELS[c])}
              </button>
            ))}
          </div>
        </div>

        {isCrypto && (
          <div className="glass-inner rounded-2xl p-4">
            <label className="block">
              <span className={label2} style={{ color: 'var(--subtle)' }}>{t('Price rule')}</span>
              <input
                value={priceRule}
                onChange={(e) => setPriceRule(e.target.value)}
                maxLength={140}
                placeholder="BTC/USD daily close at 00:00 UTC is above $100,000"
                className={`${field} min-h-12`}
                style={{ color: 'var(--ink)' }}
              />
            </label>
            <p className="mt-2 text-xs leading-snug" style={{ color: 'var(--subtle)' }}>
              {t('Crypto markets are settled with the CoinGecko price. If CoinGecko is down, the CoinMarketCap price is used. Write the pair, the time and the level.')}
            </p>
          </div>
        )}

        <div>
          <label htmlFor="close-at" className={label2} style={{ color: 'var(--subtle)' }}>
            {t('Result time')}
          </label>
          <input
            id="close-at"
            type="datetime-local"
            value={resultAt}
            min={toLocalInput(now + MIN_LEAD_SECONDS + MIN_BUFFER_HOURS * 3600)}
            onChange={(e) => setResultAt(e.target.value)}
            className={`${field} min-h-12`}
            style={{ color: 'var(--ink)' }}
          />
          <div className="mt-2 flex flex-wrap gap-2">
            {PRESETS.map((p) => (
              <button
                key={p.seconds}
                type="button"
                onClick={() => setResultAt(toLocalInput(Math.floor(Date.now() / 1000) + p.seconds))}
                className="min-h-9 rounded-full px-3 text-xs font-semibold transition-colors hover:bg-[var(--hover)]"
                style={{ background: 'var(--surface-strong)', color: 'var(--ink-2)' }}
              >
                {t(p.label)}
              </button>
            ))}
          </div>
          <p className={`${label2} mt-4`} style={{ color: 'var(--subtle)' }}>
            {t('Result at 00:00 UTC')}
          </p>
          <div className="flex flex-wrap gap-2">
            {midnights.map((ts) => (
              <button
                key={ts}
                type="button"
                onClick={() => setResultAt(toLocalInput(ts))}
                aria-pressed={resultTime === ts}
                className="min-h-9 rounded-full px-3 text-xs font-semibold tabular-nums transition-colors hover:bg-[var(--hover)]"
                style={{
                  background: resultTime === ts ? 'var(--accent)' : 'var(--surface-strong)',
                  color: resultTime === ts ? 'var(--accent-ink)' : 'var(--ink-2)',
                }}
              >
                {utcDay(ts)}
              </button>
            ))}
          </div>
          {!closeValid && (
            <p className="mt-1.5 text-xs" style={{ color: 'var(--danger)' }}>
              {t('Choose a result time at least 2 hours and 2 minutes from now and within a year.')}
            </p>
          )}

          <label htmlFor="buffer" className={`${label2} mt-4`} style={{ color: 'var(--subtle)' }}>
            {t('Betting closes before the result')}
          </label>
          <select
            id="buffer"
            value={bufferHours}
            onChange={(e) => setBufferHours(Number(e.target.value))}
            className={`${field} min-h-12`}
            style={{ color: 'var(--ink)' }}
          >
            {BUFFER_OPTIONS.map((h) => (
              <option key={h} value={h}>
                {t('{n} hours before', { n: h })}
              </option>
            ))}
          </select>
          {closeValid && (
            <p className="mt-1.5 text-xs" style={{ color: 'var(--subtle)' }}>
              {t('Betting closes at {time}. No bets are accepted after that, so nobody can bet knowing the result.', { time: closeText })}
            </p>
          )}
        </div>

        <fieldset>
          <legend className={label2} style={{ color: 'var(--subtle)' }}>
            {t('Initial liquidity (optional)')}
          </legend>
          <div className="grid grid-cols-2 gap-3">
            <label className="glass-inner rounded-2xl p-3">
              <span className="text-xs font-semibold" style={{ color: 'var(--success)' }}>{t('YES seed (USDC)')}</span>
              <input
                inputMode="decimal"
                value={seedYes}
                onChange={amountInput(setSeedYes)}
                placeholder="0.00"
                className="display mt-1 w-full bg-transparent text-xl font-bold tabular-nums outline-none placeholder:text-[color:var(--subtle)]"
                style={{ color: 'var(--ink)' }}
              />
            </label>
            <label className="glass-inner rounded-2xl p-3">
              <span className="text-xs font-semibold" style={{ color: 'var(--danger)' }}>{t('NO seed (USDC)')}</span>
              <input
                inputMode="decimal"
                value={seedNo}
                onChange={amountInput(setSeedNo)}
                placeholder="0.00"
                className="display mt-1 w-full bg-transparent text-xl font-bold tabular-nums outline-none placeholder:text-[color:var(--subtle)]"
                style={{ color: 'var(--ink)' }}
              />
            </label>
          </div>
          <p className="mt-1.5 text-xs" style={{ color: 'var(--subtle)' }}>
            {t('Seed money is a normal bet from your wallet, placed right after the market is created. It can be won or lost like any other bet.')}{' '}
            {t('It is shown publicly on the market as creator liquidity. Splitting it evenly keeps the market from opening empty without taking a side.')}{' '}
            {address && t('Balance: {amount} USDC', { amount: formatUsdc(balance.data ?? 0n) })}
          </p>
        </fieldset>
      </div>

      <div className="space-y-4 lg:sticky lg:top-0 lg:self-start">
        <p className={label2} style={{ color: 'var(--subtle)' }}>{t('Preview')}</p>
        <MarketPreview
          category={category}
          title={title.trim() || t('Your market title appears here')}
          description={previewDescription}
          showSource={isCrypto || useLlama || useFred}
          sourceKind={useFred ? 'fred' : useLlama ? 'defillama' : nasdaqRule ? 'nasdaq' : 'coingecko'}
          secondsLeft={closeValid ? closeTime - now : null}
          resultText={closeValid ? new Date(resultTime * 1000).toLocaleString(localeTag(lang), { dateStyle: 'medium', timeStyle: 'short' }) : null}
          resultSeconds={closeValid ? resultTime - now : null}
          yes={yesRaw}
          no={noRaw}
        />

        {steps && (
          <ol className="glass-inner space-y-2 rounded-2xl p-4 text-sm" aria-live="polite">
            {steps.map((s) => (
              <li key={s.id} className="flex items-center gap-2">
                {s.status === 'done' ? (
                  <Check className="size-4" style={{ color: 'var(--success)' }} />
                ) : s.status === 'active' ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <span className="size-4 rounded-full border" style={{ borderColor: 'var(--border-strong)' }} />
                )}
                <span style={{ color: s.status === 'pending' ? 'var(--subtle)' : 'var(--ink)' }}>{s.label}</span>
              </li>
            ))}
          </ol>
        )}

        {!isConnected ? (
          <ConnectKitButton.Custom>
            {({ show }) => (
              <button
                onClick={show}
                className="btn-primary min-h-12 w-full rounded-2xl text-sm font-semibold transition-all active:scale-[0.99]"
              >
                {t('Connect wallet')}
              </button>
            )}
          </ConnectKitButton.Custom>
        ) : (
          <button
            disabled={!wrongChain && (!valid || running)}
            onClick={wrongChain ? () => switchChain({ chainId: ARC_CHAIN_ID }) : () => void submit()}
            className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {running && <Loader2 className="size-4 animate-spin" />}
            {label}
          </button>
        )}
        <p className="text-xs leading-relaxed" style={{ color: 'var(--subtle)' }}>
          {t('You will set the result after betting closes. If no result is set within 3 days, everyone gets their bet back.')} {t('Markets are written in English so everyone can read them.')}
        </p>
      </div>
    </div>
  )
}

function MarketPreview({
  category,
  title,
  description,
  showSource,
  sourceKind,
  secondsLeft,
  resultText,
  resultSeconds,
  yes,
  no,
}: {
  category: Category
  title: string
  description: string
  showSource: boolean
  sourceKind: 'coingecko' | 'defillama' | 'nasdaq' | 'fred'
  secondsLeft: number | null
  resultText: string | null
  resultSeconds: number | null
  yes: bigint
  no: bigint
}) {
  const t = useT()
  const bettors = yes + no > 0n ? 1 : 0
  return (
    <article className="glass rounded-3xl p-4">
      <div className="flex items-center justify-between">
        <span
          className="rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]"
          style={{ background: 'var(--surface-strong)', color: 'var(--ink-2)' }}
        >
          {t(CATEGORY_LABELS[category])}
        </span>
        <span className="flex items-center gap-1 text-xs" style={{ color: 'var(--subtle)' }}>
          <Users className="size-3.5" /> {bettors === 1 ? t('1 bettor') : t('{n} bettors', { n: bettors })}
        </span>
      </div>
      <h4 className="display mt-3 text-balance text-lg font-semibold leading-snug">{title}</h4>
      {description && (
        <p className="mt-1 line-clamp-2 text-xs" style={{ color: 'var(--muted)' }}>
          {description}
        </p>
      )}
      {showSource && <SourceNote kind={sourceKind} />}
      <div className="glass-inner mt-3 flex items-center gap-2 rounded-xl px-3 py-2 text-sm font-semibold tabular-nums">
        <Clock className="size-4" />
        {secondsLeft === null ? t('Pick a closing time') : t('Betting ends in {time}', { time: formatCountdown(secondsLeft) })}
      </div>
      {resultText && (
        <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
          {t('Result time: {date}', { date: resultText })}
          {resultSeconds !== null && ` · ${t('Result in {time}', { time: formatClock(resultSeconds) })}`}
        </p>
      )}
      <div className="mt-4">
        <OddsBlock totalYes={yes} totalNo={no} />
      </div>
    </article>
  )
}
