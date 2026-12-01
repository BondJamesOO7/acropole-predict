/**
 * Automatic test USDC for new wallets. Runs on the server only. A dedicated faucet wallet (holding test USDC only)
 * sends a small amount to an address that has none. The private key stays in the server environment.
 */
import { createPublicClient, createWalletClient, defineChain, erc20Abi, http, isAddress, type Address, type Hex } from 'viem'
import { privateKeyToAccount } from 'viem/accounts'
import { getUsdc, requireChain } from '../src/onchain-facts.js'

export interface FaucetEnv {
  /** Key of a wallet that only holds test USDC. Never use a wallet with real funds. */
  FAUCET_PRIVATE_KEY?: string
  /** Test USDC sent per request (default 5, between 1 and 20). */
  FAUCET_AMOUNT_USDC?: string
}

export interface FaucetStatus {
  enabled: boolean
  amount: number
}

export type FaucetOutcome = 'sent' | 'has-balance' | 'limited' | 'empty' | 'not-configured' | 'bad-address' | 'error'

export interface FaucetResult {
  status: number
  body: { outcome: FaucetOutcome; amount?: number; txHash?: Hex }
}

const ARC_TESTNET_ID = 5042002
const ONE_USDC = 1_000_000n
/** A wallet that already holds this much (or more) is not a new wallet, so it gets nothing. */
const HAS_BALANCE_AT = ONE_USDC
const DAILY_CAP_USDC = 200
const ADDRESS_COOLDOWN_MS = 6 * 60 * 60 * 1000
const IP_COOLDOWN_MS = 60 * 60 * 1000

// Best-effort limits kept in memory. On serverless hosting they reset when the function restarts.
const lastByAddress = new Map<string, number>()
const lastByIp = new Map<string, number>()
let day = ''
let sentToday = 0
let queue: Promise<unknown> = Promise.resolve()

function amountFrom(env: FaucetEnv): number {
  const n = Number(env.FAUCET_AMOUNT_USDC ?? 5)
  return Number.isFinite(n) ? Math.min(20, Math.max(1, Math.floor(n))) : 5
}

function faucetKey(env: FaucetEnv): Hex | null {
  const key = env.FAUCET_PRIVATE_KEY?.trim()
  return key && /^0x[0-9a-fA-F]{64}$/.test(key) ? (key as Hex) : null
}

export function getFaucetStatus(env: FaucetEnv): FaucetStatus {
  return { enabled: faucetKey(env) !== null, amount: amountFrom(env) }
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
    account,
    publicClient: createPublicClient({ chain, transport }),
    walletClient: createWalletClient({ account, chain, transport }),
    usdc: getUsdc(ARC_TESTNET_ID)?.address as Address,
  }
}

export async function dripTestUsdc(address: string | undefined, ip: string, env: FaucetEnv): Promise<FaucetResult> {
  const key = faucetKey(env)
  if (!key) return { status: 200, body: { outcome: 'not-configured' } }
  if (!address || !isAddress(address)) return { status: 400, body: { outcome: 'bad-address' } }

  const to = address.toLowerCase()
  const now = Date.now()
  const today = new Date(now).toISOString().slice(0, 10)
  if (today !== day) {
    day = today
    sentToday = 0
  }
  const amount = amountFrom(env)
  if (sentToday + amount > DAILY_CAP_USDC) return { status: 200, body: { outcome: 'limited' } }
  if (now - (lastByAddress.get(to) ?? 0) < ADDRESS_COOLDOWN_MS || now - (lastByIp.get(ip) ?? 0) < IP_COOLDOWN_MS) {
    return { status: 200, body: { outcome: 'limited' } }
  }

  // Reserve the slot right away, so a burst of requests cannot get through at the same time.
  lastByAddress.set(to, now)
  lastByIp.set(ip, now)
  sentToday += amount

  const run = async (): Promise<FaucetResult> => {
    const { account, publicClient, walletClient, usdc } = clients(key)
    try {
      const balance = await publicClient.readContract({ address: usdc, abi: erc20Abi, functionName: 'balanceOf', args: [address as Address] })
      if (balance >= HAS_BALANCE_AT) {
        sentToday -= amount
        lastByAddress.delete(to)
        lastByIp.delete(ip)
        return { status: 200, body: { outcome: 'has-balance' } }
      }
      const value = BigInt(amount) * ONE_USDC
      const own = await publicClient.readContract({ address: usdc, abi: erc20Abi, functionName: 'balanceOf', args: [account.address] })
      // Keep a little for the network fee, which is also paid in USDC.
      if (own < value + ONE_USDC) {
        sentToday -= amount
        lastByAddress.delete(to)
        lastByIp.delete(ip)
        return { status: 200, body: { outcome: 'empty' } }
      }
      const hash = await walletClient.writeContract({ address: usdc, abi: erc20Abi, functionName: 'transfer', args: [address as Address, value] })
      await publicClient.waitForTransactionReceipt({ hash })
      return { status: 200, body: { outcome: 'sent', amount, txHash: hash } }
    } catch {
      sentToday -= amount
      lastByAddress.delete(to)
      lastByIp.delete(ip)
      return { status: 502, body: { outcome: 'error' } }
    }
  }

  // One transfer at a time, so the faucet wallet never sends two transactions with the same nonce.
  const next = queue.then(run, run)
  queue = next.catch(() => undefined)
  return next
}
