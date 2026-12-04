import { useMemo, useState } from 'react'
import { useQueries } from '@tanstack/react-query'
import { toast } from 'sonner'
import { Check, Loader2, TriangleAlert } from 'lucide-react'
import { ConnectKitButton } from 'connectkit'
import { erc20Abi, parseEventLogs, type Address } from 'viem'
import { usePublicClient, useReadContract } from 'wagmi'
import { useWallet, type ContractCall } from '@/lib/wallet'
import { useNow } from '@/hooks/useNow'
import { formatUsdc, parseUsdc } from '@/onchain-money'
import { Sheet } from './Sheet'
import { localeTag, useI18n } from '@/lib/i18n'
import { marketAbiV2 } from '@/lib/marketAbiV2'
import {
  ARC_CHAIN_ID,
  CRYPTO_SOURCE_POLICY,
  NASDAQ_SOURCE_POLICY,
  CURRENT_VERSION,
  MARKET_ADDRESS,
  MIN_BUFFER_HOURS,
  USDC_ADDRESS,
  encodeQuestion,
  market,
  parseTxError,
  type MarketView,
} from '@/lib/market'
import { findDuplicate, fingerprintOf } from '@/lib/duplicates'
import { DAILY_ASSETS, EQUITY_IDS, buildReferenceMarket, buildStockMarket, windowFor, type DailyAsset, type MarketWindow, type ReferenceMarket } from '@/lib/templates'

const MIN_LEAD_SECONDS = 120
const SEEDS = ['0', '1', '2', '5']

const isEquity = (asset: DailyAsset) => EQUITY_IDS.includes(asset.id)

type RowState = 'waiting' | 'creating' | 'created' | 'seeding' | 'done' | 'failed'

interface Row {
  asset: DailyAsset
  selected: boolean
  /** undefined while loading, null if the price could not be read. */
  built: ReferenceMarket | null | undefined
  /** A market that already asks the same question. Such a row is not created again. */
  existing: MarketView | null
  state: RowState
}

function toRaw(value: string): bigint {
  try {
    return parseUsdc(value)
  } catch {
    return 0n
  }
}

/**
 * Prepares the markets of the day in one place: five "higher than the previous close" questions, each with the
 * previous close written in the title. The creator only reviews and confirms in the wallet.
 */
export function DailyBatchSheet({
  open,
  onClose,
  onCreated,
  markets,
}: {
  open: boolean
  onClose: () => void
  onCreated: (marketId: number | null) => void
  markets: MarketView[]
}) {
  const { t } = useI18n()
  const [busy, setBusy] = useState(false)
  return (
    <Sheet open={open} title={t("Create today's markets")} onClose={busy ? () => undefined : onClose}>
      <DailyBatchBody onClose={onClose} onCreated={onCreated} onBusy={setBusy} markets={markets} />
    </Sheet>
  )
}

function DailyBatchBody({
  onClose,
  onCreated,
  onBusy,
  markets,
}: {
  onClose: () => void
  onCreated: (marketId: number | null) => void
  onBusy: (busy: boolean) => void
  markets: MarketView[]
}) {
  const { t, lang } = useI18n()
  const wallet = useWallet()
  const client = usePublicClient({ chainId: ARC_CHAIN_ID })
  const now = useNow()
  // Each asset follows its own schedule. The windows are fixed when the sheet opens, so the dates shown are the dates that get created.
  const [wins] = useState<Record<string, MarketWindow>>(() =>
    Object.fromEntries(DAILY_ASSETS.map((a) => [a.id, windowFor(a.id, now, MIN_LEAD_SECONDS, MIN_BUFFER_HOURS)])),
  )
  const [unselected, setUnselected] = useState<ReadonlySet<string>>(new Set(['ethbtc']))
  const [states, setStates] = useState<Record<string, RowState>>({})
  const [stockRefs, setStockRefs] = useState<Record<string, string>>({})
  const [seed, setSeed] = useState('1')
  const [running, setRunning] = useState(false)

  const references = useQueries({
    queries: DAILY_ASSETS.map((asset) => ({
      queryKey: ['daily-reference', asset.id, wins[asset.id].start],
      queryFn: () => buildReferenceMarket(asset, wins[asset.id].start, wins[asset.id].end),
      enabled: !isEquity(asset),
      staleTime: Infinity,
      retry: 1,
    })),
  })
  const rows: Row[] = DAILY_ASSETS.map((asset, i) => {
    const q = references[i]
    let built: ReferenceMarket | null | undefined
    if (isEquity(asset)) {
      // Stocks have no automatic price source here, so the previous close is typed by the creator.
      const typed = Number((stockRefs[asset.id] ?? '').replace(',', '.'))
      built = typed > 0 ? buildStockMarket(asset, wins[asset.id], typed) : null
    } else {
      built = q.isError ? null : q.data
    }
    const existing = built ? findDuplicate(markets, fingerprintOf(built.title, built.rule, wins[asset.id].end)) : null
    return { asset, built, existing, selected: !unselected.has(asset.id) && !!built && !existing, state: states[asset.id] ?? 'waiting' }
  })

  const balance = useReadContract({
    address: USDC_ADDRESS,
    abi: erc20Abi,
    functionName: 'balanceOf',
    args: wallet.address ? [wallet.address] : undefined,
    chainId: ARC_CHAIN_ID,
    query: { enabled: !!wallet.address },
  })

  const chosen = rows.filter((r) => r.selected && r.built)
  const seedRaw = toRaw(seed)
  const seedTotal = seedRaw * 2n * BigInt(chosen.length)
  const insufficient = balance.data !== undefined && seedTotal > balance.data
  const confirmations = wallet.isPasskey ? (seedTotal > 0n ? 2 : 1) : chosen.length + (seedTotal > 0n ? 1 + 2 * chosen.length : 0)

  const fmtDate = useMemo(
    () => new Intl.DateTimeFormat(localeTag(lang), { dateStyle: 'medium', timeStyle: 'short' }),
    [lang],
  )

  const setState = (id: string, state: RowState) => setStates((prev) => ({ ...prev, [id]: state }))

  const run = async () => {
    if (!client || !wallet.address || !MARKET_ADDRESS || CURRENT_VERSION !== 2 || chosen.length === 0) return
    if (chosen.some((r) => wins[r.asset.id].closeTime < now + MIN_LEAD_SECONDS)) {
      toast.error(t('The window changed. Close this window and open it again.'))
      return
    }
    const marketAddress: Address = MARKET_ADDRESS
    setRunning(true)
    onBusy(true)
    const createArgs = (r: Row) => {
      const built = r.built as ReferenceMarket
      const window = wins[r.asset.id]
      return [
        encodeQuestion(built.category, built.title, `${built.rule} ${isEquity(r.asset) ? NASDAQ_SOURCE_POLICY : CRYPTO_SOURCE_POLICY}`),
        BigInt(window.closeTime),
        BigInt(window.end),
      ]
    }
    const ids = new Map<string, number>()
    try {
      const readIds = async (hash: `0x${string}`, assets: Row[]) => {
        const receipt = await client.waitForTransactionReceipt({ hash })
        const logs = parseEventLogs({ abi: marketAbiV2, eventName: 'MarketCreated', logs: receipt.logs })
        assets.forEach((r, i) => {
          const id = logs[i] ? Number(logs[i].args.marketId) : null
          if (id !== null) ids.set(r.asset.id, id)
        })
      }
      const betCalls = (id: number): ContractCall[] =>
        [true, false].map((isYes) => ({
          address: marketAddress,
          ...market,
          functionName: 'bet' as const,
          args: [BigInt(id), isYes, seedRaw] as const,
        }))
      const approveCall: ContractCall = { address: USDC_ADDRESS, abi: erc20Abi, functionName: 'approve' as const, args: [marketAddress, seedTotal] as const }

      if (wallet.isPasskey) {
        // One confirmation creates every market, a second one seeds them.
        chosen.forEach((r) => setState(r.asset.id, 'creating'))
        const createCalls: ContractCall[] = chosen.map((r) => ({ address: marketAddress, ...market, functionName: 'createMarket' as const, args: createArgs(r) }))
        const hash = await wallet.writeBatch(createCalls)
        await readIds(hash, chosen)
        chosen.forEach((r) => setState(r.asset.id, 'created'))
        onCreated(ids.get(chosen[0].asset.id) ?? null)
        if (seedTotal > 0n) {
          chosen.forEach((r) => setState(r.asset.id, 'seeding'))
          const seedCalls: ContractCall[] = [approveCall, ...chosen.flatMap((r) => (ids.has(r.asset.id) ? betCalls(ids.get(r.asset.id) as number) : []))]
          const h = await wallet.writeBatch(seedCalls)
          await client.waitForTransactionReceipt({ hash: h })
        }
        chosen.forEach((r) => setState(r.asset.id, 'done'))
      } else {
        for (const r of chosen) {
          setState(r.asset.id, 'creating')
          const hash = await wallet.write({ address: marketAddress, ...market, functionName: 'createMarket', args: createArgs(r) })
          await readIds(hash, [r])
          setState(r.asset.id, 'created')
          onCreated(ids.get(r.asset.id) ?? null)
        }
        if (seedTotal > 0n) {
          const approveHash = await wallet.write(approveCall)
          await client.waitForTransactionReceipt({ hash: approveHash })
          for (const r of chosen) {
            const id = ids.get(r.asset.id)
            if (id === undefined) continue
            setState(r.asset.id, 'seeding')
            for (const call of betCalls(id)) {
              const h = await wallet.write(call)
              await client.waitForTransactionReceipt({ hash: h })
            }
            setState(r.asset.id, 'done')
          }
        } else {
          chosen.forEach((r) => setState(r.asset.id, 'done'))
        }
      }
      toast.success(t('{done} of {total} markets created', { done: ids.size, total: chosen.length }))
      onCreated(null)
      onClose()
    } catch (error) {
      const text = parseTxError(error)
      if (text) toast.error(text)
      if (ids.size > 0) toast.info(t('{done} of {total} markets created', { done: ids.size, total: chosen.length }))
      onCreated(null)
      setStates((prev) => Object.fromEntries(Object.entries(prev).map(([k, v]) => [k, v === 'creating' || v === 'seeding' ? 'failed' : v])))
      setRunning(false)
      onBusy(false)
    }
  }

  const label = rows.some((r) => r.built === undefined)
    ? t('Loading the source data...')
    : chosen.length === 0
      ? t('The source data is not available yet. We check again every minute.')
      : insufficient
        ? t('Seed is higher than your USDC balance')
        : running
          ? t('Working...')
          : t('Create {n} markets', { n: chosen.length })

  const disabled = running || chosen.length === 0 || insufficient || rows.some((r) => r.built === undefined)

  return (
      <div className="space-y-4">
        <p className="text-sm" style={{ color: 'var(--muted)' }}>
          {t('Each market asks if the price will close higher than the previous 00:00 UTC close. That close is written in the title.')}
        </p>

        <ul className="space-y-2">
          {rows.map((r) => (
            <li key={r.asset.id}>
              <label
                className="glass-inner flex min-h-14 cursor-pointer items-start gap-3 rounded-2xl px-4 py-3 text-sm"
                style={{ opacity: r.built === null ? 0.5 : 1 }}
              >
                <input
                  type="checkbox"
                  className="mt-1 size-4 shrink-0 accent-[var(--accent)]"
                  checked={r.selected && !!r.built}
                  disabled={running || !r.built || !!r.existing}
                  onChange={(e) => setUnselected((prev) => { const next = new Set(prev); if (e.target.checked) next.delete(r.asset.id); else next.add(r.asset.id); return next })}
                />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold" style={{ color: 'var(--ink)' }}>
                    {r.built === undefined
                      ? r.asset.label
                      : r.built
                        ? r.built.title
                        : isEquity(r.asset)
                          ? `${r.asset.label}: ${t('Type the previous close (USD)')}`
                          : t('Could not read the reference price. Try again in a moment.')}
                  </span>
                  {r.existing && (
                    <span className="mt-1 block text-xs font-semibold" style={{ color: 'var(--danger)' }}>
                      {t('This market already exists (Market #{id})', { id: r.existing.id + 1 })}
                    </span>
                  )}
                  <span className="mt-1 block text-xs font-medium tabular-nums" style={{ color: 'var(--subtle)' }}>
                    {t('Result time: {time}. Betting closes: {close}.', {
                      time: fmtDate.format(new Date(wins[r.asset.id].end * 1000)),
                      close: fmtDate.format(new Date(wins[r.asset.id].closeTime * 1000)),
                    })}
                  </span>
                  {isEquity(r.asset) && (
                    <span className="mt-2 block">
                      <input
                        value={stockRefs[r.asset.id] ?? ''}
                        inputMode="decimal"
                        placeholder={t('Previous close (USD)')}
                        aria-label={t('Previous close (USD)')}
                        onClick={(e) => e.preventDefault()}
                        onChange={(e) => setStockRefs((prev) => ({ ...prev, [r.asset.id]: e.target.value.replace(/[^0-9.,]/g, '') }))}
                        className="glass-inner w-40 rounded-xl px-3 py-2 text-sm tabular-nums outline-none"
                        style={{ color: 'var(--ink)' }}
                      />
                      <span className="mt-1 block text-xs" style={{ color: 'var(--subtle)' }}>
                        {t('No automatic price source for stocks. You set the result from the official Nasdaq close.')}
                      </span>
                    </span>
                  )}
                </span>
                <span className="shrink-0 pt-0.5" aria-hidden>
                  {r.built === undefined || r.state === 'creating' || r.state === 'seeding' ? (
                    <Loader2 className="size-4 animate-spin" style={{ color: 'var(--subtle)' }} />
                  ) : r.state === 'done' || r.state === 'created' ? (
                    <Check className="size-4" style={{ color: 'var(--success)' }} />
                  ) : r.state === 'failed' || r.built === null ? (
                    <TriangleAlert className="size-4" style={{ color: 'var(--danger)' }} />
                  ) : null}
                </span>
              </label>
            </li>
          ))}
        </ul>

        <div>
          <span className="mb-1.5 block text-xs font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
            {t('Seed per side (USDC)')}
          </span>
          <div className="flex flex-wrap gap-2">
            {SEEDS.map((s) => (
              <button
                key={s}
                type="button"
                disabled={running}
                onClick={() => setSeed(s)}
                aria-pressed={seed === s}
                className="glass-inner min-h-10 min-w-14 rounded-full px-4 text-sm font-semibold disabled:opacity-40"
                style={{
                  color: 'var(--ink)',
                  borderColor: seed === s ? 'var(--accent)' : undefined,
                  background: seed === s ? 'var(--surface-strong)' : undefined,
                }}
              >
                {s === '0' ? t('No seed') : s}
              </button>
            ))}
          </div>
          <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
            {seedTotal > 0n ? `${t('Total seed')}: ${formatUsdc(seedTotal)} USDC. ` : ''}
            {wallet.isPasskey
              ? t('Just {n} confirmations with your passkey.', { n: confirmations })
              : t('About {n} confirmations in your wallet.', { n: confirmations })}
          </p>
        </div>

        {wallet.isConnected ? (
          <button
            type="button"
            disabled={disabled}
            onClick={() => void run()}
            className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold disabled:opacity-40"
          >
            {running && <Loader2 className="size-4 animate-spin" />} {label}
          </button>
        ) : (
          <ConnectKitButton.Custom>
            {({ show }) => (
              <button type="button" onClick={show} className="btn-primary min-h-12 w-full rounded-2xl text-sm font-semibold">
                {t('Connect wallet')}
              </button>
            )}
          </ConnectKitButton.Custom>
        )}
        <p className="text-xs" style={{ color: 'var(--subtle)' }}>
          {t('Each market ends at the Result time, and betting closes 2 hours before it.')}
        </p>
      </div>
  )
}
