import { useMemo } from 'react'
import { ExternalLink, Wallet } from 'lucide-react'
import { useT } from '@/lib/i18n'
import { useNow } from '@/hooks/useNow'
import { useBetEvents } from '@/hooks/useBetEvents'
import { useZerionWallet, type ZerionTx } from '@/hooks/useZerion'
import { buildTxExplorerUrl } from '@/onchain-facts'
import { formatUsdc } from '@/onchain-money'
import { ARC_CHAIN_ID, formatAgo } from '@/lib/market'

interface Row {
  hash: string
  /** Unix seconds, 0 when unknown. */
  time: number
  label: string
  amount: string | null
  status: 'confirmed' | 'failed' | 'pending'
}

const STATUS_COLOR = { confirmed: 'var(--success)', failed: 'var(--danger)', pending: 'var(--accent)' } as const

function formatAmount(value: number): string {
  return value.toLocaleString('en-US', { maximumFractionDigits: 6 })
}

/**
 * "Arc portfolio and activity": the wallet's USDC, EURC and cirBTC balances on Arc and its recent actions on the
 * market contracts. The data comes from Zerion through a server route; if that is missing, the bets are read
 * from the contract itself.
 */
export function PortfolioActivity({ address, usdcBalance }: { address: string; usdcBalance: bigint | undefined }) {
  const t = useT()
  const now = useNow()
  const zerion = useZerionWallet(address)
  const events = useBetEvents()

  const mine = useMemo(
    () => (events.data?.events ?? []).filter((e) => e.user.toLowerCase() === address.toLowerCase()),
    [events.data, address],
  )

  const labelOf = (tx: ZerionTx): string => {
    if (tx.kind === 'bet') {
      const side = mine.find((e) => e.txHash.toLowerCase() === tx.hash.toLowerCase())
      return side ? (side.isYes ? t('Bet YES') : t('Bet NO')) : t('Bet')
    }
    if (tx.kind === 'claim') return t('Claim payout')
    if (tx.kind === 'create') return t('Create market')
    if (tx.kind === 'approve') return t('Approve USDC')
    return t('Other')
  }

  const rows: Row[] = useMemo(() => {
    const fromZerion = zerion.data?.transactions ?? []
    if (fromZerion.length > 0) {
      return fromZerion.map((tx) => ({
        hash: tx.hash,
        time: tx.minedAt ? Math.floor(Date.parse(tx.minedAt) / 1000) : 0,
        label: labelOf(tx),
        amount: tx.amountUsdc !== null ? `${formatAmount(tx.amountUsdc)} USDC` : null,
        status: tx.status,
      }))
    }
    return mine.slice(0, 15).map((e) => ({
      hash: e.txHash,
      time: e.timestamp,
      label: e.isYes ? t('Bet YES') : t('Bet NO'),
      amount: `${formatUsdc(e.amount)} USDC`,
      status: 'confirmed' as const,
    }))
    // labelOf depends on t and mine, which are listed below.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [zerion.data, mine, t])

  const others = (zerion.data?.balances ?? []).filter((b) => b.symbol.toUpperCase() !== 'USDC' && b.amount > 0)
  const unavailable = zerion.isError
  const notConfigured = zerion.data?.configured === false
  const upstreamError = !!zerion.data?.error

  return (
    <section className="glass rounded-3xl p-5" aria-label={t('Arc portfolio and activity')}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          <Wallet className="size-3.5" /> {t('Arc portfolio and activity')}
        </h2>
        <a
          href="https://zerion.io"
          target="_blank"
          rel="noopener noreferrer"
          className="text-xs font-bold underline"
          style={{ color: 'var(--ink-2)' }}
        >
          {t('Data by Zerion')}
        </a>
      </div>

      <p className="mb-1.5 text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>
        {t('Balances on Arc')}
      </p>
      <ul className="space-y-1 text-sm tabular-nums">
        <li className="flex items-center justify-between">
          <span>USDC</span>
          <span className="font-semibold">{usdcBalance !== undefined ? formatUsdc(usdcBalance) : '-'}</span>
        </li>
      </ul>
      {others.length > 0 && (
        <>
          <p className="mb-1 mt-3 text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>
            {t('On Arc mainnet (Zerion)')}
          </p>
          <ul className="space-y-1 text-sm tabular-nums">
            {others.map((b) => (
              <li key={b.symbol} className="flex items-center justify-between">
                <span>{b.symbol}</span>
                <span className="font-semibold">{formatAmount(b.amount)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
            {t('You hold {symbols} on Arc mainnet. This app bets with test USDC on Arc Testnet.', {
              symbols: others.map((b) => b.symbol).join(', '),
            })}
          </p>
        </>
      )}

      <p className="mb-1.5 mt-4 text-xs font-semibold" style={{ color: 'var(--ink-2)' }}>
        {t('Recent activity')}
      </p>
      {rows.length === 0 ? (
        <p className="text-xs" style={{ color: 'var(--subtle)' }}>
          {t('No activity yet.')}
        </p>
      ) : (
        <ul className="max-h-64 space-y-1.5 overflow-y-auto pe-1">
          {rows.map((row) => (
            <li key={row.hash} className="glass-inner flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-xs">
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold" style={{ color: 'var(--ink)' }}>
                  {row.label}
                  {row.amount && (
                    <span className="font-normal tabular-nums" style={{ color: 'var(--muted)' }}>
                      {' '}
                      · {row.amount}
                    </span>
                  )}
                </p>
                <p className="tabular-nums" style={{ color: 'var(--subtle)' }}>
                  {row.time > 0 ? formatAgo(Math.max(0, now - row.time)) : ''}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <span
                  className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-[0.06em]"
                  style={{ color: STATUS_COLOR[row.status], border: `1px solid ${STATUS_COLOR[row.status]}` }}
                >
                  {row.status === 'confirmed' ? t('Confirmed') : row.status === 'failed' ? t('Failed') : t('Pending')}
                </span>
                <a
                  href={buildTxExplorerUrl(ARC_CHAIN_ID, row.hash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={t('View on explorer')}
                  title={t('View on explorer')}
                  className="flex size-8 items-center justify-center rounded-full transition-colors hover:bg-[var(--hover)]"
                  style={{ color: 'var(--accent)' }}
                >
                  <ExternalLink className="size-3.5" />
                </a>
              </div>
            </li>
          ))}
        </ul>
      )}

      {zerion.data?.configured && zerion.data.network === 'mainnet' && !upstreamError && (
        <p className="mt-3 text-[11px] leading-relaxed" style={{ color: 'var(--subtle)' }}>
          {t('Zerion covers Arc mainnet only, so your bets on the testnet contracts are read from the contract.')}
        </p>
      )}

      {(notConfigured || unavailable || upstreamError) && (
        <p className="mt-3 text-[11px] leading-relaxed" style={{ color: 'var(--subtle)' }}>
          {notConfigured
            ? t('Zerion is not set up yet. Add ZERION_API_KEY on the server. Showing your bets from the contract.')
            : upstreamError
              ? t('Zerion did not answer. Showing your bets from the contract.')
              : t('The portfolio service is not available on this deployment. Showing your bets from the contract.')}
        </p>
      )}
    </section>
  )
}
