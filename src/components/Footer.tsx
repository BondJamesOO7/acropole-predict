import { useT } from '@/lib/i18n'
import { useState } from 'react'
import { Check, Copy, MessageCircle } from 'lucide-react'
import { toast } from 'sonner'

const DISCORD_HANDLE = 'jamesbond.oo7'
const AUTHOR_NAME = 'JamesBondOO7'
const X_HANDLE = 'OO7BondJames007'
const GITHUB_URL = 'https://github.com/BondJamesOO7/acropole-predict'

function XMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z" />
    </svg>
  )
}

function GitHubMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M12 .5C5.65.5.5 5.65.5 12c0 5.08 3.29 9.39 7.86 10.91.58.1.79-.25.79-.56v-2c-3.2.7-3.87-1.37-3.87-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.05-.71.08-.7.08-.7 1.15.08 1.76 1.19 1.76 1.19 1.03 1.76 2.69 1.25 3.35.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.78 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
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
          href={GITHUB_URL}
          target="_blank"
          rel="noopener noreferrer"
          aria-label="GitHub"
          className="glass-inner flex min-h-11 items-center gap-2 rounded-full px-4 text-sm font-semibold transition-colors hover:bg-[var(--hover)]"
          style={{ color: 'var(--ink)' }}
        >
          <GitHubMark className="size-4" />
          GitHub
        </a>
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
