/**
 * Zerion proxy. Runs on the server only (a Vercel function or the dev server), never in the browser, so the
 * API key stays secret. It reads the wallet's token balances and decoded transactions on Arc and keeps only
 * what matters to the prediction market.
 */

export interface ZerionEnv {
  ZERION_API_KEY?: string
  /** Zerion chain id for Arc. Defaults to "arc", which is Arc mainnet (chain 5042). */
  ZERION_CHAIN_ID?: string
  /**
   * Zerion lists Arc only as a mainnet chain, so the default reads mainnet. Set to "testnet" to send the header
   * X-Env: testnet instead (only useful if Zerion adds Arc Testnet).
   */
  ZERION_ENV?: string
  VITE_MARKET_ADDRESS?: string
  VITE_MARKET_V2_ADDRESS?: string
}

export interface ZerionBalance {
  symbol: string
  name: string
  amount: number
  valueUsd: number | null
}

export type ZerionTxKind = 'bet' | 'claim' | 'create' | 'approve' | 'other'

export interface ZerionTx {
  hash: string
  minedAt: string | null
  kind: ZerionTxKind
  /** Decoded method name when Zerion knows it. */
  method: string | null
  /** USDC moved by the transaction (sent for bets, received for claims). */
  amountUsdc: number | null
  status: 'confirmed' | 'failed' | 'pending'
}

export interface ZerionBody {
  configured: boolean
  /** Which Zerion environment was read. */
  network?: 'mainnet' | 'testnet'
  balances: ZerionBalance[]
  transactions: ZerionTx[]
  error?: string
}

export interface ZerionResult {
  status: number
  body: ZerionBody
}

const API = 'https://api.zerion.io/v1'
const WATCHED_SYMBOLS = ['USDC', 'EURC', 'CIRBTC']
const ADDRESS = /^0x[0-9a-fA-F]{40}$/

type Json = Record<string, unknown>

function obj(value: unknown): Json | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? (value as Json) : null
}

function list(value: unknown): unknown[] {
  return Array.isArray(value) ? value : []
}

function str(value: unknown): string | null {
  return typeof value === 'string' ? value : null
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** Starter keys have a low request rate, so a "too many requests" answer is retried a couple of times. */
async function zerionGet(path: string, env: ZerionEnv): Promise<unknown> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await zerionGetOnce(path, env)
    } catch (error) {
      if (attempt < 2 && error instanceof Error && error.message.endsWith('429')) {
        await sleep(1200 * (attempt + 1))
        continue
      }
      throw error
    }
  }
}

async function zerionGetOnce(path: string, env: ZerionEnv): Promise<unknown> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 12000)
  try {
    const headers: Record<string, string> = {
      accept: 'application/json',
      authorization: `Basic ${Buffer.from(`${env.ZERION_API_KEY}:`).toString('base64')}`,
    }
    if (env.ZERION_ENV === 'testnet') headers['X-Env'] = 'testnet'
    const res = await fetch(`${API}${path}`, { headers, signal: controller.signal })
    if (!res.ok) throw new Error(`Zerion answered ${res.status}`)
    return await res.json()
  } finally {
    clearTimeout(timer)
  }
}

function readBalances(raw: unknown): ZerionBalance[] {
  const out: ZerionBalance[] = []
  for (const item of list(obj(raw)?.data)) {
    const attrs = obj(obj(item)?.attributes)
    const info = obj(attrs?.fungible_info)
    const symbol = str(info?.symbol)
    if (!attrs || !symbol || !WATCHED_SYMBOLS.includes(symbol.toUpperCase())) continue
    const amount = num(obj(attrs.quantity)?.float)
    if (amount === null) continue
    out.push({ symbol, name: str(info?.name) ?? symbol, amount, valueUsd: num(attrs.value) })
  }
  return out
}

function classify(method: string | null, operation: string | null, usdcOut: number, usdcIn: number): ZerionTxKind {
  const name = (method ?? '').toLowerCase()
  if (name.includes('createmarket')) return 'create'
  if (name === 'bet' || name.startsWith('bet')) return 'bet'
  if (name.includes('claim')) return 'claim'
  if (name.includes('approve') || operation === 'approve') return 'approve'
  if (usdcOut > 0) return 'bet'
  if (usdcIn > 0) return 'claim'
  return 'other'
}

function readTransactions(raw: unknown, markets: string[]): ZerionTx[] {
  const out: ZerionTx[] = []
  for (const item of list(obj(raw)?.data)) {
    const attrs = obj(obj(item)?.attributes)
    if (!attrs) continue
    const hash = str(attrs.hash)
    if (!hash) continue
    const meta = obj(attrs.application_metadata)
    const target = (str(attrs.sent_to) ?? '').toLowerCase()
    const contract = (str(meta?.contract_address) ?? '').toLowerCase()
    if (markets.length > 0 && !markets.includes(target) && !markets.includes(contract)) continue

    let usdcOut = 0
    let usdcIn = 0
    for (const transfer of list(attrs.transfers)) {
      const t = obj(transfer)
      if (str(obj(t?.fungible_info)?.symbol)?.toUpperCase() !== 'USDC') continue
      const amount = num(obj(t?.quantity)?.float) ?? 0
      if (t?.direction === 'out') usdcOut += amount
      else if (t?.direction === 'in') usdcIn += amount
    }
    const method = str(obj(meta?.method)?.name)
    const kind = classify(method, str(attrs.operation_type), usdcOut, usdcIn)
    const status = attrs.status === 'failed' ? 'failed' : attrs.status === 'pending' ? 'pending' : 'confirmed'
    out.push({
      hash,
      minedAt: str(attrs.mined_at),
      kind,
      method,
      amountUsdc: kind === 'claim' ? usdcIn : usdcOut > 0 ? usdcOut : null,
      status,
    })
  }
  return out
}

export async function getZerionWallet(address: string | undefined, env: ZerionEnv): Promise<ZerionResult> {
  const empty = { balances: [], transactions: [] }
  if (!address || !ADDRESS.test(address)) {
    return { status: 400, body: { configured: !!env.ZERION_API_KEY, ...empty, error: 'Send a valid wallet address.' } }
  }
  if (!env.ZERION_API_KEY) {
    return { status: 200, body: { configured: false, ...empty } }
  }

  const chain = encodeURIComponent(env.ZERION_CHAIN_ID || 'arc')
  const markets = [env.VITE_MARKET_ADDRESS, env.VITE_MARKET_V2_ADDRESS]
    .filter((a): a is string => !!a && ADDRESS.test(a))
    .map((a) => a.toLowerCase())

  try {
    const network = env.ZERION_ENV === 'testnet' ? 'testnet' : 'mainnet'
    // One after the other: starter keys allow only a few requests per second.
    const positions = await zerionGet(`/wallets/${address}/positions/?filter[chain_ids]=${chain}&currency=usd`, env)
    // Our market contracts are on Arc Testnet. Zerion's Arc is mainnet, where they do not exist, so the
    // transaction history is only requested when a testnet environment is chosen on purpose.
    const transactions =
      network === 'testnet' ? await zerionGet(`/wallets/${address}/transactions/?filter[chain_ids]=${chain}&page[size]=15`, env) : null
    return {
      status: 200,
      body: {
        configured: true,
        network,
        balances: readBalances(positions),
        transactions: transactions ? readTransactions(transactions, markets) : [],
      },
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Zerion request failed'
    return { status: 502, body: { configured: true, ...empty, error: message } }
  }
}
