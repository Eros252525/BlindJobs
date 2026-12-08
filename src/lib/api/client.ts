// The connection to Blind Jobs' server, and the ways everything else reads and writes data.
// All data lives in one key → JSON table, but the browser never touches it: the public key
// has no rights on the table. Every read and write goes to the blindjobs-email function
// (supabase/functions/blindjobs-email/gateway.ts) with the token from signing in, and the
// server checks each one against who is signed in. The storage layout below lists the keys.
import { createClient, SupabaseClient } from '@supabase/supabase-js'

type G = typeof globalThis & { __bjSb?: SupabaseClient }
const g = globalThis as G
if (!g.__bjSb) {
  g.__bjSb = createClient(
    'https://twetarrmrxfdrparsxiz.supabase.co',
    'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InR3ZXRhcnJtcnhmZHJwYXJzeGl6Iiwicm9sZSI6ImFub24iLCJpYXQiOjE3ODk3MjYwMDAsImV4cCI6MjEwNTMwMjAwMH0.tzIPrIeDGb08d77KYJhdt6RlJx6KTfEKhJcEWJWyWPY',
    { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: 'bj-auth' } }
  )
}
export const supabase = g.__bjSb!

// VITE_BJ_FUNCTION points a build at a test copy of the function; the site uses blindjobs-email
export const FUNCTION: string = import.meta.env.VITE_BJ_FUNCTION || 'blindjobs-email'

// ── the session token ────────────────────────────────────────────────────────
// Kept for this tab only (sessionStorage), like the signed-in user (lib/session.ts).

const TOKEN_KEY = 'bj-token'
let token: string | null = (() => { try { return sessionStorage.getItem(TOKEN_KEY) } catch { return null } })()

export const hasSession = () => !!token
export function setSessionToken(next: string | null) {
  token = next
  try { if (next) sessionStorage.setItem(TOKEN_KEY, next); else sessionStorage.removeItem(TOKEN_KEY) } catch { /* private mode: lasts for this page */ }
}

/** Fired when the server no longer knows the session (expired, or signed out elsewhere); App signs the user out. */
export const SIGNED_OUT_EVENT = 'bj:signed-out'

/** An error from the server, with its code for messages the app translates. */
export class ServerError extends Error { constructor(message: string, public code = '', public status = 0) { super(message) } }

/** Calls an action of the server function with the session; throws its refusal in words to show. */
export async function callServer(action: string, body: Record<string, unknown> = {}): Promise<any> {
  const { data, error } = await supabase.functions.invoke(FUNCTION, { body: { action, session: token, ...body } })
  if (!error) return data
  const response: Response | undefined = (error as any).context instanceof Response ? (error as any).context : undefined
  if (!response) throw new ServerError('Blind Jobs could not be reached. Check your internet connection and try again.')
  let answer: any = null
  try { answer = await response.json() } catch { /* not JSON */ }
  throw new ServerError(answer?.error || 'Blind Jobs could not do that right now. Please try again in a minute.', answer?.code || '', response.status)
}

// ── reads and writes, sent in batches ────────────────────────────────────────
// Everything asked for in the same moment (a Promise.all, or several parts of a screen
// loading at once) goes to the server as one request.

interface Op { op: 'get' | 'set' | 'delete' | 'list'; key?: string; prefix?: string; value?: unknown; newest?: number }
let queue: { op: Op; resolve: (v: any) => void; reject: (e: Error) => void }[] = []
let scheduled = false
const BATCH = 40

function enqueue(op: Op): Promise<any> {
  return new Promise((resolve, reject) => {
    queue.push({ op, resolve, reject })
    if (!scheduled) { scheduled = true; setTimeout(flush, 0) }
  })
}

function flush() {
  scheduled = false
  const all = queue
  queue = []
  for (let i = 0; i < all.length; i += BATCH) send(all.slice(i, i + BATCH))
}

async function send(batch: typeof queue) {
  try {
    const { results } = await callServer('kv', { ops: batch.map(b => b.op) })
    batch.forEach((b, i) => {
      const r = results?.[i]
      if (!r) return b.reject(new Error('No answer from Blind Jobs. Please try again.'))
      if (r.code === 'signed-out') window.dispatchEvent(new Event(SIGNED_OUT_EVENT))
      if (r.error) b.reject(new ServerError(r.error, r.code))
      else b.resolve(r.value)
    })
  } catch (e: any) {
    batch.forEach(b => b.reject(e instanceof Error ? e : new Error(String(e))))
  }
}

export async function kvGet(key: string): Promise<any> {
  return (await enqueue({ op: 'get', key })) ?? null
}

export async function kvSet(key: string, value: any): Promise<void> {
  await enqueue({ op: 'set', key, value })
}

export async function kvDelete(key: string): Promise<void> {
  await enqueue({ op: 'delete', key })
}

// Every value stored under a key prefix that the signed-in person may see. `newest`
// keeps only the last N keys, for prefixes whose keys carry a timestamp.
export async function kvList(prefix: string, newest?: number): Promise<any[]> {
  const rows: [string, any][] = await enqueue({ op: 'list', prefix, newest })
  return (rows || []).map(([, value]) => value)
}

/** Every row under a prefix, by the rest of its key: `kvListKeyed('interview:<jobId>:')` → applicantId → value. */
export async function kvListKeyed(prefix: string): Promise<Map<string, any>> {
  const rows: [string, any][] = await enqueue({ op: 'list', prefix })
  return new Map((rows || []).map(([key, value]) => [key.slice(prefix.length), value]))
}

// ── Storage layout ────────────────────────────────────────────────────────────
// One table of key → JSON value. Anything several people add to is stored as one
// row per item under a shared key prefix, so two people saving at the same moment
// can never overwrite each other:
//
//   job:<jobId>                             application:<jobId>:<applicantId>
//   conversation_member:<userId>:<convId>   message:<convId>:<messageId>
//   (applying for a job starts the conversation for it; see startApplicationThread)
//   notification:<userId>:<time>:<id>
//
// Applicant tracking (ats.ts), one row per application, each written by one side only:
//   interview:<jobId>:<applicantId>         the employer's interview (time, place)
//   interview_reply:<jobId>:<applicantId>   the applicant's answer to it
//   ats_review:<jobId>:<applicantId>        the employer's private rating and notes
//   ats_templates:<employerId>              the employer's saved messages
//
// PWD ID verification (verification.ts; rules in lib/verification.ts):
//   pwd_id_file:<applicantId>               a photo of the applicant's PWD ID (data URL); read like resume_file
//   verify_request:<userId>                 a PWD ID sent for checking before December 9, 2026 (no new ones)
//   verify_photo:<userId>                   a photo sent for checking (none are made now)
//   verify_review:<userId>                  the admin's decision on them
//
// resume_file:<applicantId>                 the applicant's own resume file, as a data URL
//   (its name and size are on the profile, so lists never load the file itself)
//
// Kept by the server only, never readable from here: user:<id> (accounts and password
// hashes), session:<hash>, email_code:, reset_code:, email_verified:, login_fail:,
// login_alert:, welcome_sent:, send_limit:.
//
// These used to be single rows holding a whole list (jobs:list,
// job_applications:<jobId>, conversations:user:<userId>, messages:<convId>).
// Those rows are still read, so data saved before the change keeps showing, but
// they are never written again.
//
// Lists only their owner writes are still single rows: employer_jobs:<employerId>,
// applied_jobs:<applicantId>, notifications_seen:<userId>, pinned_conversations:<userId>,
// deleted_conversations:<userId>, hidden_messages:<userId>:<convId>.
// health_assessment:<userId> is no longer written: the health survey was removed (see health.ts).
