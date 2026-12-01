import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'
import { openFaucet } from '@/lib/faucet'
import { tr } from '@/lib/i18n'

interface FaucetStatus {
  enabled: boolean
  amount: number
}

/** Whether this site has the automatic faucet (it needs a server route; a static deployment does not). */
export function useFaucetStatus() {
  return useQuery<FaucetStatus>({
    queryKey: ['faucet-status'],
    retry: false,
    staleTime: 5 * 60_000,
    queryFn: async () => {
      const res = await fetch('/api/faucet')
      if (!(res.headers.get('content-type') ?? '').includes('application/json')) return { enabled: false, amount: 0 }
      return (await res.json()) as FaucetStatus
    },
  })
}

/**
 * Gets test USDC for a wallet. When the automatic faucet is on it sends the coins straight to the wallet.
 * Otherwise it opens the Circle Faucet with the address already copied.
 */
export function useGetTestUsdc() {
  const status = useFaucetStatus()
  const queryClient = useQueryClient()
  const [busy, setBusy] = useState(false)

  const run = async (address?: string) => {
    if (!address || busy) return
    if (!status.data?.enabled) {
      await openFaucet(address)
      return
    }
    setBusy(true)
    const id = toast.loading(tr('Sending test USDC...'))
    const fallback = { label: tr('Circle Faucet'), onClick: () => void openFaucet(address) }
    try {
      const res = await fetch(`/api/faucet?address=${address}`, { method: 'POST' })
      const body = (await res.json()) as { outcome?: string; amount?: number }
      if (body.outcome === 'sent') {
        toast.success(tr('Sent {amount} test USDC. It arrives in a few seconds.', { amount: body.amount ?? status.data.amount }), { id })
        // Balances are read through the query cache, so refresh them.
        void queryClient.invalidateQueries()
      } else if (body.outcome === 'has-balance') {
        toast.info(tr('You already have test USDC, so the faucet sent nothing.'), { id })
      } else if (body.outcome === 'limited' || body.outcome === 'empty') {
        toast.error(tr('The faucet is limited right now. Try again later or use the Circle Faucet.'), { id, action: fallback })
      } else {
        toast.error(tr('Could not send test USDC.'), { id, action: fallback })
      }
    } catch {
      toast.error(tr('Could not send test USDC.'), { id, action: fallback })
    } finally {
      setBusy(false)
    }
  }

  return { run, busy, auto: status.data?.enabled === true }
}
