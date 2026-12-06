import { ExternalLink, Flag, Loader2, ShieldCheck } from 'lucide-react'
import { localeTag, useI18n, type Lang } from '@/lib/i18n'
import { evidenceLinks, useEvidence, type EvidenceData } from '@/lib/evidence'
import { formatCompactUsd, formatUsdPrice } from '@/lib/marketData'

interface EvidencePanelProps {
  description: string
  /** True once the result time has passed. */
  ready: boolean
  /** What the contract says, so the page can show whether it matches the source. */
  onchain: { proposedOrFinal: boolean; yesWins: boolean }
}

const VERIFIED_OUTCOME: Record<Lang, { yes: string; no: string }> = {
  en: { yes: 'Verified outcome: YES.', no: 'Verified outcome: NO.' },
  pt: { yes: 'Resultado confirmado pelos dados: SIM.', no: 'Resultado confirmado pelos dados: NÃO.' },
  es: { yes: 'Resultado confirmado por los datos: SÍ.', no: 'Resultado confirmado por los datos: NO.' },
  fr: { yes: 'Résultat confirmé par les données : OUI.', no: 'Résultat confirmé par les données : NON.' },
  it: { yes: 'Risultato confermato dai dati: SÌ.', no: 'Risultato confermato dai dati: NO.' },
  el: { yes: 'Επιβεβαιωμένο αποτέλεσμα από τα δεδομένα: ΝΑΙ.', no: 'Επιβεβαιωμένο αποτέλεσμα από τα δεδομένα: ΟΧΙ.' },
  tr: { yes: 'Verilerle doğrulanan sonuç: EVET.', no: 'Verilerle doğrulanan sonuç: HAYIR.' },
  ar: { yes: 'النتيجة المؤكدة من البيانات: نعم.', no: 'النتيجة المؤكدة من البيانات: لا.' },
  ur: { yes: 'ڈیٹا سے تصدیق شدہ نتیجہ: ہاں۔', no: 'ڈیٹا سے تصدیق شدہ نتیجہ: نہیں۔' },
  sw: { yes: 'Matokeo yaliyothibitishwa na data: NDIYO.', no: 'Matokeo yaliyothibitishwa na data: HAPANA.' },
  zh: { yes: '数据确认结果：是 (YES)。', no: '数据确认结果：否 (NO)。' },
  ko: { yes: '데이터로 확인된 결과: 예 (YES).', no: '데이터로 확인된 결과: 아니요 (NO).' },
  hi: { yes: 'डेटा द्वारा पुष्टि किया गया परिणाम: हाँ।', no: 'डेटा द्वारा पुष्टि किया गया परिणाम: नहीं।' },
  bn: { yes: 'তথ্য দ্বারা নিশ্চিত ফলাফল: হ্যাঁ।', no: 'তথ্য দ্বারা নিশ্চিত ফলাফল: না।' },
  vi: { yes: 'Kết quả được xác nhận từ dữ liệu: CÓ.', no: 'Kết quả được xác nhận từ dữ liệu: KHÔNG.' },
}

function priceText(value: number, quote: string): string {
  return quote === 'USD' ? formatUsdPrice(value) : `${value.toFixed(6)} ${quote}`
}

/**
 * Shows, for everyone, the numbers the result is based on, with links to the public source so anybody can check
 * that what the page shows is what really happened.
 */
export function EvidencePanel({ description, ready, onchain }: EvidencePanelProps) {
  const { t, lang } = useI18n()
  const { rule, data, isLoading } = useEvidence(description, ready)
  if (!rule || !ready) return null

  const outcomeCopy = VERIFIED_OUTCOME[lang] ?? VERIFIED_OUTCOME.en
  const day = (unix: number) =>
    new Intl.DateTimeFormat(localeTag(lang), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(unix * 1000))
  const links = evidenceLinks(rule)

  const lines = (d: EvidenceData): string[] => {
    if (d.kind === 'price') {
      const change = ((d.end - d.start) / d.start) * 100
      return [
        t('Price at the start ({date}): {value}', { date: day(d.startDay), value: priceText(d.start, d.quote) }),
        t('Price at the end ({date}): {value}', { date: day(d.endDay), value: priceText(d.end, d.quote) }),
        t('Change: {value}%', { value: change.toFixed(2) }),
      ]
    }
    if (d.kind === 'price-level') {
      return [
        t('Price at the end ({date}): {value}', { date: day(d.day), value: priceText(d.value, 'USD') }),
        t('Limit in the market: {value}', { value: formatUsdPrice(d.level) }),
      ]
    }
    return [
      d.kind === 'arc-tvl'
        ? t('Arc TVL at that time: {value}', { value: formatCompactUsd(d.value) })
        : t('Stablecoins on Arc at that time: {value}', { value: formatCompactUsd(d.value) }),
      t('Limit in the market: {value}', { value: formatCompactUsd(d.threshold) }),
    ]
  }

  const source = rule.kind === 'price' || rule.kind === 'price-level' ? 'CoinGecko' : 'DefiLlama'

  return (
    <div className="glass-inner mt-3 rounded-2xl p-4 text-sm" aria-live="polite">
      <p className="flex items-center gap-2 font-semibold" style={{ color: 'var(--ink)' }}>
        <ShieldCheck className="size-4 shrink-0" style={{ color: 'var(--accent)' }} />
        {t('Result evidence')} <span className="text-xs font-normal" style={{ color: 'var(--subtle)' }}>· {source}</span>
      </p>

      {isLoading && (
        <p className="mt-2 flex items-center gap-2 text-xs" style={{ color: 'var(--subtle)' }}>
          <Loader2 className="size-3.5 animate-spin" /> {t('Loading the source data...')}
        </p>
      )}

      {!isLoading && !data && (
        <p className="mt-2 text-xs" style={{ color: 'var(--subtle)' }}>
          {t('The source data is not available yet. We check again every minute.')}
        </p>
      )}

      {data && (
        <div className="mt-2 space-y-1 tabular-nums">
          {lines(data).map((line) => (
            <p key={line} style={{ color: 'var(--muted)' }}>
              {line}
            </p>
          ))}
          <p className="font-bold" style={{ color: data.yesWins ? 'var(--success)' : 'var(--danger)' }}>
            {data.yesWins ? outcomeCopy.yes : outcomeCopy.no}
          </p>
          {onchain.proposedOrFinal && (
            <p className="text-xs font-semibold" style={{ color: data.yesWins === onchain.yesWins ? 'var(--success)' : 'var(--danger)' }}>
              {t('Onchain result: {side}', { side: onchain.yesWins ? t('YES') : t('NO') })}{' · '}
              {data.yesWins === onchain.yesWins
                ? t('Matches the onchain result.')
                : t('Warning: the onchain result differs from the source data.')}
            </p>
          )}
        </div>
      )}

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
        {links.map((link) => (
          <a
            key={link.url}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-8 items-center gap-1 text-xs font-bold underline"
            style={{ color: 'var(--accent)' }}
          >
            {link.key === 'coingecko'
              ? t('Verify on CoinGecko')
              : link.key === 'defillama'
                ? t('Verify on DefiLlama')
                : t('Raw data')}
            <ExternalLink className="size-3" />
          </a>
        ))}
      </div>
    </div>
  )
}

/**
 * Footer note of a market card: the value the market closed at, in one line, with the source and the time it was read.
 * It reads the same data as the evidence panel (one request is shared), so it never shows a different number.
 */
export function ClosingNote({ description, ready }: { description: string; ready: boolean }) {
  const { t, lang } = useI18n()
  const { rule, data, isLoading } = useEvidence(description, ready)
  if (!rule || !ready) return null

  const day = (unix: number) =>
    new Intl.DateTimeFormat(localeTag(lang), { dateStyle: 'medium', timeZone: 'UTC' }).format(new Date(unix * 1000))

  let text: string
  if (data) {
    const value =
      data.kind === 'price'
        ? `${data.base}/${data.quote} ${priceText(data.end, data.quote)}`
        : data.kind === 'price-level'
          ? `${data.base}/USD ${priceText(data.value, 'USD')}`
          : `${data.kind === 'arc-tvl' ? t('Arc TVL') : t('Arc stablecoins')} ${formatCompactUsd(data.value)}`
    const when = data.kind === 'price' ? data.endDay : data.day
    text = t('Closing value: {value}. Source: {source}, 00:00 UTC on {date}.', {
      value,
      source: rule.kind === 'price' || rule.kind === 'price-level' ? 'CoinGecko' : 'DefiLlama',
      date: day(when),
    })
  } else {
    text = isLoading ? t('Loading the source data...') : t('The source data is not available yet. We check again every minute.')
  }

  return (
    <footer className="mt-4 flex items-start gap-2 border-t pt-3 text-xs font-medium" style={{ borderColor: 'var(--border)', color: 'var(--ink-2)' }}>
      <Flag className="mt-0.5 size-3.5 shrink-0" style={{ color: 'var(--accent)' }} />
      <span>{text}</span>
    </footer>
  )
}
