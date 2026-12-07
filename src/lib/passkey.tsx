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

interface PasskeyContextValue {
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

  const sendCalls = useCallback(
    async (calls: RawCall[]): Promise<Hex> => {
      if (!account || !bundlerClient) throw new Error('Passkey wallet not ready')
      const hash = await bundlerClient.sendUserOperation({ account, calls, paymaster: true })
      const { receipt } = await bundlerClient.waitForUserOperationReceipt({ hash })
      return receipt.transactionHash
    },
    [account],
  )

  const value = useMemo<PasskeyContextValue>(
    () => ({
      configured: PASSKEY_CONFIGURED,
      address: account?.address,
      busy,
      register,
      login,
      logout,
      sendCalls,
    }),
    [account, busy, register, login, logout, sendCalls],
  )

  return <PasskeyContext.Provider value={value}>{children}</PasskeyContext.Provider>
}

export function usePasskey(): PasskeyContextValue {
  const ctx = useContext(PasskeyContext)
  if (!ctx) throw new Error('usePasskey must be used inside PasskeyProvider')
  return ctx
}
