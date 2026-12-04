import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSignMessage } from 'wagmi'
import { toast } from 'sonner'
import { tr } from '@/lib/i18n'
import { hideMessage } from '@/lib/hideMessage'
import { useWallet } from '@/lib/wallet'

interface HiddenState {
  configured: boolean
  hidden: string[]
  admins: string[]
}

const EMPTY: HiddenState = { configured: false, hidden: [], admins: [] }

/** Markets the admin hid for everybody, and the admin actions. Needs the server route, so a static site shows everything. */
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
      return (await res.json()) as HiddenState
    },
  })

  const data = query.data ?? EMPTY
  // Smart accounts (passkey) cannot sign a plain message, so only a normal wallet can be the admin.
  const isAdmin = !!wallet.address && !wallet.isPasskey && data.admins.includes(wallet.address.toLowerCase())

  const change = async (uid: string, action: 'hide' | 'unhide') => {
    if (!wallet.address || busy) return
    if (!data.configured) {
      toast.error(tr('Hiding is not set up on this server yet.'))
      return
    }
    setBusy(true)
    try {
      const message = hideMessage(action, uid, Math.floor(Date.now() / 1000))
      const signature = await signMessageAsync({ message })
      const res = await fetch('/api/hidden', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ action, uid, address: wallet.address, message, signature }),
      })
      const body = (await res.json()) as HiddenState & { error?: string }
      if (!res.ok || body.error) throw new Error(body.error ?? 'failed')
      queryClient.setQueryData<HiddenState>(['hidden-markets'], { configured: true, hidden: body.hidden, admins: body.admins })
      toast.success(action === 'hide' ? tr('Market hidden for everyone.') : tr('Market visible again.'))
    } catch {
      toast.error(tr('Could not change the market.'))
    } finally {
      setBusy(false)
    }
  }

  return { hidden: new Set(data.hidden), configured: data.configured, isAdmin, busy, change }
}
