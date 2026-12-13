import { useRef, useState, type MouseEvent } from 'react'
import { evidenceText, parseRule } from '@/lib/marketData'
import { toast } from 'sonner'
import { Check, Clock, Eye, EyeOff, Info, Loader2, Lock, Share2, Timer, Users } from 'lucide-react'
import { buildShareLink } from '@/lib/share'
import { MARKET_NOTES } from '@/lib/marketNotes'
import { displayDescription, displayTitle } from '@/lib/questionText'
import { formatUtcLocal } from '@/lib/timeFormat'
import { LiveGauge } from './LiveGauge'
import { SimulateBet } from './SimulateBet'
import { useWallet } from '@/lib/wallet'
import { formatUsdc } from '@/onchain-money'
import { useTx } from '@/hooks/useTx'
import { T, useI18n } from '@/lib/i18n'
import {
  CATEGORY_LABELS,
  RESOLUTION_WINDOW_SECONDS,
  autoResolveCountdown,
  formatClock,
  formatCountdown,
  formatMinSec,
  getPhase,
  getStatus,
  marketFor,
  parseQuestion,
  shortAddress,
  userResult,
  type MarketPhase,
  type MarketView,
  evenReasonOf,
} from '@/lib/market'
import { OddsBlock } from './OddsBlock'
import type { MarketRoles } from '@/hooks/useMarkets'
import { SourceNote } from './SourceNote'
import { ResolveHelper } from './ResolveHelper'
import { ClosingNote, EvidencePanel } from './EvidencePanel'
import { OutcomeChip } from './OutcomeChip'
import { outcomeOf } from '@/lib/outcome'
import { tieNote } from '@/lib/evidenceLines'
import { ResultBanner } from './ResultBanner'
import { CreatorLiquidity } from './CreatorLiquidity'
import { ProofButton } from './ProofButton'
import type { CreatorStake } from '@/hooks/useBetEvents'
import { useEvidence } from '@/lib/evidence'

interface MarketCardProps {
  data: MarketView
  now: number
  roles?: MarketRoles
  bettors?: number
  /** What the market creator has put on each side (their opening liquidity). */
  creatorStake?: CreatorStake
  highlight?: boolean
  admin?: { hidden: boolean; hasBets: boolean; busy: boolean; onToggle: () => void }
  /** The admin flagged this market: the result is being checked. It stays visible because it has bets. */
  review?: boolean
  onBet: (m: MarketView, isYes: boolean) => void
  onChanged: () => void
  /** Opens the Proofs tab on this market. Offered once betting has closed. */
  onProof?: (m: MarketView) => void
}

const PHASE_STYLE: Record<MarketPhase, { label: string; color: string }> = {
  open: { label: T('Betting open'), color: 'var(--success)' },
  closed: { label: T('Betting closed'), color: 'var(--accent)' },
  resolving: { label: T('Resolving...'), color: 'var(--accent)' },
  resolved: { label: T('Resolved'), color: 'var(--ink-2)' },
  refund: { label: T('Refund available'), color: 'var(--accent)' },
}

export function MarketCard({ data, now, roles, bettors, creatorStake, highlight, admin, review, onBet, onChanged, onProof }: MarketCardProps) {
  const { t, lang } = useI18n()
  const { address } = useWallet()
  const cardRef = useRef<HTMLElement>(null)
  const [spotPos, setSpotPos] = useState({ x: 0, y: 0 })
  const [spotOpacity, setSpotOpacity] = useState(0)
  const status = getStatus(data, now)
  const phase = getPhase(data, now)
  const result = userResult(data, now)
  const resolveLeft = autoResolveCountdown(data, now)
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
  // Creators and resolvers can set a result by hand only after the automatic 2 minute window has passed.
  const resultReady = resolveLeft === 0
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
  const parsedRule = parseRule(ruleText)
  const tieText = tieNote(parsedRule, t)
  const evidence = useEvidence(ruleText, evidenceReady && status !== 'resolved' && status !== 'refund')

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
    if (resultTime !== null && now < resultTime) {
      timeLabel = t('Waiting for the result in {time}', { time: formatCountdown(resultTime - now) })
    } else if (resolveLeft > 0) {
      timeLabel = t('Recording the result in {time}', { time: formatMinSec(resolveLeft) })
      timeColor = 'var(--accent)'
    } else {
      timeLabel = t('Checking the official source. Refunds open in {time} if no result is recorded.', { time: formatCountdown(Math.max(0, deadline - now)) })
      timeColor = 'var(--accent)'
    }
  } else if (status === 'proposed' || status === 'resolved') {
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
      style={{
        ...(status === 'open' ? { borderColor: 'var(--border-strong)' } : {}),
        // A soft tint when you bet here: green for a win, red for a loss. Never a strong fill.
        ...(result?.kind === 'won'
          ? { borderColor: 'var(--success-border)', backgroundImage: 'linear-gradient(var(--success-bg), var(--success-bg))' }
          : result?.kind === 'lost'
            ? { borderColor: 'var(--danger-border)', backgroundImage: 'linear-gradient(var(--danger-bg), var(--danger-bg))' }
            : {}),
        ...(highlight ? { borderColor: 'var(--accent)', boxShadow: '0 0 0 3px var(--surface-strong)' } : {}),
      }}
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
            <span className="inline-flex items-center gap-1.5 uppercase tracking-[0.08em]" style={{ color: PHASE_STYLE[phase].color }}>
              <span
                className={`inline-block size-2 rounded-full ${phase === 'resolving' ? 'animate-pulse' : ''}`}
                style={{ background: PHASE_STYLE[phase].color }}
              />
              {t(PHASE_STYLE[phase].label)}
              {phase === 'resolving' && resolveLeft > 0 && <span className="tabular-nums">{formatMinSec(resolveLeft)}</span>}
            </span>
            {result && result.kind !== 'even' && (
              <OutcomeChip outcome={result.kind === 'won' ? 'won' : result.kind === 'lost' ? 'lost' : 'refunded'} />
            )}
            {admin?.hidden && (
              <span className="rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ border: '1px dashed var(--border-strong)', color: 'var(--subtle)' }}>
                {t('Hidden')}
              </span>
            )}
            {review && (
              <span className="rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em]" style={{ background: 'var(--danger-bg)', border: '1px solid var(--danger-border)', color: 'var(--danger)' }}>
                {t('Result under review')}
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
                {admin.hidden ? (admin.hasBets ? t('Remove flag') : t('Unhide')) : admin.hasBets ? t('Flag for review') : t('Hide')}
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
          {displayTitle(meta.title, resultTime, lang)}
        </h3>
        {meta.description && (
          <p className="mt-1.5 line-clamp-2 text-pretty text-sm leading-relaxed" style={{ color: 'var(--muted)' }} title={meta.description}>
            {displayDescription(meta.description, resultTime, lang)}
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
        {meta.fredSource && <SourceNote kind="fred" />}
        {meta.ladderSource && <SourceNote kind="ladder" />}
        <p className="mt-1.5 text-xs" style={{ color: 'var(--subtle)' }}>
          {tieText}
        </p>
        <p className="mt-1.5 text-xs" style={{ color: 'var(--subtle)' }}>
          {t('Market #{id} by', { id: data.id + 1 })} <span className="mono">{shortAddress(data.creator)}</span>
          {data.version === 1 && <span className="mono"> · v1</span>}
        </p>
        {result && (
          <div className="mt-4">
            <ResultBanner kind={result.kind} net={result.net} final={result.final} finalizesAt={data.finalizesAt} now={now} evenReason={evenReasonOf(data, address)} />
          </div>
        )}
        <div className="mt-4 flex items-center justify-between gap-3 border-t pt-3.5" style={{ borderColor: 'var(--border)' }}>
          <span className="flex items-center gap-2 text-sm font-semibold tabular-nums sm:text-base" style={{ color: timeColor }}>
            <Clock className="size-4 shrink-0" />
            {timeLabel}
          </span>
          <span className="hidden text-xs tabular-nums sm:block" style={{ color: 'var(--subtle)' }}>
            {formatUtcLocal(data.closeTime, lang)}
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
                            {formatUtcLocal(resultTime, lang)}
            </span>
          </div>
        ) : resultTime !== null ? (
          <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
            {t('Result time: {date}', { date: formatUtcLocal(resultTime, lang) })}
          </p>
        ) : null}

        {(status === 'open' || status === 'awaiting') && <LiveGauge description={ruleText} />}

        {status !== 'open' && onProof && (
          <div className="mt-4">
            <ProofButton onClick={() => onProof(data)} />
          </div>
        )}

        <div className="mt-5">
          <OddsBlock totalYes={data.totalYes} totalNo={data.totalNo} />
          {creatorStake && <CreatorLiquidity stake={creatorStake} />}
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
              {t('The result is recorded automatically 2 minutes after the result time. You can set it by hand after that if needed.')}
            </p>
          )}

          {status === 'awaiting' && !canResolve && !(isResolver && !resultReady) && (
            <p className="text-xs" style={{ color: 'var(--subtle)' }}>
              {t('The result is recorded automatically 2 minutes after the result time, from the official source. If it cannot be read, everyone can take a refund after 3 days.')}
            </p>
          )}

          {status === 'proposed' && !result && (
            <p className="text-xs" style={{ color: 'var(--subtle)' }}>
              {t('Result recorded. It can still be corrected for {time}. Payouts open when it is final.', {
                time: formatCountdown(Math.max(0, data.finalizesAt - now)),
              })}
            </p>
          )}

          {!canClaim && result?.kind === 'won' && (
            <button
              disabled
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl text-sm font-bold opacity-80"
              style={{ background: 'var(--success-bg)', color: 'var(--success)', border: '1px solid var(--success-border)' }}
            >
              {data.claimed ? <Check className="size-4" /> : <Lock className="size-4" />}
              {data.claimed ? t('Claimed') : t('Claim opens in {time}', { time: formatCountdown(Math.max(0, data.finalizesAt - now)) })}
            </button>
          )}

          {canClaim && (
            <button
              disabled={claimBusy}
              onClick={claim}
              className="btn-primary flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl text-base font-bold shadow-lg transition-all active:scale-[0.99] disabled:opacity-40"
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
