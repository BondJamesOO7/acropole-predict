/**
 * What the resolver saw when it recorded (or refused to record) a result: the price of each source, the time of each
 * price, the reference and the outcome. It is shown on the Transparency page, so anybody can check the decision.
 * Saved in the key-value store when there is one; otherwise it is kept in memory and lost when the server restarts.
 */
import { kvCommand, kvOf, type KvEnv } from './kv.js'

export interface ResolutionRecord {
  uid: string
  /** resolved: the result was written onchain. skipped: it was not, see reason. */
  status: 'resolved' | 'skipped'
  /** Unix time of this decision. */
  at: number
  kind: 'price-window' | 'stock-open'
  yesWins?: boolean
  reason?: 'sources-disagree' | 'source-unavailable'
  resultTime: number
  reference: number
  refTime?: number
  coingecko?: number | null
  llama?: number | null
  coingeckoAt?: number | null
  llamaAt?: number | null
  average?: number | null
  /** Difference between the two sources, as a share of their average. */
  spread?: number | null
  /** Stocks: the official closing price that was used. */
  close?: number | null
  tx?: string
}

const KEY = 'acropole:resolutions'
const memory = new Map<string, ResolutionRecord>()

export async function saveRecord(env: KvEnv, record: ResolutionRecord): Promise<void> {
  const previous = memory.get(record.uid)
  // A skipped attempt never replaces a recorded result.
  if (previous?.status === 'resolved' && record.status === 'skipped') return
  memory.set(record.uid, record)
  const db = kvOf(env)
  if (!db) return
  try {
    await kvCommand(db, ['HSET', KEY, record.uid, JSON.stringify(record)])
  } catch {
    // The record stays in memory. The decision itself does not depend on it.
  }
}

export async function listRecords(env: KvEnv): Promise<{ persistent: boolean; records: Record<string, ResolutionRecord> }> {
  const db = kvOf(env)
  const records: Record<string, ResolutionRecord> = Object.fromEntries(memory)
  if (!db) return { persistent: false, records }
  try {
    const flat = (await kvCommand(db, ['HGETALL', KEY])) as string[] | null
    for (let i = 0; Array.isArray(flat) && i + 1 < flat.length; i += 2) {
      try {
        const record = JSON.parse(flat[i + 1]) as ResolutionRecord
        records[flat[i]] = records[flat[i]]?.status === 'resolved' && record.status === 'skipped' ? records[flat[i]] : record
      } catch {
        // A damaged entry is skipped.
      }
    }
    return { persistent: true, records }
  } catch {
    return { persistent: false, records }
  }
}
