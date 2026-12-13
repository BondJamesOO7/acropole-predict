import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSignMessage } from 'wagmi'
import { toast } from 'sonner'
import { tr } from '@/lib/i18n'
import { hideManyMessage, hideMessage, type HideReason } from '@/lib/hideMessage'
import { useWallet } from '@/lib/wallet'

export interface HiddenEntry {
  kind: 'hidden' | 'review'
  reason: HideReason
  at: number
  admin: string
}

interface HiddenState {
  configured: boolean
  hidden: string[]
  review: string[]
  entries: Record<string, HiddenEntry>
  admins: string[]
}

const EMPTY: HiddenState = { configured: false, hidden: [], review: [], entries: {}, admins: [] }

/**
 * Markets the admin hid or flagged for everybody, and the admin actions. A market with bets can only be flagged "Result
 * under review". It needs the server route, so a static site shows everything.
 */
export function useHidden() {
  const queryClient = useQueryClient()
  const wallet = useWallet()
  const { signMessageAsync } = useSignMessage()
  const [busy, setBusy] = useState(false)

  const query = useQuery<HiddenState>({
    queryKey: ['hidden-markets'],
    retry: false,
    refetchInterval: 60_000,
    queryFn: async () => {
      const res = await fetch('/api/hidden')
      if (!(res.headers.get('content-type') ?? '').includes('application/json')) return EMPTY
      return { ...EMPTY, ...((await res.json()) as Partial<HiddenState>) }
    },
  })

  const data = query.data ?? EMPTY
  // Smart accounts (passkey) cannot sign a plain message, so only a normal wallet can be the admin.
  const isAdmin = !!wallet.address && !wallet.isPasskey && data.admins.includes(wallet.address.toLowerCase())

  /** Hides (or flags) a market with a reason, or shows it again. The admin signs the exact action in the wallet. */
  const change = async (uid: string, action: 'hide' | 'unhide', reason?: HideReason): Promise<boolean> => {
    if (!wallet.address || busy) return false
    if (!data.configured) {
      toast.error(tr('Hiding is not set up on this server yet.'))
      return false
    }
    setBusy(true)
    try {
      const message = hideMessage(action, uid, Math.floor(Date.now() / 1000), reason)
      const signature = await signMessageAsync({ message })
      const res = await fetch('/api/hidden', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, uid, reason, address: wallet.address, message, signature }),
      })
      const body = (await res.json()) as HiddenState & { error?: string }
      if (!res.ok || body.error) throw new Error(body.error ?? 'failed')
      queryClient.setQueryData<HiddenState>(['hidden-markets'], { ...EMPTY, ...body, configured: true })
      toast.success(action === 'hide' ? tr('Saved. The market is hidden or flagged for everyone.') : tr('Market visible again.'))
      return true
    } catch {
      toast.error(tr('Could not change the market.'))
      return false
    } finally {
      setBusy(false)
    }
  }

  /** Hides or flags several markets for one reason with a single signature. */
  const changeMany = async (uids: string[], reason: HideReason): Promise<boolean> => {
    if (!wallet.address || busy || uids.length === 0) return false
    if (!data.configured) {
      toast.error(tr('Hiding is not set up on this server yet.'))
      return false
    }
    setBusy(true)
    try {
      const message = hideManyMessage(uids, Math.floor(Date.now() / 1000), reason)
      const signature = await signMessageAsync({ message })
      const res = await fetch('/api/hidden', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action: 'hide-many', uids, reason, address: wallet.address, message, signature }),
      })
      const body = (await res.json()) as HiddenState & { error?: string }
      if (!res.ok || body.error) throw new Error(body.error ?? 'failed')
      queryClient.setQueryData<HiddenState>(['hidden-markets'], { ...EMPTY, ...body, configured: true })
      toast.success(tr('Saved. The market is hidden or flagged for everyone.'))
      return true
    } catch {
      toast.error(tr('Could not change the market.'))
      return false
    } finally {
      setBusy(false)
    }
  }

  return {
    changeMany,
    hidden: new Set(data.hidden),
    review: new Set(data.review),
    entries: data.entries,
    configured: data.configured,
    isAdmin,
    busy,
    change,
  }
}
