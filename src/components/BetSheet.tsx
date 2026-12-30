import { useState } from 'react'
import { motion } from 'framer-motion'
import { toast } from 'sonner'
import { ExternalLink, Loader2 } from 'lucide-react'
import { TokenUSDC } from '@web3icons/react'
import { useReadContract, useSwitchChain } from 'wagmi'
import { usePasskey } from '@/lib/passkey'
import { useWallet } from '@/lib/wallet'
import { erc20Abi } from 'viem'
import { ConnectKitButton } from 'connectkit'
import { buildTxExplorerUrl } from '@/onchain-facts'
import { formatUsdc, parseUsdc } from '@/onchain-money'
import { Sheet } from './Sheet'
import { useTx } from '@/hooks/useTx'
import { useT } from '@/lib/i18n'
import {
  ARC_CHAIN_ID,
  PROTOCOL_FEE_PERCENT,
  USDC_ADDRESS,
  estimatePayout,
  formatSigned,
  marketFor,
  parseQuestion,
  type MarketView,
} from '@/lib/market'

interface BetSheetProps {
  target: { market: MarketView; isYes: boolean } | null
  onClose: () => void
  onDone: () => void
  onViewBets: () => void
}

const QUICK_AMOUNTS = ['1', '5', '10', '25', '50', '100']

function toRaw(value: string): bigint {
  try {
    return value ? parseUsdc(value) : 0n
  } catch {
    return 0n
  }
}

export function BetSheet({ target, onClose, onDone, onViewBets }: BetSheetProps) {
  const t = useT()
  return (
    <Sheet open={!!target} title={target?.isYes ? t('Bet YES') : t('Bet NO')} onClose={onClose}>
      {target && (
        <BetForm
          key={`${target.market.uid}-${target.isYes}`}
          target={target}
          onDone={onDone}
          onClose={onClose}
          onViewBets={onViewBets}
        />
      )}
    </Sheet>
  )
}

interface Placed {
  amount: bigint
  estimate: bigint
  hash?: string
}

function BetForm({
  target,
  onDone,
  onClose,
  onViewBets,
}: {
  target: { market: MarketView; isYes: boolean }
  onDone: () => void
  onClose: () => void
  onViewBets: () => void
}) {
  const t = useT()
  const { market: m, isYes } = target
  const meta = parseQuestion(m.question)
  const { address, isConnected, wrongChain } = useWallet()
  const passkey = usePasskey()
  const { switchChain } = useSwitchChain()
  const [amount, setAmount] = useState('')
  const [placed, setPlaced] = useState<Placed | null>(null)
  const raw = toRaw(amount)
  // The bet goes to the contract that holds this market (older markets stay on the first contract).
  const contract = marketFor(m.version)

  const balance = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: ARC_CHAIN_ID,
    query: { enabled: !!address },
  })
  const allowance = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'allowance',
    args: address && contract.address ? [address, contract.address] : undefined,
    chainId: ARC_CHAIN_ID,
    query: { enabled: !!address && !!contract.address },
  })

  const approveTx = useTx(() => {
    void allowance.refetch()
  })
  const betTx = useTx((hash) => {
    toast.success(
      isYes
        ? t('Bet placed: {amount} USDC on YES', { amount: formatUsdc(raw) })
        : t('Bet placed: {amount} USDC on NO', { amount: formatUsdc(raw) }),
    )
    void balance.refetch()
    void allowance.refetch()
    setPlaced({ amount: raw, estimate: estimatePayout(m, isYes, raw), hash })
    onDone()
  })

  // A passkey wallet that is not sponsored pays its own small network fee, so keep some USDC aside for it.
  const feeReserve = passkey.address && passkey.sponsored !== true ? 600_000n : 0n
  const balanceRaw = (balance.data ?? 0n) > feeReserve ? (balance.data ?? 0n) - feeReserve : 0n
  const allowanceRaw = allowance.data ?? 0n
  const needsApproval = raw > 0n && allowanceRaw < raw
  const insufficient = raw > balanceRaw
  const estimate = estimatePayout(m, isYes, raw)
  const profit = estimate - raw
  const multiplier = raw > 0n ? Number((estimate * 100n) / raw) / 100 : 0
  const otherSideEmpty = (isYes ? m.totalNo : m.totalYes) === 0n
  const busy = approveTx.isPending || approveTx.isConfirming || betTx.isPending || betTx.isConfirming
  const sideColor = isYes ? 'var(--success)' : 'var(--danger)'

  const submit = () => {
    if (!contract.address || raw === 0n) return
    const approveCall = {
      address: USDC_ADDRESS,
      abi: erc20Abi,
      functionName: 'approve',
      args: [contract.address, raw],
    }
    const betCall = {
      ...contract,
      functionName: 'bet',
      args: [BigInt(m.id), isYes, raw],
    }
    if (needsApproval && betTx.canBatch) {
      // Passkey wallets send allow + bet as one gasless operation.
      void betTx.sendBatch([approveCall, betCall])
    } else if (needsApproval) {
      void approveTx.send(approveCall)
    } else {
      void betTx.send(betCall)
    }
  }

  let label: string
  if (wrongChain) label = t('Switch to Arc Testnet')
  else if (raw === 0n) label = t('Enter an amount')
  else if (insufficient) label = t('Insufficient USDC')
  else if (approveTx.isPending || betTx.isPending) label = t('Confirm in wallet...')
  else if (approveTx.isConfirming) label = t('Confirming allowance...')
  else if (betTx.isConfirming) label = t('Confirming bet...')
  else if (needsApproval && !betTx.canBatch) label = t('Step 1 of 2: Allow USDC')
  else if (isYes) label = t('Confirm YES bet of {amount} USDC', { amount: formatUsdc(raw) })
  else label = t('Confirm NO bet of {amount} USDC', { amount: formatUsdc(raw) })

  if (placed) {
    return (
      <SuccessView
        placed={placed}
        isYes={isYes}
        title={meta.title}
        onClose={onClose}
        onViewBets={() => {
          onViewBets()
          onClose()
        }}
      />
    )
  }

  return (
    <div className="space-y-4">
      <p className="text-pretty text-sm leading-relaxed" style={{ color: 'var(--muted)' }}>
        {meta.title}
      </p>

      <div className="glass-inner rounded-2xl p-4">
        <div className="flex items-center gap-2">
          <input
            inputMode="decimal"
            value={amount}
            autoFocus
            aria-label={t('Bet amount in USDC')}
            onChange={(event) => {
              const value = event.target.value.replace(/[^0-9.]/g, '')
              if (/^\d*\.?\d{0,6}$/.test(value)) setAmount(value)
            }}
            placeholder="0.00"
            className="display w-full bg-transparent text-4xl font-bold tabular-nums outline-none placeholder:text-[color:var(--subtle)]"
            style={{ color: 'var(--ink)' }}
          />
          <div className="flex items-center gap-1.5 text-sm font-semibold" style={{ color: 'var(--subtle)' }}>
            <TokenUSDC variant="branded" size={20} /> USDC
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {QUICK_AMOUNTS.map((q) => (
            <button
              key={q}
              onClick={() => setAmount(q)}
              aria-pressed={amount === q}
              className="min-h-10 flex-1 rounded-xl px-3 text-sm font-semibold tabular-nums transition-colors hover:bg-[var(--hover)]"
              style={{
                background: amount === q ? 'var(--accent)' : 'var(--surface-strong)',
                color: amount === q ? 'var(--accent-ink)' : 'var(--ink-2)',
              }}
            >
              {q}
            </button>
          ))}
          <button
            disabled={!address || balanceRaw === 0n}
            onClick={() => setAmount(formatUsdc(balanceRaw))}
            className="min-h-10 flex-1 rounded-xl px-3 text-sm font-semibold transition-colors hover:bg-[var(--hover)] disabled:opacity-40"
            style={{ background: 'var(--surface-strong)', color: 'var(--accent)' }}
          >
            {t('Max')}
          </button>
        </div>
        <p className="mt-2 text-xs tabular-nums" style={{ color: 'var(--subtle)' }}>
          {address ? t('Balance: {amount} USDC', { amount: formatUsdc(balanceRaw) }) : t('Connect your wallet to see your balance')}
        </p>
      </div>

      <div className="glass-inner rounded-2xl p-4">
        <p className="text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('If you win you receive about')}
        </p>
        <p className="display mt-1 text-3xl font-bold tabular-nums" style={{ color: raw > 0n ? sideColor : 'var(--subtle)' }}>
          {raw > 0n ? `${formatUsdc(estimate)} USDC` : '-'}
        </p>
        <dl className="mt-3 space-y-1.5 text-sm tabular-nums">
          <div className="flex justify-between">
            <dt style={{ color: 'var(--subtle)' }}>{t('Your side')}</dt>
            <dd className="font-semibold" style={{ color: sideColor }}>
              {isYes ? t('YES') : t('NO')}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt style={{ color: 'var(--subtle)' }}>{t('Profit')}</dt>
            <dd className="font-semibold">
              {raw > 0n ? `${formatSigned(profit, formatUsdc)} USDC (${multiplier.toFixed(2)}x)` : '-'}
            </dd>
          </div>
          <div className="flex justify-between">
            <dt style={{ color: 'var(--subtle)' }}>{t('Protocol fee')}</dt>
            <dd className="font-semibold">{PROTOCOL_FEE_PERCENT === 0 ? t('None (0%)') : `${PROTOCOL_FEE_PERCENT}%`}</dd>
          </div>
        </dl>
        <p className="mt-3 text-xs leading-relaxed" style={{ color: 'var(--subtle)' }}>
          {otherSideEmpty
            ? t('Nobody is on the other side yet, so you would only get your bet back right now. The estimate grows as others bet against you.')
            : t("Based on the current pool. It changes as other people bet. Winners share the losing side's pool.")}
        </p>
      </div>

      {!isConnected ? (
        <ConnectKitButton.Custom>
          {({ show }) => (
            <button
              onClick={show}
              className="btn-primary min-h-12 w-full rounded-2xl text-sm font-semibold transition-all active:scale-[0.99]"
            >
              {t('Connect wallet')}
            </button>
          )}
        </ConnectKitButton.Custom>
      ) : (
        <button
          disabled={!wrongChain && (raw === 0n || insufficient || busy)}
          onClick={wrongChain ? () => switchChain({ chainId: ARC_CHAIN_ID }) : submit}
          className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition-all active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
        >
          {busy && <Loader2 className="size-4 animate-spin" />}
          {label}
        </button>
      )}
    </div>
  )
}

function SuccessView({
  placed,
  isYes,
  title,
  onClose,
  onViewBets,
}: {
  placed: Placed
  isYes: boolean
  title: string
  onClose: () => void
  onViewBets: () => void
}) {
  const t = useT()
  const color = 'var(--success)'
  return (
    <div className="flex flex-col items-center py-4 text-center" role="status" aria-live="polite">
      <div className="relative flex size-24 items-center justify-center">
        <motion.span
          className="absolute inset-0 rounded-full"
          style={{ background: color, opacity: 0.25 }}
          initial={{ scale: 0.6, opacity: 0.5 }}
          animate={{ scale: 1.5, opacity: 0 }}
          transition={{ duration: 1.1, ease: 'easeOut', repeat: 2 }}
        />
        <motion.div
          className="flex size-20 items-center justify-center rounded-full"
          style={{ background: 'var(--success-bg)', border: `2px solid ${color}` }}
          initial={{ scale: 0 }}
          animate={{ scale: 1 }}
          transition={{ type: 'spring', stiffness: 260, damping: 16 }}
        >
          <svg viewBox="0 0 24 24" className="size-10" fill="none" stroke={color} strokeWidth={3} strokeLinecap="round" strokeLinejoin="round">
            <motion.path
              d="M5 12.5l4.5 4.5L19 7.5"
              initial={{ pathLength: 0 }}
              animate={{ pathLength: 1 }}
              transition={{ delay: 0.2, duration: 0.45, ease: 'easeOut' }}
            />
          </svg>
        </motion.div>
      </div>

      <motion.h3
        className="display mt-4 text-2xl font-bold"
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.3 }}
      >
        {t('Bet confirmed')}
      </motion.h3>
      <motion.p
        className="mt-1 text-sm tabular-nums"
        style={{ color: 'var(--muted)' }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ delay: 0.4 }}
      >
        <span className="font-semibold" style={{ color: isYes ? 'var(--success)' : 'var(--danger)' }}>
          {isYes
            ? t('{amount} USDC on YES', { amount: formatUsdc(placed.amount) })
            : t('{amount} USDC on NO', { amount: formatUsdc(placed.amount) })}
        </span>
        <br />
        {title}
      </motion.p>
      <p className="mt-2 text-xs tabular-nums" style={{ color: 'var(--subtle)' }}>
        {t('Potential return: about {amount} USDC', { amount: formatUsdc(placed.estimate) })}
      </p>

      {placed.hash && (
        <a
          href={buildTxExplorerUrl(ARC_CHAIN_ID, placed.hash)}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-3 flex items-center gap-1 text-xs font-semibold"
          style={{ color: 'var(--accent)' }}
        >
          {t('View on explorer')} <ExternalLink className="size-3" />
        </a>
      )}

      <div className="mt-6 grid w-full grid-cols-2 gap-3">
        <button
          onClick={onClose}
          className="min-h-12 rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
          style={{ background: 'var(--surface-strong)', color: 'var(--ink)' }}
        >
          {t('Done')}
        </button>
        <button onClick={onViewBets} className="btn-primary min-h-12 rounded-2xl text-sm font-semibold">
          {t('View my bets')}
        </button>
      </div>
    </div>
  )
}
