import { ArrowDownToLine, Droplets, ExternalLink, Network, Plus, Trophy, CalendarPlus } from 'lucide-react'
import { TokenUSDC } from '@web3icons/react'
import { ConnectKitButton } from 'connectkit'
import { erc20Abi } from 'viem'
import { useReadContract } from 'wagmi'
import { useT } from '@/lib/i18n'
import { useGetTestUsdc } from '@/hooks/useGetTestUsdc'
import { PortfolioActivity } from './PortfolioActivity'
import { useWallet } from '@/lib/wallet'
import { buildAddressExplorerUrl } from '@/onchain-facts'
import { formatUsdc } from '@/onchain-money'
import {
  ARC_CHAIN,
  ARC_CHAIN_ID,
  VERSIONS,
  marketAddressFor,
  USDC_ADDRESS,
  shortAddress,
  type MarketView,
} from '@/lib/market'

interface WalletPanelProps {
  markets: MarketView[]
  onCreate: () => void
  onDaily: () => void
  onLeaderboard: () => void
  onBridge: () => void
  onSetup: () => void
}

export function WalletPanel({ markets, onCreate, onDaily, onLeaderboard, onBridge, onSetup }: WalletPanelProps) {
  const t = useT()
  const faucet = useGetTestUsdc()
  const { address, isConnected, wrongChain } = useWallet()
  const balance = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: address ? [address] : undefined,
    chainId: ARC_CHAIN_ID,
    query: { enabled: !!address, refetchInterval: 10000 },
  })

  const pooled = markets.reduce((sum, m) => sum + m.totalYes + m.totalNo, 0n)
  const staked = markets.reduce((sum, m) => sum + m.yesStake + m.noStake, 0n)
  const isZero = balance.data === 0n

  return (
    <aside className="space-y-4 lg:sticky lg:top-6 lg:self-start">
      <section className="glass rounded-3xl p-5">
        <div className="mb-3 flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          <TokenUSDC variant="branded" size={16} /> {t('Your USDC balance')}
        </div>
        {isConnected ? (
          <>
            <div className="flex items-baseline gap-1.5">
              <span className="display text-4xl font-bold tabular-nums">
                {balance.isLoading ? '...' : balance.data !== undefined ? formatUsdc(balance.data) : '-'}
              </span>
              <span className="text-lg font-medium" style={{ color: 'var(--subtle)' }}>
                USDC
              </span>
            </div>
            <p className="mt-1.5 text-xs" style={{ color: wrongChain ? 'var(--danger)' : 'var(--muted)' }}>
              {wrongChain ? t('Wrong network. Switch to Arc Testnet to bet.') : `${ARC_CHAIN.name} · ${shortAddress(address ?? '')}`}
            </p>
            {wrongChain && (
              <button
                onClick={onSetup}
                className="btn-primary mt-3 min-h-11 w-full rounded-2xl text-sm font-semibold transition-all active:scale-[0.99]"
              >
                {t('Add or switch to Arc Testnet')}
              </button>
            )}
            {isZero ? (
              <button
                type="button"
                disabled={faucet.busy}
                onClick={() => void faucet.run(address)}
                className="mt-4 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
                style={{ border: '1px solid var(--border-strong)', color: 'var(--accent)' }}
              >
                <Droplets className="size-4" /> {t('Get Testnet USDC')}
              </button>
            ) : (
              <button
                type="button"
                disabled={faucet.busy}
                onClick={() => void faucet.run(address)}
                className="mt-3 inline-flex items-center gap-1 text-xs font-semibold"
                style={{ color: 'var(--accent)' }}
              >
                {t('Get more test USDC')} <ExternalLink className="size-3" />
              </button>
            )}
            <button
              onClick={onBridge}
              className="glass-inner mt-3 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
              style={{ color: 'var(--ink-2)' }}
            >
              <ArrowDownToLine className="size-4" /> {t('Bridge USDC to Arc')}
            </button>
            {isZero && (
              <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
                {t('You need USDC to bet and to pay network fees. The button copies your address and opens the Circle Faucet. Paste it there, then come back.')}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="mb-4 text-sm" style={{ color: 'var(--muted)' }}>
              {t('Connect a test wallet to see your balance and place bets on {chain}.', { chain: ARC_CHAIN.name })}
            </p>
            <ConnectKitButton.Custom>
              {({ show }) => (
                <button
                  onClick={show}
                  className="glass-inner min-h-11 w-full rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
                >
                  {t('Connect wallet')}
                </button>
              )}
            </ConnectKitButton.Custom>
            <button
              onClick={onSetup}
              className="mt-3 flex min-h-11 w-full items-center justify-center gap-2 text-sm font-semibold"
              style={{ color: 'var(--accent)' }}
            >
              <Network className="size-4" /> {t('New to Arc? Set up your wallet')}
            </button>
          </>
        )}
      </section>

      <section className="glass rounded-3xl p-5">
        <dl className="grid grid-cols-2 gap-4">
          <div>
            <dt className="text-xs" style={{ color: 'var(--subtle)' }}>
              {t('Markets')}
            </dt>
            <dd className="display mt-0.5 text-2xl font-semibold tabular-nums" title={t('Every market listed on this page, with betting open or ended. Hidden markets are not counted.')}>{markets.length}</dd>
          </div>
          <div>
            <dt className="text-xs" style={{ color: 'var(--subtle)' }}>
              {t('Total bet (USDC)')}
            </dt>
            <dd className="display mt-0.5 text-2xl font-semibold tabular-nums">{formatUsdc(pooled)}</dd>
          </div>
        </dl>
        {isConnected && (
          <div className="mt-4 flex items-center justify-between border-t pt-3 text-sm" style={{ borderColor: 'var(--border)' }}>
            <span style={{ color: 'var(--subtle)' }}>{t('Your total staked')}</span>
            <span className="font-semibold tabular-nums">{formatUsdc(staked)} USDC</span>
          </div>
        )}
        <button
          onClick={onCreate}
          className="btn-primary mt-5 flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition-all active:scale-[0.99]"
        >
          <Plus className="size-4" /> {t('Create market')}
        </button>
        <button
          onClick={onDaily}
          className="glass-inner mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
          style={{ color: 'var(--ink-2)' }}
        >
          <CalendarPlus className="size-4" /> {t("Create today's markets")}
        </button>
        <button
          onClick={onLeaderboard}
          className="glass-inner mt-2 flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
          style={{ color: 'var(--ink-2)' }}
        >
          <Trophy className="size-4" /> {t('Top bettors')}
        </button>
      </section>

      {isConnected && address && <PortfolioActivity address={address} usdcBalance={balance.data} />}

      {VERSIONS.map((version) => {
        const contractAddress = marketAddressFor(version)
        if (!contractAddress) return null
        return (
          <a
            key={version}
            href={buildAddressExplorerUrl(ARC_CHAIN_ID, contractAddress)}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center justify-between rounded-2xl px-4 py-3 text-xs transition-colors hover:bg-[var(--hover)]"
            style={{ color: 'var(--subtle)', border: '1px solid var(--border)' }}
          >
            <span>
              {t('Contract')} v{version} <span className="mono">{shortAddress(contractAddress)}</span>
            </span>
            <ExternalLink className="size-3" />
          </a>
        )
      })}
    </aside>
  )
}
