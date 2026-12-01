import { useState } from 'react'
import { AppKit } from '@circle-fin/app-kit'
import { createViemAdapterFromProvider } from '@circle-fin/adapter-viem-v2'
import { ArrowDown, Check, ExternalLink, Loader2 } from 'lucide-react'
import { ConnectKitButton } from 'connectkit'
import { toast } from 'sonner'
import { erc20Abi, type EIP1193Provider } from 'viem'
import { useAccount, useReadContract, useSwitchChain } from 'wagmi'
import { buildTxExplorerUrl, getUsdc } from '@/onchain-facts'
import { formatUsdc, parseUsdc } from '@/onchain-money'
import { Sheet } from './Sheet'
import { T, useT } from '@/lib/i18n'
import { BRIDGE_CHAINS, BRIDGE_SOURCES, withAddChainFallback } from '@/lib/bridge'
import { ARC_CHAIN_ID, FAUCET_URL } from '@/lib/market'

const appKit = new AppKit()

type Estimate = Awaited<ReturnType<AppKit['estimateBridge']>>
type BridgeResult = Awaited<ReturnType<AppKit['bridge']>>

const STEP_LABELS: Record<string, string> = {
  approve: T('Allow USDC'),
  burn: T('Burn on source chain'),
  fetchAttestation: T('Circle confirms the transfer'),
  mint: T('Mint on Arc'),
  forward: T('Circle delivers to Arc'),
}
const STEP_ORDER = ['approve', 'burn', 'fetchAttestation', 'mint']

interface BridgeSheetProps {
  open: boolean
  onClose: () => void
  onBridged: () => void
}

export function BridgeSheet({ open, onClose, onBridged }: BridgeSheetProps) {
  const t = useT()
  return (
    <Sheet open={open} title={t('Bring USDC to Arc')} onClose={onClose}>
      {open && <BridgeForm onBridged={onBridged} />}
    </Sheet>
  )
}

function toRaw(value: string): bigint {
  try {
    return value ? parseUsdc(value) : 0n
  } catch {
    return 0n
  }
}

function BridgeForm({ onBridged }: { onBridged: () => void }) {
  const t = useT()
  const { address, isConnected, connector } = useAccount()
  const { switchChainAsync } = useSwitchChain()
  const [sourceIdx, setSourceIdx] = useState(0)
  const [amount, setAmount] = useState('')
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const [phase, setPhase] = useState<'idle' | 'quoting' | 'bridging' | 'done' | 'error'>('idle')
  const [done, setDone] = useState<string[]>([])
  const [result, setResult] = useState<BridgeResult | null>(null)

  const source = BRIDGE_SOURCES[sourceIdx]
  const usdcAddress = getUsdc(source.chain.id)?.address as `0x${string}` | undefined
  const raw = toRaw(amount)

  const balance = useReadContract({
    address: usdcAddress,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: source.chain.id,
    query: { enabled: !!address && !!usdcAddress },
  })
  const balanceRaw = balance.data ?? 0n
  const insufficient = raw > balanceRaw
  const busy = phase === 'quoting' || phase === 'bridging'

  const buildAdapter = async () => {
    if (!connector) throw new Error('Wallet not connected')
    const provider = (await connector.getProvider()) as EIP1193Provider
    return createViemAdapterFromProvider({ provider: withAddChainFallback(provider, BRIDGE_CHAINS) })
  }

  const params = (adapter: Awaited<ReturnType<typeof buildAdapter>>) => ({
    from: { adapter, chain: source.kitName },
    to: { adapter, chain: 'Arc_Testnet' as const, useForwarder: true },
    amount,
  })

  const getQuote = async () => {
    setPhase('quoting')
    try {
      await switchChainAsync({ chainId: source.chain.id })
      const adapter = await buildAdapter()
      setEstimate(await appKit.estimateBridge(params(adapter)))
      setPhase('idle')
    } catch {
      toast.error(t('Could not get a quote. Check the amount and try again.'))
      setPhase('idle')
    }
  }

  const runBridge = async () => {
    setPhase('bridging')
    setDone([])
    const handler = (payload: unknown) => {
      const method = (payload as { method?: unknown }).method
      if (typeof method === 'string') setDone((prev) => (prev.includes(method) ? prev : [...prev, method]))
    }
    appKit.on('*', handler)
    try {
      await switchChainAsync({ chainId: source.chain.id })
      const adapter = await buildAdapter()
      const res = await appKit.bridge(params(adapter))
      setResult(res)
      if (res.state === 'success') {
        setPhase('done')
        toast.success(t('USDC arrived on Arc Testnet'))
        onBridged()
      } else {
        setPhase('error')
      }
    } catch (error) {
      const message = error instanceof Error ? error.message.toLowerCase() : ''
      if (!message.includes('user rejected') && !message.includes('user denied')) {
        toast.error(t('The bridge could not start. Check your wallet and balance.'))
      }
      setPhase('idle')
    } finally {
      appKit.off('*', handler)
    }
  }

  const retry = async () => {
    if (!result) return
    setPhase('bridging')
    try {
      const adapter = await buildAdapter()
      const res = await appKit.retryBridge(result, { from: adapter, to: adapter })
      setResult(res)
      setPhase(res.state === 'success' ? 'done' : 'error')
      if (res.state === 'success') {
        toast.success(t('USDC arrived on Arc Testnet'))
        onBridged()
      }
    } catch {
      toast.error(t('Retry failed. Please try again in a moment.'))
      setPhase('error')
    }
  }

  if (phase === 'done' && result) {
    const last = [...result.steps].reverse().find((s) => s.txHash)
    return (
      <div className="flex flex-col items-center py-4 text-center" role="status">
        <div className="flex size-16 items-center justify-center rounded-full" style={{ background: 'var(--success-bg)' }}>
          <Check className="size-8" style={{ color: 'var(--success)' }} />
        </div>
        <h3 className="display mt-4 text-2xl font-bold">{t('USDC is on Arc')}</h3>
        <p className="mt-1 text-sm tabular-nums" style={{ color: 'var(--muted)' }}>
          {t('{amount} USDC from {source} to Arc Testnet', { amount: result.amount, source: source.label })}
        </p>
        {last?.txHash && (
          <a
            href={buildTxExplorerUrl(ARC_CHAIN_ID, last.txHash)}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 flex items-center gap-1 text-xs font-semibold"
            style={{ color: 'var(--accent)' }}
          >
            {t('View transfer')} <ExternalLink className="size-3" />
          </a>
        )}
      </div>
    )
  }

  const gasFees = estimate?.gasFees ?? []
  const otherFees = estimate?.fees ?? []

  return (
    <div className="space-y-4">
      <p className="text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
        {t("Move test USDC from another network into Arc using Circle's cross-chain transfer (CCTP). You need a little gas on the source network.")}
      </p>

      <div className="grid grid-cols-3 gap-2" role="group" aria-label={t('Source network')}>
        {BRIDGE_SOURCES.map((s, i) => (
          <button
            key={s.kitName}
            disabled={busy}
            onClick={() => {
              setSourceIdx(i)
              setEstimate(null)
            }}
            aria-pressed={sourceIdx === i}
            className="min-h-11 rounded-xl px-2 text-xs font-semibold transition-colors disabled:opacity-50"
            style={{
              background: sourceIdx === i ? 'var(--accent)' : 'var(--surface-strong)',
              color: sourceIdx === i ? 'var(--accent-ink)' : 'var(--ink-2)',
            }}
          >
            {s.label}
          </button>
        ))}
      </div>

      <div className="glass-inner rounded-2xl p-4">
        <div className="flex items-center justify-between text-xs" style={{ color: 'var(--subtle)' }}>
          <span>{t('From {source}', { source: source.label })}</span>
          <button
            disabled={balanceRaw === 0n}
            onClick={() => {
              setAmount(formatUsdc(balanceRaw))
              setEstimate(null)
            }}
            className="font-semibold tabular-nums disabled:opacity-50"
            style={{ color: 'var(--accent)' }}
          >
            {address ? t('Balance {amount} USDC · Max', { amount: formatUsdc(balanceRaw) }) : t('Connect to see balance')}
          </button>
        </div>
        <input
          inputMode="decimal"
          value={amount}
          disabled={busy}
          aria-label={t('Amount of USDC to bridge')}
          onChange={(event) => {
            const value = event.target.value.replace(/[^0-9.]/g, '')
            if (/^\d*\.?\d{0,6}$/.test(value)) {
              setAmount(value)
              setEstimate(null)
            }
          }}
          placeholder="0.00"
          className="display mt-2 w-full bg-transparent text-4xl font-bold tabular-nums outline-none placeholder:text-[color:var(--subtle)]"
          style={{ color: 'var(--ink)' }}
        />
      </div>

      <div className="flex justify-center" style={{ color: 'var(--subtle)' }}>
        <ArrowDown className="size-5" />
      </div>

      <div className="glass-inner flex items-center justify-between rounded-2xl p-4 text-sm">
        <span style={{ color: 'var(--subtle)' }}>{t('To Arc Testnet')}</span>
        <span className="font-semibold">{t('Your wallet')}</span>
      </div>

      {estimate && (
        <dl className="glass-inner space-y-1.5 rounded-2xl p-4 text-sm tabular-nums">
          {gasFees.map((g) => (
            <div key={`${g.name}-${g.blockchain}`} className="flex justify-between">
              <dt style={{ color: 'var(--subtle)' }}>{t('Network gas ({step})', { step: STEP_LABELS[g.name] ? t(STEP_LABELS[g.name]) : g.name })}</dt>
              <dd className="font-semibold">{g.fees ? `${g.fees.fee} ${g.token}` : t('n/a')}</dd>
            </div>
          ))}
          {otherFees.map((f) => (
            <div key={`${f.type}-${f.token}`} className="flex justify-between">
              <dt style={{ color: 'var(--subtle)' }}>{f.type === 'kit' ? t('Kit fee') : t('Circle forwarding fee')}</dt>
              <dd className="font-semibold">{f.amount ? `${f.amount} ${f.token}` : t('n/a')}</dd>
            </div>
          ))}
          <p className="pt-1 text-xs" style={{ color: 'var(--subtle)' }}>
            {t("Fees come from Circle's live quote. Circle delivers the USDC on Arc for you, so you do not need to sign on Arc.")}
          </p>
        </dl>
      )}

      {(phase === 'bridging' || phase === 'error') && (
        <ol className="glass-inner space-y-2 rounded-2xl p-4 text-sm" aria-live="polite">
          {STEP_ORDER.map((name) => {
            const finished =
              done.includes(name) || result?.steps.some((s) => s.name === name && s.state === 'success') === true
            const failed = result?.steps.some((s) => s.name === name && s.state === 'error') === true
            return (
              <li key={name} className="flex items-center gap-2">
                {finished ? (
                  <Check className="size-4" style={{ color: 'var(--success)' }} />
                ) : failed ? (
                  <span className="size-4 text-center text-xs font-bold" style={{ color: 'var(--danger)' }}>!</span>
                ) : phase === 'bridging' ? (
                  <Loader2 className="size-4 animate-spin" style={{ color: 'var(--subtle)' }} />
                ) : (
                  <span className="size-4 rounded-full border" style={{ borderColor: 'var(--border-strong)' }} />
                )}
                <span style={{ color: finished ? 'var(--ink)' : 'var(--muted)' }}>{t(STEP_LABELS[name])}</span>
              </li>
            )
          })}
        </ol>
      )}

      {phase === 'error' && (
        <p className="text-sm" style={{ color: 'var(--danger)' }}>
          {t('The transfer stopped part way. Your USDC is safe, and you can resume from where it stopped.')}
        </p>
      )}

      {!isConnected ? (
        <ConnectKitButton.Custom>
          {({ show }) => (
            <button onClick={show} className="btn-primary min-h-12 w-full rounded-2xl text-sm font-semibold">
              {t('Connect wallet')}
            </button>
          )}
        </ConnectKitButton.Custom>
      ) : phase === 'error' ? (
        <button onClick={() => void retry()} className="btn-primary min-h-12 w-full rounded-2xl text-sm font-semibold">
          {t('Resume transfer')}
        </button>
      ) : !estimate ? (
        <button
          disabled={raw === 0n || insufficient || busy}
          onClick={() => void getQuote()}
          className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold disabled:cursor-not-allowed disabled:opacity-40"
        >
          {phase === 'quoting' && <Loader2 className="size-4 animate-spin" />}
          {raw === 0n ? t('Enter an amount') : insufficient ? t('Insufficient USDC on this network') : t('Review fees')}
        </button>
      ) : (
        <button
          disabled={busy}
          onClick={() => void runBridge()}
          className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold disabled:opacity-40"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {phase === 'bridging' ? t('Bridging... confirm in your wallet') : t('Bridge {amount} USDC to Arc', { amount })}
        </button>
      )}

      <p className="text-xs" style={{ color: 'var(--subtle)' }}>
        {t('Need test USDC on {source}?', { source: source.label })}{' '}
        <a href={FAUCET_URL} target="_blank" rel="noopener noreferrer" className="font-semibold underline">
          {t('Circle Faucet')}
        </a>
        . {t('Testnet only.')}
      </p>
    </div>
  )
}
