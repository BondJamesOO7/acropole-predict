import { useState } from 'react'
import { Check, Copy, ExternalLink, Fingerprint, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { erc20Abi } from 'viem'
import { useReadContract } from 'wagmi'
import { formatUsdc } from '@/onchain-money'
import { Sheet } from './Sheet'
import { useT } from '@/lib/i18n'
import { useGetTestUsdc } from '@/hooks/useGetTestUsdc'
import { describePasskeyError, usePasskey } from '@/lib/passkey'
import { ARC_CHAIN_ID, USDC_ADDRESS, shortAddress } from '@/lib/market'

interface PasskeySheetProps {
  open: boolean
  onClose: () => void
}

export function PasskeySheet({ open, onClose }: PasskeySheetProps) {
  const t = useT()
  return (
    <Sheet open={open} title={t('Passkey wallet')} onClose={onClose}>
      {open && <PasskeyBody onClose={onClose} />}
    </Sheet>
  )
}

function PasskeyBody({ onClose }: { onClose: () => void }) {
  const t = useT()
  const faucet = useGetTestUsdc()
  const passkey = usePasskey()
  const [username, setUsername] = useState('')
  const [copied, setCopied] = useState(false)

  const balance = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: passkey.address ? [passkey.address] : undefined,
    chainId: ARC_CHAIN_ID,
    query: { enabled: !!passkey.address, refetchInterval: 10000 },
  })

  const attempt = async (action: () => Promise<boolean>) => {
    try {
      await action()
    } catch (error) {
      const text = describePasskeyError(error)
      if (text) toast.error(text)
    }
  }

  const copy = async () => {
    if (!passkey.address) return
    try {
      await navigator.clipboard.writeText(passkey.address)
      setCopied(true)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error(t('Could not copy. Select the address and copy it manually.'))
    }
  }

  if (!passkey.configured) {
    return (
      <div className="space-y-3 text-sm" style={{ color: 'var(--muted)' }}>
        <p>
          {t('Passkey login lets people use the app with a fingerprint or face scan, with no browser wallet and no gas fees.')}
        </p>
        <p className="glass-inner rounded-2xl p-4">
          {t('It is not switched on yet. The site owner needs to add a Circle client key to the project settings (see the README), then restart the app.')}
        </p>
      </div>
    )
  }

  if (passkey.address) {
    return (
      <div className="space-y-4">
        <div className="glass-inner rounded-2xl p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
            {t('Your USDC on Arc Testnet')}
          </p>
          <p className="display mt-1 text-3xl font-bold tabular-nums">
            {balance.data !== undefined ? formatUsdc(balance.data) : '...'} <span className="text-lg">USDC</span>
          </p>
        </div>

        <div className="glass-inner rounded-2xl p-4">
          <p className="text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
            {t('Wallet address')}
          </p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="mono break-all text-xs">{passkey.address}</span>
            <button
              onClick={() => void copy()}
              aria-label={t('Copy wallet address')}
              className="flex size-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--hover)]"
            >
              {copied ? <Check className="size-4" style={{ color: 'var(--success)' }} /> : <Copy className="size-4" />}
            </button>
          </div>
        </div>

        <p className="text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
          {t('Send test USDC to this address to start betting. Network fees are paid for you. The button copies your address ({address}) and opens the Circle Faucet, so you only have to paste it.', { address: shortAddress(passkey.address) })}
        </p>
        <button
          type="button"
          onClick={() => void faucet.run(passkey.address)}
          className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold"
        >
          {t('Open Circle Faucet')} <ExternalLink className="size-4" />
        </button>
        <button
          onClick={() => {
            passkey.logout()
            onClose()
          }}
          className="min-h-11 w-full rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
          style={{ background: 'var(--surface-strong)', color: 'var(--ink)' }}
        >
          {t('Sign out')}
        </button>
        <p className="text-xs" style={{ color: 'var(--subtle)' }}>
          {t('Testnet demo: this session is stored in this browser only.')}
        </p>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
        {t('Create a wallet protected by your fingerprint, face or device PIN. No extension, no seed phrase, and no gas fees.')}
      </p>
      <label className="block">
        <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('Name for your passkey')}
        </span>
        <input
          value={username}
          onChange={(e) => setUsername(e.target.value)}
          maxLength={40}
          placeholder={t('your-name')}
          className="glass-inner min-h-12 w-full rounded-2xl px-3 text-sm outline-none placeholder:text-[color:var(--subtle)] focus:border-[var(--accent)]"
          style={{ color: 'var(--ink)' }}
        />
      </label>
      <button
        disabled={passkey.busy || username.trim().length < 2}
        onClick={() => void attempt(() => passkey.register(username.trim()))}
        className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold disabled:opacity-40"
      >
        {passkey.busy ? <Loader2 className="size-4 animate-spin" /> : <Fingerprint className="size-4" />}
        {t('Create passkey wallet')}
      </button>
      <button
        disabled={passkey.busy}
        onClick={() => void attempt(passkey.login)}
        className="min-h-12 w-full rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)] disabled:opacity-40"
        style={{ background: 'var(--surface-strong)', color: 'var(--ink)' }}
      >
        {t('I already have a passkey: sign in')}
      </button>
    </div>
  )
}
