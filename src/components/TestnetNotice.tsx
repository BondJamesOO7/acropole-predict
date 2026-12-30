import { FlaskConical } from 'lucide-react'
import { useT } from '@/lib/i18n'

/** Said first, on the welcome screen and on the home page: this is a test network and nothing here is real money. */
export function TestnetNotice({ compact = false }: { compact?: boolean }) {
  const t = useT()
  return (
    <div
      role="note"
      className={`flex items-start gap-3 rounded-2xl text-left ${compact ? 'px-4 py-2.5' : 'mb-4 px-4 py-3'}`}
      style={{ background: 'var(--surface-strong)', border: '1px solid var(--accent)', color: 'var(--ink)' }}
    >
      <FlaskConical className="mt-0.5 size-5 shrink-0" style={{ color: 'var(--accent)' }} aria-hidden="true" />
      <div className="min-w-0">
        <p className="text-sm font-bold">{t('Arc Testnet: test USDC only, no real money.')}</p>
        {!compact && (
          <p className="mt-0.5 text-xs leading-relaxed" style={{ color: 'var(--ink-2)' }}>
            {t('The Arc Testnet has no real value. Use a test wallet and never share a private key or recovery phrase.')}
          </p>
        )}
      </div>
    </div>
  )
}
