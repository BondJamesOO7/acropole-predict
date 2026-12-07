import { useEffect, useRef, useState, type MouseEvent } from 'react'
import { evidenceText } from '@/lib/marketData'
import { toast } from 'sonner'
import { Clock, Eye, EyeOff, Info, Loader2, Share2, Timer, Users } from 'lucide-react'
import { buildShareLink } from '@/lib/share'
import { MARKET_NOTES } from '@/lib/marketNotes'
import { localizeDescription, localizeTitle } from '@/lib/questionText'
import { LiveGauge } from './LiveGauge'
import { SimulateBet } from './SimulateBet'
import { useWallet } from '@/lib/wallet'
import { formatUsdc } from '@/onchain-money'
import { useTx } from '@/hooks/useTx'
import { T, localeTag, useI18n } from '@/lib/i18n'
import {
  CATEGORY_LABELS,
  RESOLUTION_WINDOW_SECONDS,
  formatClock,
  formatCountdown,
  getStatus,
  marketFor,
  parseQuestion,
  shortAddress,
  type MarketStatus,
  type MarketView,
} from '@/lib/market'
import { OddsBlock } from './OddsBlock'
import type { MarketRoles } from '@/hooks/useMarkets'
import { SourceNote } from './SourceNote'
import { ResolveHelper } from './ResolveHelper'
import { ClosingNote, EvidencePanel } from './EvidencePanel'
import { OutcomeChip, outcomeOf } from './OutcomeChip'
import { useEvidence } from '@/lib/evidence'

interface MarketCardProps {
  data: MarketView
  now: number
  roles?: MarketRoles
  bettors?: number
  highlight?: boolean
  admin?: { hidden: boolean; busy: boolean; onToggle: () => void }
  onBet: (m: MarketView, isYes: boolean) => void
  onChanged: () => void
}

const STATUS_STYLE: Record<MarketStatus, { label: string; color: string }> = {
  open: { label: T('Open'), color: 'var(--success)' },
  awaiting: { label: T('Awaiting resolution'), color: 'var(--accent)' },
  proposed: { label: T('Result proposed'), color: 'var(--accent)' },
  resolved: { label: T('Settled'), color: 'var(--subtle)' },
  refund: { label: T('Refund available'), color: 'var(--accent)' },
}

const autoResolveAttempted = new Set<string>()

export function MarketCard({ data, now, roles, bettors, highlight, admin, onBet, onChanged }: MarketCardProps) {
  const { t, lang } = useI18n()
  const dateFormat = new Intl.DateTimeFormat(localeTag(lang), { dateStyle: 'medium', timeStyle: 'short' })
  const { address } = useWallet()
  const cardRef = useRef<HTMLElement>(null)
  const [spotPos, setSpotPos] = useState({ x: 0, y: 0 })
  const [spotOpacity, setSpotOpacity] = useState(0)
  const [autoSettling, setAutoSettling] = useState(false)
  const status = getStatus(data, now)
  const meta = parseQuestion(data.question)
  const resultTime = data.resultTime ?? meta.resultTime
  const deadline = (data.resultTime ?? data.closeTime) + RESOLUTION_WINDOW_SECONDS
  const secondsLeft = data.closeTime - now

  const handleMouseMove = (e: MouseEvent<HTMLElement>) => {
    if (!cardRef.current) return
    const rect = cardRef.current.getBoundingClientRect()
    setSpotPos({ x: e.clientX - rect.left, y: e.clientY - rect.top })
  }

  const me = address?.toLowerCase()
  const resultReady = resultTime === null || now >= resultTime
  const isOwner = !!me && me === roles?.owner?.toLowerCase()
  const isResolver =
    !!me && (me === data.creator.toLowerCase() || isOwner || (data.version === 2 && me === roles?.resolver?.toLowerCase()))
  const canResolve = status === 'awaiting' && isResolver && resultReady
  const canCorrect = status === 'proposed' && isOwner

  const resolveTx = useTx(() => {
    toast.success(t('Result saved'))
    onChanged()
  })
  const claimTx = useTx(() => {
    toast.success(t('USDC sent to your wallet'))
    onChanged()
  })

  const resolve = (yesWins: boolean) => {
    const contract = marketFor(data.version)
    if (!contract.address) return
    void resolveTx.send({
      ...contract,
      functionName: status === 'proposed' ? 'overrideResult' : 'resolve',
      args: [BigInt(data.id), yesWins],
    })
  }
  const claim = () => {
    const contract = marketFor(data.version)
    if (!contract.address) return
    void claimTx.send({
      ...contract,
      functionName: 'claim',
      args: [BigInt(data.id)],
    })
  }
  const hasPosition = data.yesStake > 0n || data.noStake > 0n
  const evidenceReady = now >= (resultTime ?? data.closeTime) && status !== 'open'
  const ruleText = evidenceText(meta.title, meta.description, data.resultTime ?? meta.resultTime, data.closeTime)
  const evidence = useEvidence(ruleText, evidenceReady && status !== 'resolved' && status !== 'refund')

  useEffect(() => {
    if (status !== 'awaiting' || !resultReady || !evidence.data) return
    const key = `${data.version}-${data.id}`
    if (autoResolveAttempted.has(key)) return
    autoResolveAttempted.add(key)
    setAutoSettling(true)

    fetch('/api/auto-resolve', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: data.version, marketId: data.id }),
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { ok?: boolean; settled?: Array<{ id: number }> } | null) => {
        if (json?.ok && Array.isArray(json.settled) && json.settled.length > 0) {
          onChanged()
        }
      })
      .catch(() => {})
      .finally(() => {
        setAutoSettling(false)
      })
  }, [status, resultReady, evidence.data, data.version, data.id, onChanged])
  const yesOutcome =
    hasPosition && data.yesStake > 0n
      ? outcomeOf({ status, isYes: true, yesWins: data.yesWins, sourceYesWins: evidence.data?.yesWins })
      : null
  const noOutcome =
    hasPosition && data.noStake > 0n
      ? outcomeOf({ status, isYes: false, yesWins: data.yesWins, sourceYesWins: evidence.data?.yesWins })
      : null
  const resolveBusy = resolveTx.isPending || resolveTx.isConfirming
  const claimBusy = claimTx.isPending || claimTx.isConfirming
  const canClaim = data.payout > 0n && !data.claimed
  const urgent = status === 'open' && secondsLeft < 3600

  let timeLabel: string
  let timeColor = 'var(--ink)'
  if (status === 'open') {
    timeLabel = t('Betting ends in {time}', { time: formatCountdown(secondsLeft) })
    if (urgent) timeColor = 'var(--danger)'
  } else if (status === 'awaiting') {
    timeLabel =
      resultTime !== null && now < resultTime
        ? t('Waiting for the result in {time}', { time: formatCountdown(resultTime - now) })
        : t('Result due, refund in {time}', { time: formatCountdown(deadline - now) })
  } else if (status === 'proposed') {
    timeLabel = t('Proposed result: {side}. It becomes final in {time}.', {
      side: data.yesWins ? t('YES') : t('NO'),
      time: formatCountdown(Math.max(0, data.finalizesAt - now)),
    })
    timeColor = 'var(--accent)'
  } else if (status === 'resolved') {
    timeLabel = data.yesWins ? t('Result: YES won') : t('Result: NO won')
    timeColor = data.yesWins ? 'var(--success)' : 'var(--danger)'
  } else {
    timeLabel = t('Refund available')
  }

  const share = async () => {
    try {
      const url = await buildShareLink(`/?market=${data.uid}`)
      await navigator.clipboard.writeText(url)
      toast.success(t('Link copied'))
    } catch {
      toast.error(t('Could not copy. Select the address and copy it manually.'))
    }
  }

  return (
    <article
      id={`market-${data.uid}`}
      ref={cardRef}
      onMouseMove={handleMouseMove}
      onMouseEnter={() => setSpotOpacity(1)}
      onMouseLeave={() => setSpotOpacity(0)}
      className="glass group relative overflow-hidden rounded-3xl p-5 card-lift transition-all duration-300 sm:p-6"
      style={
        highlight
          ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 3px var(--surface-strong)' }
          : status === 'open'
            ? { borderColor: 'var(--border-strong)' }
            : undefined
      }
    >
      <div
        className="pointer-events-none absolute -inset-px rounded-3xl transition-opacity duration-300"
        style={{
          opacity: spotOpacity,
          background: `radial-gradient(540px circle at ${spotPos.x}px ${spotPos.y}px, rgba(59, 130, 246, 0.12), transparent 45%)`,
        }}
      />

      <div className="relative z-10">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-semibold">
            <span
              className="rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]"
              style={{ background: 'var(--surface-strong)', color: 'var(--ink-2)' }}
            >
              {t(CATEGORY_LABELS[meta.category])}
            </span>
            <span className="inline-flex items-center gap-1.5 uppercase tracking-[0.08em]" style={{ color: STATUS_STYLE[status].color }}>
              <span className="inline-block size-2 rounded-full" style={{ background: STATUS_STYLE[status].color }} />
              {t(STATUS_STYLE[status].label)}
            </span>
            {admin?.hidden && (
              <span className="rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ border: '1px dashed var(--border-strong)', color: 'var(--subtle)' }}>
                {t('Hidden')}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            <span className="flex items-center gap-1.5 text-xs font-bold tabular-nums" style={{ color: 'var(--ink-2)' }}>
              <Users className="size-3.5" />
              {bettors === undefined ? '-' : bettors === 1 ? t('1 bettor') : t('{n} bettors', { n: bettors })}
            </span>
            {admin && (
              <button
                onClick={admin.onToggle}
                disabled={admin.busy}
                className="inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors hover:bg-[var(--hover)] disabled:opacity-50"
                style={{ background: 'var(--surface-strong)', color: 'var(--ink-2)' }}
              >
                {admin.hidden ? <Eye className="size-3.5" /> : <EyeOff className="size-3.5" />}
                {admin.hidden ? t('Unhide') : t('Hide')}
              </button>
            )}
            <button
              onClick={() => void share()}
              className="inline-flex min-h-8 items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition-colors hover:bg-[var(--hover)]"
              style={{ background: 'var(--surface-strong)', color: 'var(--ink-2)' }}
            >
              <Share2 className="size-3.5" /> {t('Share')}
            </button>
          </div>
        </div>
        <h3 className="display mt-4 text-balance text-2xl font-bold leading-[1.3] tracking-tight" style={{ color: 'var(--ink)' }} title={meta.title}>
          {localizeTitle(meta.title, lang)}
        </h3>
        {meta.description && (
          <p className="mt-1.5 line-clamp-2 text-pretty text-sm leading-relaxed" style={{ color: 'var(--muted)' }} title={meta.description}>
            {localizeDescription(meta.description, lang)}
          </p>
        )}
        {MARKET_NOTES[data.uid] && (
          <p className="mt-2 flex items-start gap-1.5 rounded-xl px-3 py-2 text-xs leading-snug" style={{ border: '1px solid var(--border)', color: 'var(--ink-2)' }}>
            <Info className="mt-0.5 size-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
            {t(MARKET_NOTES[data.uid])}
          </p>
        )}
        {meta.coinGeckoSource && <SourceNote />}
        {meta.defiLlamaSource && <SourceNote kind="defillama" />}
        {meta.nasdaqSource && <SourceNote kind="nasdaq" />}
        <p className="mt-1.5 text-xs" style={{ color: 'var(--subtle)' }}>
          {t('Market #{id} by', { id: data.id + 1 })} <span className="mono">{shortAddress(data.creator)}</span>
          {data.version === 1 && <span className="mono"> · v1</span>}
        </p>
        <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3.5" style={{ borderColor: 'var(--border)' }}>
          <span className="flex items-center gap-2 text-sm font-semibold tabular-nums sm:text-base" style={{ color: timeColor }}>
            <Clock className="size-4 shrink-0" />
            {timeLabel}
          </span>
          <span className="hidden text-xs tabular-nums sm:block" style={{ color: 'var(--subtle)' }}>
            {dateFormat.format(new Date(data.closeTime * 1000))}
          </span>
        </div>

        {resultTime !== null && (status === 'open' || status === 'awaiting') ? (
          <div className="mt-2 flex items-center justify-between gap-2 text-xs tabular-nums" style={{ color: 'var(--ink-2)' }}>
            <span className="flex items-center gap-1.5 font-semibold">
              <Timer className="size-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
              {now < resultTime
                ? t('Result in {time}', { time: formatClock(resultTime - now) })
                : t('Result time reached')}
            </span>
            <span style={{ color: 'var(--subtle)' }}>
              {resultTime % 86400 === 0 ? '00:00 UTC · ' : ''}
              {dateFormat.format(new Date(resultTime * 1000))}
            </span>
          </div>
        ) : resultTime !== null ? (
          <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
            {t('Result time: {date}', { date: dateFormat.format(new Date(resultTime * 1000)) })}
          </p>
        ) : null}

        {status === 'open' && <LiveGauge description={ruleText} />}

        <div className="mt-5">
          <OddsBlock totalYes={data.totalYes} totalNo={data.totalNo} />
        </div>

        {status === 'open' && <SimulateBet market={data} />}

        {status !== 'open' && (
          <EvidencePanel
            description={ruleText}
            ready={evidenceReady}
            onchain={{ proposedOrFinal: status === 'proposed' || status === 'resolved', yesWins: data.yesWins }}
          />
        )}

        {hasPosition && (
          <div className="mt-4 border-t pt-3 text-sm tabular-nums" style={{ borderColor: 'var(--border)' }}>
            <span style={{ color: 'var(--subtle)' }}>{t('Your bets:')} </span>
            {data.yesStake > 0n && (
              <span className="font-semibold" style={{ color: 'var(--success)' }}>
                {t('{amount} on YES', { amount: formatUsdc(data.yesStake) })}
                {yesOutcome && (
                  <>
                    {' '}
                    <OutcomeChip outcome={yesOutcome} />
                  </>
                )}
              </span>
            )}
            {data.yesStake > 0n && data.noStake > 0n && <span style={{ color: 'var(--subtle)' }}> · </span>}
            {data.noStake > 0n && (
              <span className="font-semibold" style={{ color: 'var(--danger)' }}>
                {t('{amount} on NO', { amount: formatUsdc(data.noStake) })}
                {noOutcome && (
                  <>
                    {' '}
                    <OutcomeChip outcome={noOutcome} />
                  </>
                )}
              </span>
            )}
            {data.claimed && <span style={{ color: 'var(--subtle)' }}> · {t('claimed')}</span>}
          </div>
        )}

        <div className="mt-5 space-y-2">
          {status === 'open' && (
            <div className="grid grid-cols-2 gap-3">
              <button
                onClick={() => onBet(data, true)}
                className="min-h-12 rounded-2xl text-sm font-bold transition-all duration-150 hover:brightness-110 active:scale-[0.98]"
                style={{ background: 'var(--success-bg)', color: 'var(--success)', border: '1px solid var(--success-border)' }}
              >
                {t('Bet YES')}
              </button>
              <button
                onClick={() => onBet(data, false)}
                className="min-h-12 rounded-2xl text-sm font-bold transition-all duration-150 hover:brightness-110 active:scale-[0.98]"
                style={{ background: 'var(--danger-bg)', color: 'var(--danger)', border: '1px solid var(--danger-border)' }}
              >
                {t('Bet NO')}
              </button>
            </div>
          )}

          {autoSettling && (
            <p className="flex items-center gap-2 text-xs font-semibold" style={{ color: 'var(--accent)' }}>
              <Loader2 className="size-3.5 animate-spin" />
              <span>{t('Verifying outcome on-chain...')}</span>
            </p>
          )}

          {canResolve && <ResolveHelper description={ruleText} />}

          {canResolve && (
            <div className="grid grid-cols-2 gap-3">
              <button
                disabled={resolveBusy}
                onClick={() => resolve(true)}
                className="btn-primary flex min-h-12 items-center justify-center gap-2 rounded-2xl text-sm font-semibold disabled:opacity-40"
              >
                {resolveBusy && <Loader2 className="size-4 animate-spin" />}
                {resolveTx.isPending ? t('Confirm in wallet...') : t('YES happened')}
              </button>
              <button
                disabled={resolveBusy}
                onClick={() => resolve(false)}
                className="min-h-12 rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)] disabled:opacity-40"
                style={{ background: 'var(--surface-strong)', color: 'var(--ink)' }}
              >
                {t('NO happened')}
              </button>
            </div>
          )}

          {canCorrect && (
            <div className="space-y-2">
              <ResolveHelper description={ruleText} />
              <div className="grid grid-cols-2 gap-3">
                <button
                  disabled={resolveBusy}
                  onClick={() => resolve(true)}
                  className="btn-primary flex min-h-12 items-center justify-center gap-2 rounded-2xl text-sm font-semibold disabled:opacity-40"
                >
                  {resolveBusy && <Loader2 className="size-4 animate-spin" />}
                  {t('Override: YES')}
                </button>
                <button
                  disabled={resolveBusy}
                  onClick={() => resolve(false)}
                  className="min-h-12 rounded-2xl text-sm font-semibold transition-colors hover:bg-[var(--hover)] disabled:opacity-40"
                  style={{ background: 'var(--surface-strong)', color: 'var(--ink)' }}
                >
                  {t('Override: NO')}
                </button>
              </div>
            </div>
          )}

          {status === 'awaiting' && isResolver && !resultReady && (
            <p className="text-xs" style={{ color: 'var(--subtle)' }}>
              {t('You can set the result once the result time has passed.')}
            </p>
          )}

          {status === 'awaiting' && !canResolve && !(isResolver && !resultReady) && (
            <p className="text-xs" style={{ color: 'var(--subtle)' }}>
              {t('The market creator has to set the result. If they do not, everyone can take a refund after 3 days.')}
            </p>
          )}

          {canClaim && (
            <button
              disabled={claimBusy}
              onClick={claim}
              className="btn-primary flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-semibold transition-all active:scale-[0.99] disabled:opacity-40"
            >
              {claimBusy && <Loader2 className="size-4 animate-spin" />}
              {claimTx.isPending
                ? t('Confirm in wallet...')
                : claimTx.isConfirming
                  ? t('Confirming...')
                  : data.refundable
                    ? t('Take refund {amount} USDC', { amount: formatUsdc(data.payout) })
                    : t('Claim {amount} USDC', { amount: formatUsdc(data.payout) })}
            </button>
          )}
        </div>

        <ClosingNote description={ruleText} ready={evidenceReady} />
      </div>
    </article>
  )
}
