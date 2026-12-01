import { useQuery } from '@tanstack/react-query'
import type { ZerionBody } from '../../server/zerion'

export type { ZerionBalance, ZerionBody, ZerionTx } from '../../server/zerion'

/** The wallet's Arc balances and market activity from the server route that talks to Zerion. */
export function useZerionWallet(address: string | undefined) {
  return useQuery<ZerionBody>({
    queryKey: ['zerion', address],
    enabled: !!address,
    retry: false,
    refetchInterval: 60_000,
    queryFn: async () => {
      const res = await fetch(`/api/zerion-wallet?address=${address}`)
      // A static deployment has no server route and answers with the page itself instead of JSON.
      if (!(res.headers.get('content-type') ?? '').includes('application/json')) throw new Error('unavailable')
      return (await res.json()) as ZerionBody
    },
  })
}
