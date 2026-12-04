/**
 * Hidden markets, kept on the server so they are hidden for everybody. Only the admin can change the list, and the
 * server checks that with a wallet signature: the signed message must come from the owner of the market contract.
 * Hiding is only about what the app shows. Money in a hidden market is untouched and can still be claimed.
 */
import { createPublicClient, http, isAddress, parseAbi, verifyMessage, type Address, type Hex } from 'viem'
import { requireChain } from '../src/onchain-facts.js'
import { hideMessage } from '../src/lib/hideMessage.js'

export interface HiddenEnv {
  UPSTASH_REDIS_REST_URL?: string
  UPSTASH_REDIS_REST_TOKEN?: string
  KV_REST_API_URL?: string
  KV_REST_API_TOKEN?: string
  /** Comma separated extra admin addresses (optional). The owner of the current contract is always an admin. */
  ADMIN_ADDRESSES?: string
  VITE_MARKET_V2_ADDRESS?: string
  VITE_MARKET_ADDRESS?: string
}

export interface HiddenResult {
  status: number
  body: { configured: boolean; hidden: string[]; admins: string[]; error?: string }
}

const KEY = 'acropole:hidden-markets'
const MAX_AGE_SECONDS = 5 * 60

/** Upstash / Vercel KV speak the same REST protocol. */
function store(env: HiddenEnv): { url: string; token: string } | null {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN
  return url && token ? { url, token } : null
}

async function command(db: { url: string; token: string }, args: string[]): Promise<unknown> {
  const res = await fetch(db.url, {
    method: 'POST',
    headers: { authorization: `Bearer ${db.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!res.ok) throw new Error(`Store answered ${res.status}`)
  return ((await res.json()) as { result?: unknown }).result
}

async function owners(env: HiddenEnv): Promise<string[]> {
  const list: string[] = (env.ADMIN_ADDRESSES ?? '').split(',').map((a) => a.trim().toLowerCase()).filter((a) => isAddress(a))
  const contract = env.VITE_MARKET_V2_ADDRESS ?? env.VITE_MARKET_ADDRESS
  if (contract && isAddress(contract)) {
    try {
      const client = createPublicClient({ transport: http(requireChain(5042002).rpcUrls[0]) })
      const owner = await client.readContract({ address: contract as Address, abi: parseAbi(['function owner() view returns (address)']), functionName: 'owner' })
      list.push(owner.toLowerCase())
    } catch {
      // The contract could not be read. Only the extra admins stay valid.
    }
  }
  return [...new Set(list)]
}

export async function listHidden(env: HiddenEnv): Promise<HiddenResult> {
  const db = store(env)
  const admins = await owners(env)
  if (!db) return { status: 200, body: { configured: false, hidden: [], admins } }
  try {
    const members = (await command(db, ['SMEMBERS', KEY])) as string[]
    return { status: 200, body: { configured: true, hidden: Array.isArray(members) ? members : [], admins } }
  } catch {
    return { status: 502, body: { configured: true, hidden: [], admins, error: 'The list could not be read.' } }
  }
}

export interface HideRequest {
  action?: string
  uid?: string
  address?: string
  message?: string
  signature?: string
}

export async function changeHidden(request: HideRequest, env: HiddenEnv): Promise<HiddenResult> {
  const db = store(env)
  const admins = await owners(env)
  const fail = (status: number, error: string): HiddenResult => ({ status, body: { configured: !!db, hidden: [], admins, error } })
  if (!db) return fail(200, 'Hiding is not set up on this server.')

  const { action, uid, address, message, signature } = request
  if ((action !== 'hide' && action !== 'unhide') || !uid || !/^[12]-\d{1,6}$/.test(uid)) return fail(400, 'Bad request.')
  if (!address || !isAddress(address) || !message || !signature) return fail(400, 'Bad request.')

  // The message must be exactly the one for this action and market, and recent.
  const issued = Number(/Issued: (\d+)$/.exec(message)?.[1])
  const now = Math.floor(Date.now() / 1000)
  if (!Number.isFinite(issued) || Math.abs(now - issued) > MAX_AGE_SECONDS || message !== hideMessage(action, uid, issued)) {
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
    await command(db, [action === 'hide' ? 'SADD' : 'SREM', KEY, uid])
  } catch {
    return fail(502, 'The list could not be saved.')
  }
  return listHidden(env)
}
