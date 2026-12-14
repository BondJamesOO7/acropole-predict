/**
 * Markets the admin hid or flagged, kept on the server so it holds for everybody. Only an admin can change the list, and
 * the server checks that with a wallet signature over a message that names the action, the market and the reason.
 * Every entry keeps the reason, the date and the admin address.
 *
 * A market that has bets from anybody but its creator is never fully hidden: it is flagged "Result under review" and stays
 * visible. A market without such bets is hidden from the main feed and listed under "Hidden by admin" on the Transparency page.
 * Hiding is only about what the app shows. Money in a market is untouched and can still be claimed.
 */
import { createPublicClient, http, isAddress, parseAbi, verifyMessage, type Address, type Hex } from 'viem'
import { requireChain } from '../src/onchain-facts.js'
import { hideManyMessage, hideMessage, isHideReason, type HideReason } from '../src/lib/hideMessage.js'
import { kvCommand, kvOf, kvSeen, type KvEnv } from './kv.js'

export interface HiddenEnv extends KvEnv {
  /** Comma separated extra admin addresses (optional). The owner of the current contract is always an admin. */
  ADMIN_ADDRESSES?: string
  VITE_MARKET_V2_ADDRESS?: string
  VITE_MARKET_ADDRESS?: string
}

export interface HiddenEntry {
  kind: 'hidden' | 'review'
  reason: HideReason
  /** Unix time of the decision. 0 for entries made before reasons existed. */
  at: number
  admin: string
}

export interface HiddenBody {
  configured: boolean
  /** Markets hidden from the main feed (they had no bets when they were hidden). */
  hidden: string[]
  /** Markets flagged "Result under review" (they have bets, so they stay visible). */
  review: string[]
  entries: Record<string, HiddenEntry>
  admins: string[]
  /** Names (never values) of the store variables this server sees. Empty means the store is not connected to this deployment. */
  storage?: string[]
  error?: string
}

export interface HiddenResult {
  status: number
  body: HiddenBody
}

/** Hash uid -> JSON entry. The first version of the list was a plain set, still read as "hidden, other". */
const KEY = 'acropole:hidden-v2'
const LEGACY_KEY = 'acropole:hidden-markets'
const MAX_AGE_SECONDS = 5 * 60

const V1_ABI = parseAbi(['function getMarket(uint256 id) view returns ((string question, address creator, uint64 closeTime, uint256 totalYes, uint256 totalNo, bool resolved, bool yesWins))'])
const V2_ABI = parseAbi(['function getMarket(uint256 id) view returns ((string question, address creator, uint64 closeTime, uint256 totalYes, uint256 totalNo, bool resolved, bool yesWins, uint64 resultTime, bool proposed, uint256 proposedAt, uint256 finalizesAt))'])

function chainClient() {
  return createPublicClient({ transport: http(requireChain(5042002).rpcUrls[0]) })
}

async function owners(env: HiddenEnv): Promise<string[]> {
  const list: string[] = (env.ADMIN_ADDRESSES ?? '').split(',').map((a) => a.trim().toLowerCase()).filter((a) => isAddress(a))
  const contract = env.VITE_MARKET_V2_ADDRESS ?? env.VITE_MARKET_ADDRESS
  if (contract && isAddress(contract)) {
    try {
      const owner = await chainClient().readContract({ address: contract as Address, abi: parseAbi(['function owner() view returns (address)']), functionName: 'owner' })
      list.push(owner.toLowerCase())
    } catch {
      // The contract could not be read. Only the extra admins stay valid.
    }
  }
  return [...new Set(list)]
}

/**
 * Whether anybody other than the creator has bet in the market. The creator's own opening liquidity does not count, so a
 * market that only holds it can be hidden. Unknown (null) when the chain cannot be read.
 */
async function hasBets(env: HiddenEnv, uid: string): Promise<boolean | null> {
  const [version, rawId] = uid.split('-')
  const address = version === '1' ? env.VITE_MARKET_ADDRESS : env.VITE_MARKET_V2_ADDRESS
  if (!address || !isAddress(address)) return null
  try {
    const market = await chainClient().readContract({
      address: address as Address,
      abi: version === '1' ? V1_ABI : V2_ABI,
      functionName: 'getMarket',
      args: [BigInt(rawId)],
    })
    const total = market.totalYes + market.totalNo
    if (total === 0n) return false
    const position = await chainClient().readContract({
      address: address as Address,
      abi: parseAbi(['function getUserPosition(uint256 id, address user) view returns (uint256 yesStake, uint256 noStake, bool claimed)']),
      functionName: 'getUserPosition',
      args: [BigInt(rawId), market.creator],
    })
    return total > position[0] + position[1]
  } catch {
    return null
  }
}

function build(env: HiddenEnv, configured: boolean, entries: Record<string, HiddenEntry>, admins: string[], error?: string): HiddenBody {
  const ids = Object.keys(entries)
  return {
    configured,
    hidden: ids.filter((id) => entries[id].kind === 'hidden'),
    review: ids.filter((id) => entries[id].kind === 'review'),
    entries,
    admins,
    storage: kvSeen(env),
    ...(error ? { error } : {}),
  }
}

async function readEntries(env: HiddenEnv): Promise<Record<string, HiddenEntry> | null> {
  const db = kvOf(env)
  if (!db) return null
  const entries: Record<string, HiddenEntry> = {}
  const legacy = (await kvCommand(db, ['SMEMBERS', LEGACY_KEY])) as string[] | null
  for (const uid of Array.isArray(legacy) ? legacy : []) entries[uid] = { kind: 'hidden', reason: 'other', at: 0, admin: '' }
  const flat = (await kvCommand(db, ['HGETALL', KEY])) as string[] | null
  for (let i = 0; Array.isArray(flat) && i + 1 < flat.length; i += 2) {
    try {
      entries[flat[i]] = JSON.parse(flat[i + 1]) as HiddenEntry
    } catch {
      // A damaged entry is ignored.
    }
  }
  return entries
}

export async function listHidden(env: HiddenEnv): Promise<HiddenResult> {
  const admins = await owners(env)
  if (!kvOf(env)) return { status: 200, body: build(env, false, {}, admins) }
  try {
    return { status: 200, body: build(env, true, (await readEntries(env)) ?? {}, admins) }
  } catch {
    return { status: 502, body: build(env, true, {}, admins, 'The list could not be read.') }
  }
}

export interface HideRequest {
  action?: string
  uid?: string
  /** For the action "hide-many": every market gets the same reason, under one signature. */
  uids?: string[]
  reason?: string
  address?: string
  message?: string
  signature?: string
}

export async function changeHidden(request: HideRequest, env: HiddenEnv): Promise<HiddenResult> {
  const db = kvOf(env)
  const admins = await owners(env)
  const fail = (status: number, error: string): HiddenResult => ({ status, body: build(env, !!db, {}, admins, error) })
  if (!db) return fail(200, 'Hiding is not set up on this server.')

  const { action, uid, address, message, signature, reason } = request
  const UID = /^[12]-\d{1,6}$/
  if (action === 'hide-many') return hideMany(db, env, admins, request, fail)
  if ((action !== 'hide' && action !== 'unhide') || !uid || !UID.test(uid)) return fail(400, 'Bad request.')
  if (!address || !isAddress(address) || !message || !signature) return fail(400, 'Bad request.')
  if (action === 'hide' && !isHideReason(reason)) return fail(400, 'A reason is required.')

  // The message must be exactly the one for this action, market and reason, and recent.
  const issued = Number(/Issued: (\d+)$/.exec(message)?.[1])
  const now = Math.floor(Date.now() / 1000)
  const expected = hideMessage(action, uid, issued, action === 'hide' && isHideReason(reason) ? reason : undefined)
  if (!Number.isFinite(issued) || Math.abs(now - issued) > MAX_AGE_SECONDS || message !== expected) {
    return fail(400, 'The signed message is not valid or has expired.')
  }
  if (!admins.includes(address.toLowerCase())) return fail(403, 'This wallet is not an admin.')
  let valid = false
  try {
    valid = await verifyMessage({ address, message, signature: signature as Hex })
  } catch {
    valid = false
  }
  if (!valid) return fail(403, 'The signature does not match this wallet.')

  try {
    if (action === 'hide' && isHideReason(reason)) {
      // A market with bets cannot be hidden. If the chain cannot be read, the safe choice is to flag instead of hide.
      const bets = await hasBets(env, uid)
      const entry: HiddenEntry = { kind: bets === false ? 'hidden' : 'review', reason, at: now, admin: address.toLowerCase() }
      await kvCommand(db, ['HSET', KEY, uid, JSON.stringify(entry)])
    } else {
      await kvCommand(db, ['HDEL', KEY, uid])
      await kvCommand(db, ['SREM', LEGACY_KEY, uid])
    }
  } catch {
    return fail(502, 'The list could not be saved.')
  }
  return listHidden(env)
}

const MAX_MANY = 80

/** Hides or flags several markets for one reason. One signature covers the exact list, the reason and the time. */
async function hideMany(
  db: NonNullable<ReturnType<typeof kvOf>>,
  env: HiddenEnv,
  admins: string[],
  request: HideRequest,
  fail: (status: number, error: string) => HiddenResult,
): Promise<HiddenResult> {
  const { uids, reason, address, message, signature } = request
  if (!Array.isArray(uids) || uids.length === 0 || uids.length > MAX_MANY || !uids.every((u) => typeof u === 'string' && /^[12]-\d{1,6}$/.test(u))) return fail(400, 'Bad request.')
  if (!address || !isAddress(address) || !message || !signature || !isHideReason(reason)) return fail(400, 'Bad request.')
  const issued = Number(/Issued: (\d+)$/.exec(message)?.[1])
  const now = Math.floor(Date.now() / 1000)
  if (!Number.isFinite(issued) || Math.abs(now - issued) > MAX_AGE_SECONDS || message !== hideManyMessage(uids, issued, reason)) {
    return fail(400, 'The signed message is not valid or has expired.')
  }
  if (!admins.includes(address.toLowerCase())) return fail(403, 'This wallet is not an admin.')
  let valid = false
  try {
    valid = await verifyMessage({ address, message, signature: signature as Hex })
  } catch {
    valid = false
  }
  if (!valid) return fail(403, 'The signature does not match this wallet.')
  try {
    const checks = await Promise.all(uids.map((u) => hasBets(env, u)))
    const args: string[] = ['HSET', KEY]
    uids.forEach((u, i) => {
      const entry: HiddenEntry = { kind: checks[i] === false ? 'hidden' : 'review', reason, at: now, admin: address.toLowerCase() }
      args.push(u, JSON.stringify(entry))
    })
    await kvCommand(db, args)
  } catch {
    return fail(502, 'The list could not be saved.')
  }
  return listHidden(env)
}
