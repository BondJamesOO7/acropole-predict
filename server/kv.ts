/** A small key-value store (Upstash Redis or Vercel KV, same REST protocol). Without one, data lives only in memory. */
export interface KvEnv {
  UPSTASH_REDIS_REST_URL?: string
  UPSTASH_REDIS_REST_TOKEN?: string
  KV_REST_API_URL?: string
  KV_REST_API_TOKEN?: string
}

export interface Kv {
  url: string
  token: string
}

export function kvOf(env: KvEnv): Kv | null {
  const url = env.UPSTASH_REDIS_REST_URL ?? env.KV_REST_API_URL
  const token = env.UPSTASH_REDIS_REST_TOKEN ?? env.KV_REST_API_TOKEN
  return url && token ? { url, token } : null
}

export async function kvCommand(db: Kv, args: string[]): Promise<unknown> {
  const res = await fetch(db.url, {
    method: 'POST',
    headers: { authorization: `Bearer ${db.token}`, 'content-type': 'application/json' },
    body: JSON.stringify(args),
  })
  if (!res.ok) throw new Error(`Store answered ${res.status}`)
  return ((await res.json()) as { result?: unknown }).result
}
