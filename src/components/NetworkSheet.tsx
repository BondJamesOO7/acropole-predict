import { useState } from 'react'
import { Check, Copy, Droplets, ExternalLink, Loader2, Plug } from 'lucide-react'
import { toast } from 'sonner'
import { numberToHex } from 'viem'
import { useSwitchChain } from 'wagmi'
import { requireChain } from '@/onchain-facts'
import { ARC_CHAIN_ID } from '@/lib/market'
import { useGetTestUsdc } from '@/hooks/useGetTestUsdc'
import { useWallet } from '@/lib/wallet'
import { Sheet } from './Sheet'
import { T, useT } from '@/lib/i18n'

const chain = requireChain(ARC_CHAIN_ID)

interface InjectedProvider {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>
}

const PARAMS: { label: string; value: string }[] = [
  { label: T('Network name'), value: chain.name },
  { label: T('RPC URL'), value: chain.rpcUrls[0] },
  { label: T('Chain ID'), value: String(chain.chainId) },
  { label: T('Currency symbol'), value: chain.nativeCurrency.symbol },
  { label: T('Block explorer'), value: chain.explorerBase },
]

function CopyRow({ label, value }: { label: string; value: string }) {
  const t = useT()
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      toast.error(t('Could not copy. Select the text and copy it manually.'))
    }
  }
  return (
    <div className="flex items-center justify-between gap-2 py-2.5">
      <div className="min-w-0">
        <p className="text-xs" style={{ color: 'var(--subtle)' }}>
          {t(label)}
        </p>
        <p className="mono break-all text-sm" style={{ color: 'var(--ink)' }}>
          {value}
        </p>
      </div>
      <button
        onClick={() => void copy()}
        aria-label={t('Copy {label}', { label: t(label) })}
        className="flex size-10 shrink-0 items-center justify-center rounded-full transition-colors hover:bg-[var(--hover)]"
        style={{ color: 'var(--subtle)' }}
      >
        {copied ? <Check className="size-4" style={{ color: 'var(--success)' }} /> : <Copy className="size-4" />}
      </button>
    </div>
  )
}

function StepTitle({ n, children }: { n: number; children: string }) {
  return (
    <h3 className="mb-2 flex items-center gap-2 text-sm font-semibold" style={{ color: 'var(--ink)' }}>
      <span
        className="flex size-6 items-center justify-center rounded-full text-xs tabular-nums"
        style={{ background: 'var(--accent)', color: 'var(--accent-ink)' }}
      >
        {n}
      </span>
      {children}
    </h3>
  )
}

/** Adds Arc Testnet to the wallet. Works before connecting, using the wallet the browser injects. */
async function addArcToWallet(): Promise<void> {
  const provider = (window as unknown as { ethereum?: InjectedProvider }).ethereum
  if (!provider) throw new Error('NO_WALLET')
  await provider.request({
    method: 'wallet_addEthereumChain',
    params: [
      {
        chainId: numberToHex(chain.chainId),
        chainName: chain.name,
        nativeCurrency: chain.nativeCurrency,
        rpcUrls: [...chain.rpcUrls],
        blockExplorerUrls: [chain.explorerBase],
      },
    ],
  })
}

export function NetworkSheet({ open, onClose }: { open: boolean; onClose: () => void }) {
  const t = useT()
  const faucet = useGetTestUsdc()
  const { address } = useWallet()
  const { switchChainAsync } = useSwitchChain()
  const [busy, setBusy] = useState(false)
  const [added, setAdded] = useState(false)

  const add = async () => {
    setBusy(true)
    try {
      await addArcToWallet()
      try {
        await switchChainAsync({ chainId: ARC_CHAIN_ID })
      } catch {
        // Not connected yet: the network is already in the wallet, which is what matters here.
      }
      setAdded(true)
      toast.success(t('Arc Testnet added to your wallet'))
    } catch (error) {
      const code = (error as { code?: number } | null)?.code
      if (code === 4001) return
      if (error instanceof Error && error.message === 'NO_WALLET') {
        toast.error(t('No wallet found in this browser. Install MetaMask or open this page in your wallet app browser.'))
      } else {
        toast.error(t('The wallet did not add the network. You can add it by hand with the details below.'))
      }
    } finally {
      setBusy(false)
    }
  }

  return (
    <Sheet open={open} title={t('Set up your wallet for Arc')} onClose={onClose}>
      <div className="space-y-6">
        <p className="text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
          {t('This app runs on {chain}, a test network. It uses free test USDC with no real value. Three quick steps and you can bet.', { chain: chain.name })}
        </p>

        <section>
          <StepTitle n={1}>{t('Add the network to your wallet')}</StepTitle>
          <button
            onClick={() => void add()}
            disabled={busy}
            className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition-all active:scale-[0.99] disabled:opacity-40"
          >
            {busy ? <Loader2 className="size-4 animate-spin" /> : added ? <Check className="size-4" /> : <Plug className="size-4" />}
            {added ? t('Network added') : t('Add {chain}', { chain: chain.name })}
          </button>
          <details className="glass-inner mt-3 rounded-2xl px-4">
            <summary className="min-h-11 cursor-pointer list-none py-3 text-sm font-semibold" style={{ color: 'var(--ink-2)' }}>
              {t('Or add it by hand')}
            </summary>
            <div className="divide-y pb-2" style={{ borderColor: 'var(--border)' }}>
              {PARAMS.map((p) => (
                <CopyRow key={p.label} {...p} />
              ))}
            </div>
          </details>
          <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
            {t('On Arc the gas token is USDC itself, so you do not need any other coin for fees.')}
          </p>
        </section>

        <section>
          <StepTitle n={2}>{t('Get free test USDC')}</StepTitle>
          <button
            type="button"
            onClick={() => void faucet.run(address)}
            className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
            style={{ border: '1px solid var(--border-strong)', color: 'var(--accent)' }}
          >
            <Droplets className="size-4" /> {t('Open Circle Faucet')} <ExternalLink className="size-3.5" />
          </button>
          <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--subtle)' }}>
            {t('On the faucet page choose {chain} and USDC, paste your wallet address and request. If your wallet is connected, the button copies the address for you. The USDC arrives in a few seconds.', { chain: chain.name })}
          </p>
        </section>

        <section>
          <StepTitle n={3}>{t('Connect and place your first bet')}</StepTitle>
          <button
            onClick={onClose}
            className="glass-inner min-h-12 w-full rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
            style={{ color: 'var(--ink)' }}
          >
            {t('Back to the markets')}
          </button>
          <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
            {t('Prefer no extension? Use Passkey login at the top of the page when it is available.')}
          </p>
        </section>
      </div>
    </Sheet>
  )
}
