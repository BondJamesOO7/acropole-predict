import { erc20Abi, type Address } from 'viem'
import { getUsdc, requireChain } from '@/onchain-facts'
import { marketAbi } from './marketAbi'
import { marketAbiV2 } from './marketAbiV2'
import { T, tr } from './i18n'
import { AUTO_RESOLVE_DELAY_SECONDS } from './resolveDelay'

export { AUTO_RESOLVE_DELAY_SECONDS }

export const ARC_CHAIN_ID = 5042002 as const
export const ARC_CHAIN = requireChain(ARC_CHAIN_ID)
export const USDC_ADDRESS = getUsdc(ARC_CHAIN_ID)?.address as Address

/** Version 1 is the first contract (kept so its markets stay usable). Version 2 is the current one. */
export type MarketVersion = 1 | 2

function readAddress(value: string | undefined): Address | undefined {
  return (value && /^0x[0-9a-fA-F]{40}$/.test(value) ? value : undefined) as Address | undefined
}

export const MARKET_ADDRESS_V1 = readAddress(import.meta.env.VITE_MARKET_ADDRESS as string | undefined)
export const MARKET_ADDRESS_V2 = readAddress(import.meta.env.VITE_MARKET_V2_ADDRESS as string | undefined)

/** The contract that new markets and new bets go to. */
export const CURRENT_VERSION: MarketVersion = MARKET_ADDRESS_V2 ? 2 : 1
export const MARKET_ADDRESS = MARKET_ADDRESS_V2 ?? MARKET_ADDRESS_V1

export const VERSIONS: MarketVersion[] = [2, 1]

export function marketAddressFor(version: MarketVersion): Address | undefined {
  return version === 2 ? MARKET_ADDRESS_V2 : MARKET_ADDRESS_V1
}

/** Address, ABI and chain of one contract version, ready to spread into a contract call. */
export function marketFor(version: MarketVersion) {
  return {
    address: marketAddressFor(version) as Address,
    abi: version === 2 ? marketAbiV2 : marketAbi,
    chainId: ARC_CHAIN_ID,
  } as const
}

/** Current contract ABI and chain (no address). */
export const market = { abi: CURRENT_VERSION === 2 ? marketAbiV2 : marketAbi, chainId: ARC_CHAIN_ID } as const
export const usdcContract = { address: USDC_ADDRESS, abi: erc20Abi, chainId: ARC_CHAIN_ID } as const

/** Resolution window after closing, matches RESOLUTION_TIMEOUT in the contract (3 days). */
export const RESOLUTION_WINDOW_SECONDS = 3 * 24 * 60 * 60

export interface MarketView {
  id: number
  /** Contract version this market lives on, and a key that is unique across versions. */
  version: MarketVersion
  uid: string
  /** Result time from the contract (version 2). Older markets keep it inside the question text instead. */
  resultTime: number | null
  /** A result was proposed and the dispute window is still open (version 2). */
  proposed: boolean
  finalizesAt: number
  question: string
  creator: Address
  closeTime: number
  totalYes: bigint
  totalNo: bigint
  resolved: boolean
  yesWins: boolean
  refundable: boolean
  yesStake: bigint
  noStake: bigint
  claimed: boolean
  payout: bigint
}

export type MarketStatus = 'open' | 'awaiting' | 'proposed' | 'resolved' | 'refund'

export function getStatus(m: MarketView, now: number): MarketStatus {
  if (m.refundable) return 'refund'
  if (m.resolved) return 'resolved'
  if (m.proposed) return 'proposed'
  if (now < m.closeTime) return 'open'
  return 'awaiting'
}

/** What the person sees: Open, Closed (waiting for the result time), Resolving (the 2 minute wait), Resolved or Refund. */
export type MarketPhase = 'open' | 'closed' | 'resolving' | 'resolved' | 'refund'

/** When the result is due: the contract's result time, then the time written in the question, then the closing time. */
export function resultTimeOf(m: Pick<MarketView, 'resultTime' | 'question' | 'closeTime'>): number {
  return m.resultTime ?? parseQuestion(m.question).resultTime ?? m.closeTime
}

export function getPhase(m: MarketView, now: number): MarketPhase {
  const status = getStatus(m, now)
  if (status === 'refund') return 'refund'
  // A recorded result counts as Resolved. A result that is still inside the correction window shows its remaining time.
  if (status === 'resolved' || status === 'proposed') return 'resolved'
  if (status === 'open') return 'open'
  return now >= resultTimeOf(m) ? 'resolving' : 'closed'
}

/** Seconds left until the result is recorded automatically (result time plus 2 minutes). Never below zero. */
export function autoResolveCountdown(m: MarketView, now: number): number {
  return Math.max(0, resultTimeOf(m) + AUTO_RESOLVE_DELAY_SECONDS - now)
}

/** Minutes and seconds, for example 01:42. */
export function formatMinSec(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`
}

/** Whole dollars and cents of a USDC amount (6 decimals), rounded to the nearest cent. Example: 12500000n gives "12.50". */
export function formatCents(raw: bigint): string {
  const abs = raw < 0n ? -raw : raw
  const cents = (abs + 5000n) / 10000n
  const whole = (cents / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${whole}.${(cents % 100n).toString().padStart(2, '0')}`
}

export type ResultKind = 'won' | 'lost' | 'even' | 'refund'

/** Half a cent in USDC units. A profit or loss smaller than this shows as $0.00, so it counts as break-even. */
const HALF_CENT = 5000n

/** Won, lost or break-even from the net profit. A net of zero (for example equal bets on both sides) is never "won". */
/**
 * Why a position ends even. "creator": the market creator's opening liquidity (the same amount on both sides, so new
 * bettors never find an empty market). "alone": a bet on one side that nobody bet against, so the stake simply comes back.
 * "generic": any other position that nets to zero.
 */
export function evenReasonOf(m: Pick<MarketView, 'yesStake' | 'noStake' | 'creator'>, address?: string): 'creator' | 'alone' | 'generic' {
  if (m.yesStake > 0n && m.noStake > 0n) return address && m.creator.toLowerCase() === address.toLowerCase() ? 'creator' : 'generic'
  return 'alone'
}

export function kindOfNet(net: bigint): 'won' | 'lost' | 'even' {
  if (net >= HALF_CENT) return 'won'
  if (net <= -HALF_CENT) return 'lost'
  return 'even'
}

export interface UserResult {
  kind: ResultKind
  /** Profit (positive) or loss (negative) of the whole position, in USDC units. Zero for even and refund. */
  net: bigint
  /** False while the result can still be corrected and payouts are not open yet. */
  final: boolean
}

/** How the connected wallet did in this market. Null when it has no bet or the result is not recorded yet. */
export function userResult(m: MarketView, now: number): UserResult | null {
  const staked = m.yesStake + m.noStake
  if (staked === 0n) return null
  const status = getStatus(m, now)
  if (status === 'refund') return { kind: 'refund', net: 0n, final: true }
  if (status !== 'resolved' && status !== 'proposed') return null
  const final = status === 'resolved'
  const winningPool = m.yesWins ? m.totalYes : m.totalNo
  if (winningPool === 0n) return { kind: 'refund', net: 0n, final }
  const winningStake = m.yesWins ? m.yesStake : m.noStake
  const returned = (winningStake * (m.totalYes + m.totalNo)) / winningPool
  const net = returned - staked
  return { kind: kindOfNet(net), net, final }
}

export function formatCountdown(seconds: number): string {
  if (seconds <= 0) return '0s'
  const d = Math.floor(seconds / 86400)
  const h = Math.floor((seconds % 86400) / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  if (d > 0) return `${d}d ${h}h`
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s}s`
  return `${s}s`
}

/** Full countdown with seconds, for example 1d 04:12:33. */
export function formatClock(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const d = Math.floor(s / 86400)
  const hh = String(Math.floor((s % 86400) / 3600)).padStart(2, '0')
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  const ss = String(s % 60).padStart(2, '0')
  return d > 0 ? `${d}d ${hh}:${mm}:${ss}` : `${hh}:${mm}:${ss}`
}

export const FAUCET_URL = 'https://faucet.circle.com'

export function formatAgo(seconds: number): string {
  if (seconds < 10) return tr('just now')
  if (seconds < 60) return tr('{n}s ago', { n: seconds })
  if (seconds < 3600) return tr('{n}m ago', { n: Math.floor(seconds / 60) })
  if (seconds < 86400) return tr('{n}h ago', { n: Math.floor(seconds / 3600) })
  return tr('{n}d ago', { n: Math.floor(seconds / 86400) })
}

export function shortAddress(addr: string): string {
  return `${addr.slice(0, 6)}...${addr.slice(-4)}`
}

/** Share of the pool on YES, as a whole percent. Null when nobody has bet. */
export function yesPercent(m: Pick<MarketView, 'totalYes' | 'totalNo'>): number | null {
  const total = m.totalYes + m.totalNo
  if (total === 0n) return null
  return Number((m.totalYes * 10000n) / total) / 100
}

/** Estimated payout for a new bet, given the current pools (changes as others bet). */
export function estimatePayout(
  m: Pick<MarketView, 'totalYes' | 'totalNo'>,
  isYes: boolean,
  amount: bigint,
): bigint {
  if (amount === 0n) return 0n
  const winPool = (isYes ? m.totalYes : m.totalNo) + amount
  const total = m.totalYes + m.totalNo + amount
  return (amount * total) / winPool
}

const KNOWN_ERRORS: Record<string, string> = {
  BettingClosed: T('Betting has ended for this market.'),
  MarketStillOpen: T('The result time has not come yet.'),
  UnauthorizedResolver: T('Only the market creator can set the result.'),
  AlreadyResolved: T('This market already has a result.'),
  ResolutionDeadlinePassed: T('The result window ended. Everyone can now take a refund.'),
  AlreadyClaimed: T('You already claimed from this market.'),
  NothingToClaim: T('You have nothing to claim in this market.'),
  MarketNotSettled: T('This market is not settled yet.'),
  InvalidCloseTime: T('The time betting ends must be in the future.'),
  ZeroAmount: T('Enter an amount greater than zero.'),
}

export function parseTxError(error: unknown): string | null {
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  const lower = message.toLowerCase()
  if (lower.includes('user rejected') || lower.includes('user denied')) return null
  for (const [name, text] of Object.entries(KNOWN_ERRORS)) {
    if (message.includes(name)) return tr(text)
  }
  if (lower.includes('insufficient funds') || lower.includes('exceeds balance')) {
    return tr('Insufficient USDC balance. Use "Get test USDC" to add test funds.')
  }
  if (lower.includes('network') || lower.includes('timeout')) {
    return tr('Network issue. Check your connection and try again.')
  }
  // Unknown failure: show the first line of the reason, so a bug can be found instead of guessed.
  const detail = (error as { shortMessage?: string } | null)?.shortMessage ?? message.split('\n')[0]
  return detail ? tr('The transaction failed: {detail}', { detail: detail.slice(0, 160) }) : tr('The transaction failed. Please try again.')
}

/* ---------- Market metadata (stored inside the question text) ---------- */

export const CATEGORIES = ['Crypto', 'RWA', 'Economy', 'Sports', 'Politics', 'Arc Ecosystem', 'Other'] as const
export type Category = (typeof CATEGORIES)[number]

export const CATEGORY_LABELS: Record<Category, string> = {
  Crypto: T('Crypto'),
  RWA: T('RWA'),
  Economy: T('Economy'),
  Sports: T('Sports'),
  Politics: T('Politics'),
  'Arc Ecosystem': T('Arc Ecosystem'),
  Other: T('Other'),
}

/** Written into every crypto market so the rule is public and permanent. */
export const CRYPTO_SOURCE_POLICY = 'Resolved by the CoinGecko price. If CoinGecko is unavailable, the CoinMarketCap price is used.'

export const NASDAQ_SOURCE_POLICY = 'Resolved by the official Nasdaq closing price of that trading day (Yahoo Finance). The result is recorded automatically.'

/** Wording of the first Nasdaq markets. Kept so those markets are still recognised. */
const NASDAQ_SOURCE_POLICY_LEGACY = 'Resolved by the official Nasdaq closing price of that trading day. The result is set by the market creator.'

/** Written into every ladder market (crypto): the average of two sources, the 0.5% rule and the tie rule. */
export const LADDER_SOURCE_POLICY = 'Resolved by the average of the CoinGecko and DefiLlama prices. If the two differ by more than 0.5%, no result is set and everyone is refunded after 3 days. If the prices are exactly equal, NO wins.'

/** Written into every "close higher than the open" stock market. */
export const STOCK_OPEN_SOURCE_POLICY = 'Resolved by the official Nasdaq closing price (Yahoo Finance). If the prices are exactly equal, NO wins.'

export const FRED_SOURCE_POLICY = 'Resolved by the FRED data of the Federal Reserve Bank of St. Louis. The result is recorded automatically.'

export const DEFILLAMA_SOURCE_POLICY = 'Resolved by the DefiLlama data for the Arc chain. If DefiLlama is unavailable, the result is set when it is back.'

export interface ParsedQuestion {
  category: Category
  title: string
  description: string
  /** True when the market carries the CoinGecko, then CoinMarketCap resolution policy. */
  coinGeckoSource: boolean
  /** True when the market carries the DefiLlama resolution policy. */
  defiLlamaSource: boolean
  nasdaqSource: boolean
  /** True when the market carries the FRED (US CPI or Fed funds target) resolution policy. */
  fredSource: boolean
  /** True when the market carries the two-source (CoinGecko and DefiLlama) ladder policy. */
  ladderSource: boolean
  /** When the outcome is decided (unix seconds). Betting closes before this. Null on older markets. */
  resultTime: number | null
}

/** The contract only stores a question string, so category and description travel inside it. */
export function encodeQuestion(
  category: Category,
  title: string,
  description: string,
  resultTime?: number,
): string {
  const lines = [`[${category}] ${title.trim()}`]
  const body = description.trim()
  if (body) lines.push(body)
  if (resultTime) lines.push(`Result time (unix): ${resultTime}`)
  return lines.join('\n')
}

/** Bets close at least this long before the result time, so nobody bets knowing the outcome. */
export const MIN_BUFFER_HOURS = 2

export function parseQuestion(raw: string): ParsedQuestion {
  const match = /^\[(Crypto|RWA|Economy|Sports|Politics|Arc Ecosystem|Other)\] ([^\n]*)(?:\n([\s\S]*))?$/.exec(raw)
  if (!match) return { category: 'Other', title: raw, description: '', coinGeckoSource: false, defiLlamaSource: false, nasdaqSource: false, fredSource: false, ladderSource: false, resultTime: null }
  let description = (match[3] ?? '').trim()
  let resultTime: number | null = null
  const rt = /(?:^|\n)Result time \(unix\): (\d{9,11})\s*$/.exec(description)
  if (rt) {
    resultTime = Number(rt[1])
    description = description.slice(0, rt.index).trim()
  }
  const coinGeckoSource = description.endsWith(CRYPTO_SOURCE_POLICY)
  if (coinGeckoSource) description = description.slice(0, -CRYPTO_SOURCE_POLICY.length).trim()
  const defiLlamaSource = description.endsWith(DEFILLAMA_SOURCE_POLICY)
  if (defiLlamaSource) description = description.slice(0, -DEFILLAMA_SOURCE_POLICY.length).trim()
  const ladderSource = description.endsWith(LADDER_SOURCE_POLICY)
  if (ladderSource) description = description.slice(0, -LADDER_SOURCE_POLICY.length).trim()
  const nasdaqPolicy = [STOCK_OPEN_SOURCE_POLICY, NASDAQ_SOURCE_POLICY, NASDAQ_SOURCE_POLICY_LEGACY].find((p) => description.endsWith(p))
  const nasdaqSource = nasdaqPolicy !== undefined
  if (nasdaqPolicy) description = description.slice(0, -nasdaqPolicy.length).trim()
  const fredSource = description.endsWith(FRED_SOURCE_POLICY)
  if (fredSource) description = description.slice(0, -FRED_SOURCE_POLICY.length).trim()
  return { category: match[1] as Category, title: match[2], description, coinGeckoSource, defiLlamaSource, nasdaqSource, fredSource, ladderSource, resultTime }
}

/** The deployed contract takes no fee. */
export const PROTOCOL_FEE_PERCENT: number = 0

export function formatSigned(raw: bigint, format: (abs: bigint) => string): string {
  if (raw === 0n) return format(0n)
  return `${raw < 0n ? '-' : '+'}${format(raw < 0n ? -raw : raw)}`
}

/* ---------- My bets ---------- */

export type BetStatus = 'open' | 'awaiting' | 'won' | 'lost' | 'claimed' | 'refund'
type Outcome = 'pending' | 'win' | 'loss' | 'refund'

export interface BetRow {
  key: string
  market: MarketView
  isYes: boolean
  stake: bigint
  status: BetStatus
  outcome: Outcome
  /** Potential return while open, final payout once settled, zero for a loss. */
  payout: bigint
  /** Show the Claim button on this row. */
  claimable: boolean
  phase: MarketPhase
  /** The result is recorded but can still be corrected, so payouts are not open yet. */
  provisional: boolean
  /** Profit (positive) or loss (negative) of this bet once the result is recorded, otherwise null. */
  net: bigint | null
  /** The wallet holds YES and NO in this market, so one side wins while the other loses. */
  hedged: boolean
}

export function buildBetRows(markets: MarketView[], now: number): BetRow[] {
  const rows: BetRow[] = []
  for (const m of markets) {
    const total = m.totalYes + m.totalNo
    const base = getStatus(m, now)
    const phase = getPhase(m, now)
    let refundClaimShown = false
    for (const isYes of [true, false]) {
      const stake = isYes ? m.yesStake : m.noStake
      if (stake === 0n) continue
      const sidePool = isYes ? m.totalYes : m.totalNo
      const potential = sidePool > 0n ? (stake * total) / sidePool : stake

      let status: BetStatus
      let outcome: Outcome
      let payout: bigint
      let claimable = false
      let provisional = false
      let net: bigint | null = null

      if (base === 'refund') {
        outcome = 'refund'
        payout = stake
        status = m.claimed ? 'claimed' : 'refund'
        if (!m.claimed && m.payout > 0n && !refundClaimShown) {
          claimable = true
          refundClaimShown = true
        }
      } else if ((base === 'resolved' || base === 'proposed') && (m.yesWins ? m.totalYes : m.totalNo) === 0n) {
        // Nobody bet on the winning side, so every stake comes back once the result is final.
        provisional = base === 'proposed'
        outcome = 'refund'
        payout = stake
        status = m.claimed ? 'claimed' : 'refund'
        if (!provisional && !m.claimed && m.payout > 0n && !refundClaimShown) {
          claimable = true
          refundClaimShown = true
        }
      } else if (base === 'resolved' || base === 'proposed') {
        // A proposed result is shown as won or lost right away, but cannot be claimed until it is final.
        provisional = base === 'proposed'
        if (m.yesWins === isYes) {
          outcome = 'win'
          payout = potential
          net = potential - stake
          status = m.claimed ? 'claimed' : 'won'
          claimable = !provisional && !m.claimed && m.payout > 0n
        } else {
          outcome = 'loss'
          payout = 0n
          net = -stake
          status = 'lost'
        }
      } else {
        outcome = 'pending'
        payout = potential
        status = base === 'open' ? 'open' : 'awaiting'
      }
      rows.push({ key: `${m.uid}-${isYes ? 'y' : 'n'}`, market: m, isYes, stake, status, outcome, payout, claimable, phase, provisional, net, hedged: m.yesStake > 0n && m.noStake > 0n })
    }
  }
  return rows
}

export function summarizeBets(rows: BetRow[]) {
  let wagered = 0n
  let won = 0n
  let settledStake = 0n
  let returned = 0n
  for (const r of rows) {
    wagered += r.stake
    if (r.outcome === 'pending' || r.provisional) continue
    settledStake += r.stake
    if (r.outcome === 'win') {
      won += r.payout
      returned += r.payout
    } else if (r.outcome === 'refund') {
      returned += r.stake
    }
  }
  return { wagered, won, pnl: returned - settledStake }
}
