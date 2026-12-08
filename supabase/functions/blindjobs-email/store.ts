// The key → JSON table, read and written with the service key. Since December 8, 2026
// the browser cannot reach the table at all (the public key has no rights on it): every
// read and write goes through this function, which checks who is asking (gateway.ts).
import { createClient } from 'jsr:@supabase/supabase-js@2'

export const TABLE = 'kv_store_6ad6397b'
export const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

/** A refusal shown to the person, with its HTTP status and, for the app to translate, a code. */
export class Refusal extends Error {
  constructor(message: string, public status = 400, public code = '') { super(message) }
}

export async function get(key: string) {
  const { data, error } = await db.from(TABLE).select('value').eq('key', key).maybeSingle()
  if (error) throw new Error(error.message)
  return data?.value ?? null
}
export async function put(key: string, value: unknown) {
  const { error } = await db.from(TABLE).upsert({ key, value })
  if (error) throw new Error(error.message)
}
export async function drop(key: string) {
  const { error } = await db.from(TABLE).delete().eq('key', key)
  if (error) throw new Error(error.message)
}

/** `_` and `%` are wildcards in LIKE; a prefix means exactly what it says. */
export const likePrefix = (prefix: string) => `${prefix.replace(/[\\%_]/g, c => `\\${c}`)}%`

/** Every row under a prefix as [key, value]; `newest` keeps the last N keys. */
export async function listRows(prefix: string, newest?: number): Promise<[string, any][]> {
  let query = db.from(TABLE).select('key, value').like('key', likePrefix(prefix))
  if (newest) query = query.order('key', { ascending: false }).limit(newest)
  const { data, error } = await query
  if (error) throw new Error(error.message)
  return (data || []).map(r => [String(r.key), r.value])
}

const encoder = new TextEncoder()
export const hex = (buf: ArrayBuffer) => Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('')
export const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', encoder.encode(s)))
