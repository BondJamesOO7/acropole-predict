import { useQuery } from '@tanstack/react-query'

export interface ResolverStatus {
  resolver: string
  balanceUsdc: string
  minBalanceUsdc: string
  lowBalance: boolean
}

/** Balance of the wallet that records results automatically. Only asked for by admins. */
export function useResolverStatus(enabled: boolean) {
  return useQuery<ResolverStatus | null>({
    queryKey: ['resolver-status'],
    enabled,
    retry: false,
    refetchInterval: 5 * 60_000,
    queryFn: async () => {
      const res = await fetch('/api/auto-resolve?status=1')
      if (!(res.headers.get('content-type') ?? '').includes('application/json')) return null
      const body = (await res.json()) as Partial<ResolverStatus> & { ok?: boolean }
      return body.ok && body.resolver && body.balanceUsdc !== undefined
        ? { resolver: body.resolver, balanceUsdc: body.balanceUsdc, minBalanceUsdc: body.minBalanceUsdc ?? '1', lowBalance: body.lowBalance === true }
        : null
    },
  })
}
