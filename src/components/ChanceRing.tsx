import { useT } from '@/lib/i18n'

/** The chance of YES as a ring, read from the real pools. Empty (a dash) while nobody has bet. */
export function ChanceRing({ percent, size = 44, label = true }: { percent: number | null; size?: number; label?: boolean }) {
  const t = useT()
  const stroke = Math.max(3, Math.round(size / 11))
  const r = (size - stroke) / 2
  const c = 2 * Math.PI * r
  const value = percent === null ? 0 : Math.min(100, Math.max(0, percent))
  const color = percent === null ? 'var(--subtle)' : percent >= 50 ? 'var(--success)' : '#d99a1b'
  return (
    <div className="flex shrink-0 flex-col items-center gap-0.5" role="img" aria-label={`${t('Chance')}: ${percent === null ? '-' : `${Math.round(value)}%`}`}>
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden="true">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="var(--border-strong)" strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${(c * value) / 100} ${c}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
        />
        <text x="50%" y="50%" dominantBaseline="central" textAnchor="middle" fontSize={size * 0.26} fontWeight={700} fill="var(--ink)" className="tabular-nums">
          {percent === null ? '-' : `${Math.round(value)}%`}
        </text>
      </svg>
      {label && (
        <span className="text-[10px] font-semibold uppercase tracking-[0.08em]" style={{ color: 'var(--subtle)' }}>
          {t('Chance')}
        </span>
      )}
    </div>
  )
}
