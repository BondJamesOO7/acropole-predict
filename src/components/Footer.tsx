import { useT } from '@/lib/i18n'
import { useState } from 'react'
import { Check, Copy, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'

const DISCORD_HANDLE = 'jamesbond.oo7'
const AUTHOR_NAME = 'JamesBondOO7'
const X_HANDLE = 'OO7BondJames007'

function XMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  )
}

export function Footer() {
  const t = useT()
  const [copied, setCopied] = useState(false)

  const copyDiscord = async () => {
    try {
      await navigator.clipboard.writeText(DISCORD_HANDLE)
      setCopied(true)
      toast.success(t('Discord username copied'))
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error(t('Could not copy. Select the username and copy it manually.'))
    }
  }

  return (
    <footer className="mt-12 border-t pt-6" style={{ borderColor: 'var(--border)' }}>
      <div className="flex flex-col items-center justify-between gap-4 sm:flex-row">
      <p className="text-sm" style={{ color: 'var(--subtle)' }}>
        {t('Made by')} <span className="font-semibold" style={{ color: 'var(--ink-2)' }}>{AUTHOR_NAME}</span>. {t('Find me here:')}
      </p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <a
          href={`https://x.com/${X_HANDLE}`}
          target="_blank"
          rel="noopener noreferrer"
          className="glass-inner flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
          style={{ color: 'var(--ink)' }}
        >
          <XMark className="size-4" />
          @{X_HANDLE}
        </a>
        <button
          onClick={() => void copyDiscord()}
          aria-label={t('Copy Discord username {name}', { name: DISCORD_HANDLE })}
          className="glass-inner flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
          style={{ color: 'var(--ink)' }}
        >
          <MessageCircle className="size-4" />
          {DISCORD_HANDLE}
          {copied ? (
            <Check className="size-3.5" style={{ color: 'var(--success)' }} />
          ) : (
            <Copy className="size-3.5" style={{ color: 'var(--subtle)' }} />
          )}
        </button>
      </div>
      </div>
      <p className="mt-5 text-center text-xs" style={{ color: 'var(--subtle)' }}>
        {t("Independent project built on Arc with Circle's developer tools. Not affiliated with or endorsed by Circle or Arc. Testnet only, test USDC has no value.")}
      </p>
    </footer>
  )
}
