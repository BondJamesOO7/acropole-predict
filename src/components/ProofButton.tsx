import { ShieldCheck } from 'lucide-react'
import { useT } from '@/lib/i18n'

/** Opens the Proofs tab on exactly this market. Shown once betting has closed, when there is something to check. */
export function ProofButton({ onClick }: { onClick: () => void }) {
  const t = useT()
  return (
    <button
      type="button"
      onClick={onClick}
      className="inline-flex min-h-8 shrink-0 items-center gap-1 rounded-full px-3 text-xs font-bold"
      style={{ background: 'var(--surface-strong)', color: 'var(--accent)', border: '1px solid var(--border)' }}
    >
      <ShieldCheck className="size-3.5" aria-hidden="true" /> {t('Proof')}
    </button>
  )
}
