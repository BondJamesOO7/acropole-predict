import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { createPublicClient, type Address, type Hex } from 'viem'
import { arcTestnet } from 'viem/chains'
import { tr } from './i18n'
import {
  createBundlerClient,
  toWebAuthnAccount,
  type P256Credential,
  type SmartAccount,
} from 'viem/account-abstraction'
import {
  WebAuthnMode,
  toCircleSmartAccount,
  toModularTransport,
  toPasskeyTransport,
  toWebAuthnCredential,
} from '@circle-fin/modular-wallets-core'

const clientKey = (import.meta.env.VITE_CLIENT_KEY as string | undefined)?.trim()
const clientUrl = (import.meta.env.VITE_CLIENT_URL as string | undefined)?.trim().replace(/\/+$/, '')
const STORAGE_KEY = 'arc-market-passkey'

/** True once a Circle client key is set in .env (see README). */
export const PASSKEY_CONFIGURED = !!clientKey && !!clientUrl

const passkeyTransport = PASSKEY_CONFIGURED ? toPasskeyTransport(clientUrl!, clientKey!) : null
const modularTransport = PASSKEY_CONFIGURED ? toModularTransport(`${clientUrl!}/arcTestnet`, clientKey!) : null

const publicClient = modularTransport ? createPublicClient({ chain: arcTestnet, transport: modularTransport }) : null
const bundlerClient = modularTransport ? createBundlerClient({ chain: arcTestnet, transport: modularTransport }) : null

export interface RawCall {
  to: Address
  data: Hex
}

/**
 * Circle can pay the network fee for a passkey wallet, but only when sponsorship is switched on for the Circle account.
 * When it is not (the bundler answers "sponsorship is not enabled"), the wallet pays its own small fee in USDC instead.
 * We remember that for 30 minutes so every bet does not start with a failed attempt.
 */
const SPONSOR_OFF_KEY = 'acropole-sponsorship-off'
function sponsorshipKnownOff(): boolean {
  try {
    const at = Number(localStorage.getItem(SPONSOR_OFF_KEY) ?? 0)
    return at > 0 && Date.now() - at < 30 * 60 * 1000
  } catch {
    return false
  }
}
function isSponsorshipError(error: unknown): boolean {
  const e = error as { message?: string; details?: string; shortMessage?: string } | null
  return /sponsorship|paymaster/i.test(`${e?.message ?? ''} ${e?.details ?? ''} ${e?.shortMessage ?? ''}`)
}

interface PasskeyContextValue {
  /** true: Circle pays the network fee. false: the wallet pays a small fee itself. null: not known yet. */
  sponsored: boolean | null
  configured: boolean
  /** Address of the signed-in smart account, if any. */
  address: Address | undefined
  busy: boolean
  register: (username: string) => Promise<boolean>
  login: () => Promise<boolean>
  logout: () => void
  /** Sends one gasless user operation and returns the mined transaction hash. */
  sendCalls: (calls: RawCall[]) => Promise<Hex>
}

const PasskeyContext = createContext<PasskeyContextValue | null>(null)

async function buildAccount(credential: P256Credential, name?: string): Promise<SmartAccount> {
  if (!publicClient) throw new Error('Passkey login is not configured')
  return toCircleSmartAccount({
    client: publicClient,
    owner: toWebAuthnAccount({ credential }),
    name,
  })
}

function readStored(): P256Credential | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    return raw ? (JSON.parse(raw) as P256Credential) : null
  } catch {
    return null
  }
}

/** Friendly text for the errors a passkey flow can throw. */
export function describePasskeyError(error: unknown): string | null {
  const name = (error as { name?: string })?.name
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : ''
  if (name === 'NotAllowedError') return null
  if (name === 'SecurityError') return tr('This site is not registered for passkeys in Circle Console yet.')
  if (name === 'InvalidStateError') return tr('A passkey already exists on this device. Use Sign in instead.')
  if (message.includes('401') || message.toLowerCase().includes('invalid credentials')) {
    return tr('Circle rejected the client key for this domain. Check the Allowed Domain in Circle Console.')
  }
  return `Passkey failed [${name || 'Error'}: ${message || 'Unknown error'}]`
}

export function PasskeyProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<SmartAccount | null>(null)
  const [busy, setBusy] = useState(false)

  // Restore a previous session. localStorage is fine for a testnet demo; use httpOnly cookies in production.
  useEffect(() => {
    const stored = readStored()
    if (!stored || !PASSKEY_CONFIGURED) return
    let cancelled = false
    buildAccount(stored)
      .then((acc) => {
        if (!cancelled) setAccount(acc)
      })
      .catch(() => localStorage.removeItem(STORAGE_KEY))
    return () => {
      cancelled = true
    }
  }, [])

  const start = useCallback(async (mode: WebAuthnMode, username?: string) => {
    if (!passkeyTransport) return false
    setBusy(true)
    try {
      const credential = await toWebAuthnCredential(
        mode === WebAuthnMode.Register
          ? { transport: passkeyTransport, mode, username: username || 'player' }
          : { transport: passkeyTransport, mode },
      )
      const acc = await buildAccount(credential, username)
      localStorage.setItem(STORAGE_KEY, JSON.stringify(credential))
      setAccount(acc)
      return true
    } finally {
      setBusy(false)
    }
  }, [])

  const register = useCallback((username: string) => start(WebAuthnMode.Register, username), [start])
  const login = useCallback(() => start(WebAuthnMode.Login), [start])

  const logout = useCallback(() => {
    localStorage.removeItem(STORAGE_KEY)
    setAccount(null)
  }, [])

  const [sponsored, setSponsored] = useState<boolean | null>(() => (sponsorshipKnownOff() ? false : null))

  const sendCalls = useCallback(
    async (calls: RawCall[]): Promise<Hex> => {
      if (!account || !bundlerClient) throw new Error('Passkey wallet not ready')
      const submit = async (sponsor: boolean): Promise<Hex> => {
        const hash = await bundlerClient.sendUserOperation({ account, calls, ...(sponsor ? { paymaster: true as const } : {}) })
        const result = await bundlerClient.waitForUserOperationReceipt({ hash })
        // The bundle can be mined while the operation inside it reverted (for example the bet). That is a failure, not a success.
        if (!result.success) throw new Error(`Operation reverted${result.reason ? `: ${result.reason}` : ''}`)
        return result.receipt.transactionHash
      }
      if (sponsorshipKnownOff()) return submit(false)
      try {
        const hash = await submit(true)
        setSponsored(true)
        return hash
      } catch (error) {
        if (!isSponsorshipError(error)) throw error
        try {
          localStorage.setItem(SPONSOR_OFF_KEY, String(Date.now()))
        } catch {
          /* private mode: just try again next time */
        }
        setSponsored(false)
        return submit(false)
      }
    },
    [account],
  )

  const value = useMemo<PasskeyContextValue>(
    () => ({
      sponsored,
      configured: PASSKEY_CONFIGURED,
      address: account?.address,
      busy,
      register,
      login,
      logout,
      sendCalls,
    }),
    [sponsored, account, busy, register, login, logout, sendCalls],
  )

  return <PasskeyContext.Provider value={value}>{children}</PasskeyContext.Provider>
}

export function usePasskey(): PasskeyContextValue {
  const ctx = useContext(PasskeyContext)
  if (!ctx) throw new Error('usePasskey must be used inside PasskeyProvider')
  return ctx
}
