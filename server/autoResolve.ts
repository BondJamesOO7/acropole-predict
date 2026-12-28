/**
 * Automatic market resolution. Two minutes after a market's result time the server reads the official source named in
 * the market rule (CoinGecko, DefiLlama, Yahoo Finance for Nasdaq stocks, or FRED for US CPI and the Fed funds target), then records the result onchain with the resolver wallet. The same rule
 * parser the app uses to show the evidence decides the outcome, so what people see and what is recorded always agree.
 */
import { createPublicClient, createWalletClient, defineChain, http, parseAbi, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { requireChain, USDC_DECIMALS } from '../src/onchain-facts.js'
import { COINS, compareLevel, evidenceText, parseRule, type ParsedRule } from '../src/lib/marketData.js'
import { checkSources } from '../src/lib/priceSources.js'
import { saveRecord, type ResolutionRecord } from './records.js'
import { AUTO_RESOLVE_DELAY_SECONDS } from '../src/lib/resolveDelay.js'
import { getHistoricalUsd } from './prices.js'
import { cpiYoy, fedUpperLimit, stockClose, windowPrices } from './sources.js'

export interface AutoResolveEnv {
  RESOLVER_PRIVATE_KEY?: string
  ORACLE_PRIVATE_KEY?: string
  VITE_MARKET_ADDRESS?: string
  VITE_MARKET_V2_ADDRESS?: string
  COINGECKO_API_KEY?: string
  /** Alert level for the resolver wallet, in USDC (default 1). Gas on Arc is paid in USDC. */
  RESOLVER_MIN_BALANCE_USDC?: string
  UPSTASH_REDIS_REST_URL?: string
  UPSTASH_REDIS_REST_TOKEN?: string
  KV_REST_API_URL?: string
  KV_REST_API_TOKEN?: string
}

export interface AutoResolveRequest {
  /** Contract version. Leave out together with marketId to scan both versions (used by the daily job). */
  version?: number
  marketId?: number
  /** Only report the resolver wallet and its balance. Nothing is resolved. */
  status?: boolean
}

export interface AutoResolveResult {
  status: number
  body: {
    ok: boolean
    error?: string
    /** Address of the wallet that records results. It must be the creator, resolver or owner of a market. */
    resolver?: string
    /** Balance of the resolver wallet in USDC (the gas token), as text with 6 decimals. */
    balanceUsdc?: string
    minBalanceUsdc?: string
    lowBalance?: boolean
    settled?: Array<{ version: 1 | 2; id: number; yesWins: boolean; tx: string }>
    waiting?: Array<{ version: 1 | 2; id: number; reason: WaitReason; detail?: string }>
  }
}

export type WaitReason = 'not-due' | 'source-unavailable' | 'sources-disagree' | 'no-rule' | 'busy' | 'already-set' | 'unauthorized' | 'failed'

const ARC_TESTNET_ID = 5042002
/** The contract only allows a result for 3 days after the result time. */
const RESOLUTION_WINDOW_SECONDS = 3 * 24 * 60 * 60
const SCAN_LAST_MARKETS = 35
/** The same market is not tried again sooner than this, however many visitors ask. */
const RETRY_AFTER_MS = 30_000

const MARKET_ABI_V1 = parseAbi([
  'function marketCount() view returns (uint256)',
  'function getMarket(uint256 id) view returns ((string question, address creator, uint64 closeTime, uint256 totalYes, uint256 totalNo, bool resolved, bool yesWins))',
  'function owner() view returns (address)',
  'function resolve(uint256 id, bool yesWins)',
])

const MARKET_ABI_V2 = parseAbi([
  'function marketCount() view returns (uint256)',
  'function getMarket(uint256 id) view returns ((string question, address creator, uint64 closeTime, uint256 totalYes, uint256 totalNo, bool resolved, bool yesWins, uint64 resultTime, bool proposed, uint256 proposedAt, uint256 finalizesAt))',
  'function isRefundable(uint256 id) view returns (bool)',
  'function owner() view returns (address)',
  'function resolver() view returns (address)',
  'function resolve(uint256 id, bool yesWins)',
])

const inFlight = new Set<string>()
const lastTry = new Map<string, number>()
let queue: Promise<unknown> = Promise.resolve()

function resolverKey(env: AutoResolveEnv): Hex | null {
  // Only keys made for this job. A generic PRIVATE_KEY or the faucet key must never be picked up by mistake.
  const raw = env.RESOLVER_PRIVATE_KEY || env.ORACLE_PRIVATE_KEY
  if (!raw) return null
  const clean = raw.trim().replace(/^['"]|['"]$/g, '')
  const hex = clean.startsWith('0x') ? clean : `0x${clean}`
  return /^0x[0-9a-fA-F]{64}$/.test(hex) ? (hex as Hex) : null
}

function contractFor(env: AutoResolveEnv, version: 1 | 2): Address | null {
  const raw = version === 1 ? env.VITE_MARKET_ADDRESS : env.VITE_MARKET_V2_ADDRESS
  return raw && /^0x[0-9a-fA-F]{40}$/.test(raw) ? (raw as Address) : null
}

function clients(key: Hex) {
  const info = requireChain(ARC_TESTNET_ID)
  const chain = defineChain({
    id: ARC_TESTNET_ID,
    name: info.name,
    nativeCurrency: { name: info.nativeCurrency.symbol, symbol: info.nativeCurrency.symbol, decimals: info.nativeCurrency.decimals },
    rpcUrls: { default: { http: [info.rpcUrls[0]] } },
  })
  const transport = http(info.rpcUrls[0])
  const account = privateKeyToAccount(key)
  return {
    publicClient: createPublicClient({ chain, transport }),
    walletClient: createWalletClient({ account, chain, transport }),
  }
}

/* ---------- Reading the official source ---------- */

function coinId(symbol: string): string | null {
  return COINS.find((c) => c.symbol === symbol.toUpperCase())?.id ?? null
}

function formatDay(dayStartUnix: number): string {
  const d = new Date(dayStartUnix * 1000)
  return `${String(d.getUTCDate()).padStart(2, '0')}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${d.getUTCFullYear()}`
}

/** One price read from both sources. Either side can be missing when that source did not answer. */
interface Quote {
  coingecko: number | null
  llama: number | null
}

/** Two sources that differ by more than this on the same price are not trusted: the market waits for a person to look. */
const MAX_SOURCE_GAP = 0.01
/** A result decided by the backup source alone must clear the line by at least this much. */
const BACKUP_MARGIN = 0.001

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function llamaUsd(id: string, unixSeconds: number): Promise<number | null> {
  const json = (await getJson(`https://coins.llama.fi/prices/historical/${unixSeconds}/coingecko:${id}`)) as {
    coins?: Record<string, { price?: unknown }>
  } | null
  const price = json?.coins?.[`coingecko:${id}`]?.price
  return typeof price === 'number' && price > 0 ? price : null
}

async function usdOn(symbol: string, dayStartUnix: number, env: AutoResolveEnv): Promise<Quote | null> {
  const id = coinId(symbol)
  if (!id) return null
  // A day that has not started has no price yet. Without this check the source would answer with today's price.
  if (dayStartUnix > Math.floor(Date.now() / 1000)) return null
  const backup = llamaUsd(id, dayStartUnix)
  // CoinGecko limits free calls hard, so ask up to three times with a pause.
  let coingecko: number | null = null
  for (let attempt = 0; attempt < 3 && coingecko === null; attempt++) {
    const res = await getHistoricalUsd(id, formatDay(dayStartUnix), env)
    if (typeof res.body.usd === 'number' && res.body.usd > 0) coingecko = res.body.usd
    else if (attempt < 2) await wait(2000 * (attempt + 1))
  }
  const llama = await backup
  return coingecko === null && llama === null ? null : { coingecko, llama }
}

async function pairOn(base: string, quote: string, dayStartUnix: number, env: AutoResolveEnv): Promise<Quote | null> {
  const baseUsd = await usdOn(base, dayStartUnix, env)
  if (baseUsd === null) return null
  if (quote.toUpperCase() === 'USD') return baseUsd
  const quoteUsd = await usdOn(quote, dayStartUnix, env)
  if (quoteUsd === null) return null
  const ratio = (a: number | null, b: number | null) => (a !== null && b !== null ? a / b : null)
  return { coingecko: ratio(baseUsd.coingecko, quoteUsd.coingecko), llama: ratio(baseUsd.llama, quoteUsd.llama) }
}

/** The answer of the rules below: YES or NO, null while there is not enough data, or 'disagree' when the sources conflict. */
type Outcome = boolean | null | 'disagree'

/**
 * Decides one comparison with two sources. CoinGecko is the official source and DefiLlama prices are the cross-check:
 * - both answer and agree: record the result;
 * - both answer and differ on the outcome or by more than 1%: record nothing, flag it;
 * - only CoinGecko answers: record the result;
 * - only DefiLlama answers: record it only when it is not close to the line.
 */
export function decide(compare: (source: 'coingecko' | 'llama') => { yes: boolean; distance: number } | null, gap: () => number | null): Outcome {
  const cg = compare('coingecko')
  const ll = compare('llama')
  if (cg && ll) {
    const spread = gap()
    if (cg.yes !== ll.yes || (spread !== null && spread > MAX_SOURCE_GAP)) return 'disagree'
    return cg.yes
  }
  if (cg) return cg.yes
  if (ll && ll.distance >= BACKUP_MARGIN) return ll.yes
  return null
}

const relGap = (a: number | null, b: number | null) => (a !== null && b !== null && b !== 0 ? Math.abs(a / b - 1) : null)

async function getJson(url: string): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12_000)
  try {
    const res = await fetch(url, { signal: controller.signal, headers: { accept: 'application/json' } })
    if (!res.ok) return null
    return await res.json()
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function pick(rows: unknown, dayStartUnix: number, read: (row: Record<string, unknown>) => unknown): number | null {
  if (!Array.isArray(rows)) return null
  for (const row of rows) {
    if (typeof row !== 'object' || row === null) continue
    const r = row as Record<string, unknown>
    if (Number(r.date) !== dayStartUnix) continue
    const value = read(r)
    return typeof value === 'number' && Number.isFinite(value) ? value : null
  }
  return null
}

/** Reads the source named by the rule and returns whether YES won, or null while the source has no data yet. */
/** What a decision learned, so it can be saved next to the outcome. */
interface Note {
  record?: Omit<ResolutionRecord, 'uid' | 'status' | 'at' | 'yesWins' | 'reason' | 'tx'>
}

export async function outcomeOf(rule: ParsedRule, env: AutoResolveEnv, note: Note = {}): Promise<Outcome> {
  if (rule.kind === 'price-window') {
    const baseId = COINS.find((c) => c.symbol === rule.base)?.id
    const quoteId = rule.quote === 'USD' ? null : COINS.find((c) => c.symbol === rule.quote)?.id
    if (!baseId || (rule.quote !== 'USD' && !quoteId)) return null
    const prices = await windowPrices(baseId, quoteId ?? null, rule.resultTime)
    const check = checkSources(prices, rule.quote === 'USD' ? 2 : 6)
    note.record = {
      kind: 'price-window',
      resultTime: rule.resultTime,
      reference: rule.reference,
      refTime: rule.refTime,
      coingecko: prices.coingecko,
      llama: prices.llama,
      coingeckoAt: prices.coingeckoAt,
      llamaAt: prices.llamaAt,
      average: check.ok ? check.average : null,
      spread: check.spread,
    }
    if (!check.ok) return check.reason === 'spread' ? 'disagree' : null
    // A tie is NO: the price has to be strictly higher.
    return check.average > rule.reference
  }
  if (rule.kind === 'stock-open') {
    const close = await stockClose(rule.ticker, rule.day)
    note.record = { kind: 'stock-open', resultTime: rule.day, reference: rule.reference, close }
    return close === null ? null : close > rule.reference
  }
  if (rule.kind === 'price') {
    // One after the other: two calls at once is how the free CoinGecko limit gets hit.
    const start = await pairOn(rule.base, rule.quote, rule.startDay, env)
    const end = start === null ? null : await pairOn(rule.base, rule.quote, rule.endDay, env)
    if (start === null || end === null) return null
    return decide(
      (source) => {
        const s0 = source === 'llama' ? start.llama : start.coingecko
        const e0 = source === 'llama' ? end.llama : end.coingecko
        return s0 === null || e0 === null ? null : { yes: e0 > s0, distance: Math.abs(e0 / s0 - 1) }
      },
      () => Math.max(relGap(end.coingecko, end.llama) ?? 0, relGap(start.coingecko, start.llama) ?? 0),
    )
  }
  if (rule.kind === 'price-level') {
    const quote = await pairOn(rule.base, 'USD', rule.day, env)
    if (quote === null) return null
    return decide(
      (source) => {
        const v = source === 'llama' ? quote.llama : quote.coingecko
        return v === null ? null : { yes: rule.below ? v < rule.level : v > rule.level, distance: Math.abs(v / rule.level - 1) }
      },
      () => relGap(quote.coingecko, quote.llama),
    )
  }
  if (rule.kind === 'stock') {
    const [start, end] = await Promise.all([stockClose(rule.ticker, rule.startDay), stockClose(rule.ticker, rule.endDay)])
    return start === null || end === null ? null : end > start
  }
  if (rule.kind === 'stock-level') {
    const value = await stockClose(rule.ticker, rule.day)
    return value === null ? null : compareLevel(value, rule.level, rule.below ? 'below' : 'above')
  }
  if (rule.kind === 'cpi') {
    const value = await cpiYoy(rule.month)
    return value === null ? null : compareLevel(value, rule.threshold, rule.below ? 'below' : 'above')
  }
  if (rule.kind === 'fomc') {
    const value = await fedUpperLimit(rule.day)
    return value === null ? null : compareLevel(value, rule.level, rule.compare)
  }
  if (rule.kind === 'arc-tvl') {
    const value = pick(await getJson('https://api.llama.fi/v2/historicalChainTvl/Arc'), rule.day, (r) => r.tvl)
    return value === null ? null : value > rule.threshold
  }
  const value = pick(await getJson('https://stablecoins.llama.fi/stablecoincharts/Arc'), rule.day, (r) =>
    typeof r.totalCirculatingUSD === 'object' && r.totalCirculatingUSD !== null
      ? (r.totalCirculatingUSD as Record<string, unknown>).peggedUSD
      : undefined,
  )
  return value === null ? null : value > rule.threshold
}

/** Splits the stored question text into its title, rule text and result time, like the app does. */
function readQuestion(raw: string): { title: string; description: string; resultTime: number | null } {
  const match = /^\[[^\]\n]+\] ([^\n]*)(?:\n([\s\S]*))?$/.exec(raw)
  let description = (match?.[2] ?? (match ? '' : raw)).trim()
  let resultTime: number | null = null
  const rt = /(?:^|\n)Result time \(unix\): (\d{9,11})\s*$/.exec(description)
  if (rt) {
    resultTime = Number(rt[1])
    description = description.slice(0, rt.index).trim()
  }
  return { title: match?.[1] ?? raw, description, resultTime }
}

/* ---------- One market ---------- */

interface MarketRead {
  question: string
  creator: Address
  closeTime: number
  resultTime: number | null
  alreadySet: boolean
}

async function readMarket(
  publicClient: ReturnType<typeof clients>['publicClient'],
  address: Address,
  version: 1 | 2,
  id: number,
): Promise<MarketRead> {
  if (version === 1) {
    const m = await publicClient.readContract({ address, abi: MARKET_ABI_V1, functionName: 'getMarket', args: [BigInt(id)] })
    return { question: m.question, creator: m.creator, closeTime: Number(m.closeTime), resultTime: null, alreadySet: m.resolved }
  }
  const [m, refundable] = await Promise.all([
    publicClient.readContract({ address, abi: MARKET_ABI_V2, functionName: 'getMarket', args: [BigInt(id)] }),
    publicClient.readContract({ address, abi: MARKET_ABI_V2, functionName: 'isRefundable', args: [BigInt(id)] }),
  ])
  return { question: m.question, creator: m.creator, closeTime: Number(m.closeTime), resultTime: Number(m.resultTime), alreadySet: m.proposed || m.resolved || refundable }
}

type Settled = NonNullable<AutoResolveResult['body']['settled']>[number]
type Waiting = NonNullable<AutoResolveResult['body']['waiting']>[number]

async function settleOne(
  key: Hex,
  env: AutoResolveEnv,
  address: Address,
  version: 1 | 2,
  id: number,
): Promise<{ settled?: Settled; waiting?: Waiting }> {
  const uid = `${version}-${id}`
  const wait = (reason: WaitReason, detail?: string): { waiting: Waiting } => ({ waiting: { version, id, reason, detail } })
  if (inFlight.has(uid)) return wait('busy')
  if (Date.now() - (lastTry.get(uid) ?? 0) < RETRY_AFTER_MS) return wait('busy')
  inFlight.add(uid)
  lastTry.set(uid, Date.now())
  try {
    const { publicClient, walletClient } = clients(key)
    const market = await readMarket(publicClient, address, version, id)
    if (market.alreadySet) return wait('already-set')

    const parsed = readQuestion(market.question)
    const resultTime = market.resultTime ?? parsed.resultTime ?? market.closeTime
    const now = Math.floor(Date.now() / 1000)
    // The two minute wait is enforced here, so no visitor can trigger a result early.
    if (now < resultTime + AUTO_RESOLVE_DELAY_SECONDS) return wait('not-due')
    if (version === 2 && now >= resultTime + RESOLUTION_WINDOW_SECONDS) return wait('already-set')

    // The contract only accepts a result from the market creator, the resolver or the owner. Say so plainly
    // instead of sending a transaction that is certain to fail.
    const me = walletClient.account.address.toLowerCase()
    const allowed = new Set<string>([market.creator.toLowerCase()])
    const owner = await publicClient.readContract({ address, abi: MARKET_ABI_V1, functionName: 'owner' })
    allowed.add(owner.toLowerCase())
    if (version === 2) {
      const resolver = await publicClient.readContract({ address, abi: MARKET_ABI_V2, functionName: 'resolver' })
      allowed.add(resolver.toLowerCase())
    }
    if (!allowed.has(me)) return wait('unauthorized', `wallet ${walletClient.account.address} is not the creator, resolver or owner`)

    const rule = parseRule(evidenceText(parsed.title, parsed.description, resultTime, market.closeTime))
    if (!rule) return wait('no-rule')
    const note: Note = {}
    const yesWins = await outcomeOf(rule, env, note)
    const save = (status: ResolutionRecord['status'], extra: Partial<ResolutionRecord>) =>
      note.record ? saveRecord(env, { ...note.record, uid, status, at: Math.floor(Date.now() / 1000), ...extra }) : Promise.resolve()
    if (yesWins === 'disagree') {
      // Two sources conflict by more than 0.5%, so nothing is recorded and the 3 day refund applies if it stays that way.
      const r = note.record
      const why = `CoinGecko ${r?.coingecko ?? '-'} and DefiLlama ${r?.llama ?? '-'} differ by ${((r?.spread ?? 0) * 100).toFixed(2)}%, more than 0.5%`
      console.warn(`[auto-resolve] market ${uid} not resolved: ${why}`)
      await save('skipped', { reason: 'sources-disagree' })
      return wait('sources-disagree', why)
    }
    if (yesWins === null) {
      // The source has no data yet. A fresh try is allowed on the next request.
      lastTry.set(uid, Date.now() - RETRY_AFTER_MS / 2)
      return wait('source-unavailable')
    }

    const abi = version === 1 ? MARKET_ABI_V1 : MARKET_ABI_V2
    const hash = await walletClient.writeContract({ address, abi, functionName: 'resolve', args: [BigInt(id), yesWins] })
    await publicClient.waitForTransactionReceipt({ hash, timeout: 20_000 })
    await save('resolved', { yesWins, tx: hash })
    return { settled: { version, id, yesWins, tx: hash } }
  } catch (error) {
    const detail = error instanceof Error ? ((error as { shortMessage?: string }).shortMessage ?? error.message).slice(0, 200) : undefined
    return wait('failed', detail)
  } finally {
    inFlight.delete(uid)
  }
}

/** Records the result of one market, or scans the latest markets when none is named. */
export async function runAutoResolve(env: AutoResolveEnv, req: AutoResolveRequest): Promise<AutoResolveResult> {
  const key = resolverKey(env)
  if (!key) return { status: 503, body: { ok: false, error: 'No resolver key is configured on the server.' } }

  if (req.status) {
    const { publicClient, walletClient } = clients(key)
    const minUsdc = Number(env.RESOLVER_MIN_BALANCE_USDC ?? '1')
    const min = Number.isFinite(minUsdc) && minUsdc >= 0 ? minUsdc : 1
    try {
      const native = await publicClient.getBalance({ address: walletClient.account.address })
      const info = requireChain(ARC_TESTNET_ID)
      // On Arc the gas token is USDC with more decimals than the ERC-20 view. Rescaled here (the money module uses a
      // browser-only import alias, so the server cannot load it), rounding down.
      const raw = native / 10n ** BigInt(info.nativeCurrency.decimals - USDC_DECIMALS)
      const whole = raw / 10n ** BigInt(USDC_DECIMALS)
      const fraction = String(raw % 10n ** BigInt(USDC_DECIMALS)).padStart(USDC_DECIMALS, '0')
      const balanceUsdc = `${whole}.${fraction}`
      return {
        status: 200,
        body: { ok: true, resolver: walletClient.account.address, balanceUsdc, minBalanceUsdc: String(min), lowBalance: Number(balanceUsdc) < min },
      }
    } catch {
      return { status: 502, body: { ok: false, resolver: walletClient.account.address, error: 'The balance could not be read.' } }
    }
  }

  const targets: Array<{ version: 1 | 2; address: Address; ids: number[] }> = []
  const named = typeof req.marketId === 'number' && Number.isInteger(req.marketId) && req.marketId >= 0
  const versions: Array<1 | 2> = req.version === 1 ? [1] : req.version === 2 ? [2] : named ? [2] : [2, 1]

  const { publicClient, walletClient } = clients(key)
  const account = walletClient.account
  for (const version of versions) {
    const address = contractFor(env, version)
    if (!address) continue
    if (named) {
      targets.push({ version, address, ids: [req.marketId as number] })
      continue
    }
    try {
      const count = Number(
        await publicClient.readContract({ address, abi: version === 1 ? MARKET_ABI_V1 : MARKET_ABI_V2, functionName: 'marketCount' }),
      )
      const ids: number[] = []
      for (let i = Math.max(0, count - SCAN_LAST_MARKETS); i < count; i++) ids.push(i)
      targets.push({ version, address, ids })
    } catch {
      continue
    }
  }
  if (targets.length === 0) return { status: 400, body: { ok: false, error: 'Missing market contract address.' } }

  const run = async (): Promise<AutoResolveResult> => {
    const settled: Settled[] = []
    const waiting: Waiting[] = []
    // A serverless function has a time limit. Whatever is left is picked up by the next request or the daily job.
    const deadline = Date.now() + 45_000
    for (const target of targets) {
      for (const id of target.ids) {
        if (Date.now() > deadline) break
        const out = await settleOne(key, env, target.address, target.version, id)
        if (out.settled) settled.push(out.settled)
        // Reasons that need a human are always reported, so opening /api/auto-resolve in a browser shows what is wrong.
        else if (out.waiting && (named || !['not-due', 'already-set', 'busy'].includes(out.waiting.reason))) waiting.push(out.waiting)
      }
    }
    return { status: 200, body: { ok: true, resolver: account.address, settled, waiting } }
  }

  // One batch at a time, so the resolver wallet never sends two transactions with the same nonce.
  const next = queue.then(run, run)
  queue = next.catch(() => undefined)
  return next
}
