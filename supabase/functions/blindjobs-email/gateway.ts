// The only way the app reads and writes the table. Each request carries the session
// token from signing in; every read and write is checked against who that is.
//
// The app sends its reads and writes in batches ({ ops: [...] }), each answered on
// its own: { value } or { error }. A read the person may not see answers null, as if
// the row were not there; a write they may not make is refused.
//
// Who may see and change what (a = the part of the key after the prefix, b = the next):
//   public           job:*, jobs:list, a company's name; whether a Gmail or username is taken
//   only oneself     applicant/employer profile writes, saved lists, read marks, pins, templates
//   the employer     of job a: its applications, interviews, notes; the applicants who
//                    applied to any of their jobs: profile, resume file, hires, PWD ID status
//   the applicant b  their application, interview and reply on job a
//   members          of conversation a: it, its messages and the files sent with them
//   the admin        PWD ID requests in full, their photos, and the decisions on them
//                    (a photo is deleted when the admin decides)
//   nobody           accounts (user:*), codes, sessions, marks the email function keeps
import { Refusal, drop, get, likePrefix, listRows, put } from './store.ts'
import { db, TABLE } from './store.ts'
import type { Session } from './accounts.ts'

const MAX_OPS = 60
const MAX_VALUE = 200_000
const MAX_FILE = 3_000_000 // a 2 MB file as a data URL
const MAX_PHOTO = 1_500_000 // a PWD ID photo, shrunk in the browser first (src/lib/image.ts)
// What may be sent with a message: a photo, or a PDF, Word or text document (src/lib/api/messages.ts)
const MESSAGE_FILE = /^data:(image\/(jpeg|png|webp)|application\/pdf|application\/vnd\.openxmlformats-officedocument\.wordprocessingml\.document|text\/plain);base64,/

/** Told about each new message once it is saved (index.ts emails a copy to the other person). */
export type OnNewMessage = (convId: string, message: any) => void
interface Ctx { s: Session | null; memo: Map<string, Promise<any>>; onNewMessage?: OnNewMessage }
const memo = (ctx: Ctx, key: string, load: () => Promise<any>) => {
  if (!ctx.memo.has(key)) ctx.memo.set(key, load())
  return ctx.memo.get(key)!
}
const row = (ctx: Ctx, key: string) => memo(ctx, `row ${key}`, () => get(key))

const me = (ctx: Ctx) => ctx.s?.userId ?? ''
const isAdmin = (ctx: Ctx) => ctx.s?.role === 'admin'
const isRole = (ctx: Ctx, role: string) => ctx.s?.role === role

/** The signed-in employer posted job `jobId`. */
async function ownsJob(ctx: Ctx, jobId: string) {
  if (!isRole(ctx, 'employer')) return false
  const job = await row(ctx, `job:${jobId}`)
  return !!job && job.employerId === me(ctx)
}

/**
 * Everyone who applied to any of the signed-in employer's jobs, worked out once per
 * request: two queries, however many applicants a screen shows.
 */
function myApplicants(ctx: Ctx): Promise<Set<string>> {
  return memo(ctx, 'my applicants', async () => {
    const ids: string[] = ((await row(ctx, `employer_jobs:${me(ctx)}`))?.ids || []).filter((id: unknown) => typeof id === 'string' && /^[\w-]+$/.test(id))
    const out = new Set<string>()
    if (!ids.length) return out
    const [rows, old] = await Promise.all([
      db.from(TABLE).select('key').or(ids.map(id => `key.like.application:${id}:*`).join(',')),
      // applications saved in the old one-list-per-job rows
      db.from(TABLE).select('value').in('key', ids.map(id => `job_applications:${id}`)),
    ])
    if (rows.error || old.error) throw new Error((rows.error || old.error)!.message)
    for (const r of rows.data || []) out.add(String(r.key).split(':')[2])
    for (const r of old.data || []) for (const x of r.value?.applications || []) if (x?.applicantId) out.add(x.applicantId)
    return out
  })
}

/** The signed-in employer has an application from `applicantId` on one of their jobs. */
async function appliedToMe(ctx: Ctx, applicantId: string): Promise<boolean> {
  if (!isRole(ctx, 'employer') || !applicantId) return false
  return (await myApplicants(ctx)).has(applicantId)
}

/** The signed-in person is in conversation `convId`. */
function inConversation(ctx: Ctx, convId: string): Promise<boolean> {
  if (!ctx.s || !convId) return Promise.resolve(false)
  return memo(ctx, `conv ${convId}`, async () => {
    const conv = await row(ctx, `conversation:${convId}`)
    if (conv && (conv.applicantId === me(ctx) || conv.employerId === me(ctx))) return true
    if (await row(ctx, `conversation_member:${me(ctx)}:${convId}`)) return true
    return ((await row(ctx, `conversations:user:${me(ctx)}`))?.ids || []).includes(convId)
  })
}

// ── reading ──────────────────────────────────────────────────────────────────

/** What the signed-in person may see of this row: the value, part of it, or null. */
async function readable(ctx: Ctx, key: string, value: any): Promise<any> {
  if (value == null) return null
  const [kind, a = '', b = ''] = key.split(':')
  const self = !!ctx.s && a === me(ctx)
  switch (kind) {
    case 'job': return value
    case 'jobs': return a === 'list' ? value : null
    case 'user_by_email': case 'user_by_username': return { exists: true }
    case 'employer_profile': return self ? value : { companyName: value.companyName || '' }
  }
  if (!ctx.s) return null
  switch (kind) {
    // pwd_id_file: the photo of a PWD ID the applicant added, seen like their resume file
    case 'applicant_profile': case 'applied_jobs': case 'resume_file': case 'pwd_id_file':
      return self || (kind === 'applicant_profile' && isAdmin(ctx)) || await appliedToMe(ctx, a) ? value : null
    case 'employer_jobs': case 'ats_templates': case 'pinned_conversations': case 'deleted_conversations':
    case 'notifications_seen': case 'health_assessment': case 'conversation_member': case 'hidden_messages':
    case 'last_seen': case 'notification':
      return self ? value : null
    case 'conversations': return a === 'user' && b === me(ctx) ? value : null
    case 'application': return b === me(ctx) || await ownsJob(ctx, a) || await appliedToMe(ctx, b) ? value : null
    case 'job_applications':
      if (await ownsJob(ctx, a)) return value
      return { ...value, applications: (value.applications || []).filter((x: any) => x?.applicantId === me(ctx)) }
    case 'interview': case 'interview_reply': return b === me(ctx) || await ownsJob(ctx, a) ? value : null
    case 'ats_review': return await ownsJob(ctx, a) ? value : null
    case 'conversation': case 'message': case 'messages': case 'message_file': return await inConversation(ctx, a) ? value : null
    // Employers and others see whether a PWD ID is verified, never the number or the reason
    case 'verify_request':
      return self || isAdmin(ctx) ? value : { userId: value.userId, role: value.role, submittedAt: value.submittedAt }
    case 'verify_review':
      return self || isAdmin(ctx) ? value : { userId: value.userId, submittedAt: value.submittedAt, decision: value.decision }
    // A photo sent for the admin's check (no longer made; see pwd_id_file above)
    case 'verify_photo': return self || isAdmin(ctx) ? value : null
  }
  return null
}

// What may be listed by prefix; anything else is refused
function listable(ctx: Ctx, prefix: string): boolean {
  if (prefix === 'job:') return true
  if (!ctx.s) return false
  const [kind, a, rest] = [prefix.split(':')[0], prefix.split(':')[1], prefix.split(':').slice(2).join(':')]
  if (prefix === 'verify_request:' || prefix === 'verify_review:') return true
  if (rest !== '' || !a) return false // exactly "<kind>:<id>:"
  return ['application', 'interview', 'interview_reply', 'ats_review', 'conversation_member', 'message', 'notification'].includes(kind)
}

// ── writing ──────────────────────────────────────────────────────────────────

const refuse = () => { throw new Refusal('You cannot change that.', 403) }

/** The value to store, after checking this person may write it; null to delete. Throws when they may not. */
async function writable(ctx: Ctx, key: string, value: any): Promise<any> {
  if (!ctx.s) throw new Refusal('Please sign in again.', 401, 'signed-out')
  const deleting = value === undefined
  const [kind, a = '', b = ''] = key.split(':')
  const self = a === me(ctx)
  const existing = () => row(ctx, key)
  switch (kind) {
    case 'applicant_profile': {
      if (!self || !isRole(ctx, 'applicant') || deleting) refuse()
      return await guardEmailVerified({ ...value, userId: a }, await existing())
    }
    case 'employer_profile': if (!self || !isRole(ctx, 'employer') || deleting) refuse(); return { ...value, userId: a }
    case 'employer_jobs': if (!self || !isRole(ctx, 'employer')) refuse(); return value
    case 'applied_jobs': if (!self || !isRole(ctx, 'applicant')) refuse(); return value
    case 'resume_file':
      if (!self || !isRole(ctx, 'applicant')) refuse()
      if (!deleting && !String(value?.dataUrl || '').startsWith('data:')) refuse()
      return value
    case 'pwd_id_file':
      if (!self || !isRole(ctx, 'applicant')) refuse()
      if (!deleting && !/^data:image\/(jpeg|png|webp);base64,/.test(String(value?.dataUrl || ''))) refuse()
      return value
    case 'ats_templates': case 'pinned_conversations': case 'deleted_conversations': case 'notifications_seen':
    case 'health_assessment': case 'hidden_messages':
      if (!self) refuse(); return value
    // "Read up to" is the server's time, like the times on messages: a computer whose clock
    // is wrong could otherwise never catch up with messages, or skip ones it has not seen
    case 'last_seen': if (!self) refuse(); return Date.now()
    case 'job': {
      if (!isRole(ctx, 'employer') || deleting) refuse()
      const before = await existing()
      if ((before && before.employerId !== me(ctx)) || value?.employerId !== me(ctx) || value?.id !== a) refuse()
      return value
    }
    case 'application': {
      if (deleting) refuse()
      if (await ownsJob(ctx, a)) return { ...value, jobId: a, applicantId: b }
      // The applicant makes their own application once, as New; only the employer moves it on
      if (b === me(ctx) && isRole(ctx, 'applicant') && !(await existing()) && value?.stage === 'New') return { ...value, jobId: a, applicantId: b }
      return refuse()
    }
    case 'interview': case 'ats_review': if (!(await ownsJob(ctx, a))) refuse(); return value
    case 'interview_reply': if (b !== me(ctx) || !isRole(ctx, 'applicant') || deleting) refuse(); return value
    case 'conversation': {
      if (deleting || (await existing())) refuse()
      if (value?.id !== a || (value.applicantId !== me(ctx) && value.employerId !== me(ctx))) refuse()
      return value
    }
    case 'conversation_member': {
      // Adds a member (a) to conversation b: only someone in it, and only one of its two people
      if (deleting) refuse()
      const conv = await row(ctx, `conversation:${b}`)
      if (!conv || ![conv.applicantId, conv.employerId].includes(me(ctx)) || ![conv.applicantId, conv.employerId].includes(a)) refuse()
      return { convId: b }
    }
    case 'message': {
      if (deleting || !(await inConversation(ctx, a))) refuse()
      const before = await existing()
      if (before ? before.senderId !== me(ctx) : value?.senderId !== me(ctx)) refuse()
      // A new message is dated by the server's clock; an edited one keeps its date
      return { ...value, senderId: me(ctx), sentAt: before ? before.sentAt : new Date().toISOString() }
    }
    case 'message_file': {
      // A photo or document sent with message b of conversation a, saved just before the
      // message. Never replaced; only its sender removes it (delete for everyone).
      if (!(await inConversation(ctx, a))) refuse()
      const before = await existing()
      if (deleting) { if (!before || before.senderId !== me(ctx)) refuse(); return value }
      if (before || !MESSAGE_FILE.test(String(value?.dataUrl || ''))) refuse()
      return { name: String(value.name || 'file').slice(0, 200), type: String(value.type || ''), size: Number(value.size) || 0, dataUrl: value.dataUrl, senderId: me(ctx) }
    }
    case 'notification':
      // Anyone signed in may tell someone something; nobody may change or remove a notice
      if (deleting || (await existing())) refuse(); return { ...value, createdAt: new Date().toISOString() }
    case 'verify_photo':
      if (deleting) { if (!self && !isAdmin(ctx)) refuse(); return value }
      if (!self || !isRole(ctx, 'applicant') || !/^data:image\/(jpeg|png|webp);base64,/.test(String(value?.dataUrl || ''))) refuse()
      return value
    case 'verify_request':
      // A request is sent with its photo, saved just before it
      if (!self || !isRole(ctx, 'applicant') || deleting || value?.proof?.kind !== 'applicant' || !value.proof.photo) refuse()
      if (!(await get(`verify_photo:${a}`))) refuse()
      return { ...value, userId: a, role: 'applicant' }
    case 'verify_review':
      if (!isAdmin(ctx) || deleting) refuse()
      // Once the admin has decided, the photo of the ID is not kept
      await drop(`verify_photo:${a}`)
      return value
  }
  return refuse()
}

/**
 * A profile may say its email is confirmed only when it already was, for the same
 * address, or when the email function has just proved it (its mark is used up here).
 */
async function guardEmailVerified(next: any, before: any) {
  if (next.emailVerified !== true) return next
  const email = String(next.email || '').trim().toLowerCase()
  if (before?.emailVerified === true && String(before.email || '').trim().toLowerCase() === email) return next
  if (email && await get(`email_verified:${email}`)) { await drop(`email_verified:${email}`); return next }
  return { ...next, emailVerified: false }
}

// ── the batch ────────────────────────────────────────────────────────────────

interface Op { op: 'get' | 'set' | 'delete' | 'list'; key?: string; prefix?: string; value?: unknown; newest?: number }

async function runOp(ctx: Ctx, o: Op): Promise<unknown> {
  if (o.op === 'get') return readable(ctx, String(o.key), await row(ctx, String(o.key)))
  if (o.op === 'list') {
    const prefix = String(o.prefix || '')
    if (!listable(ctx, prefix)) throw new Refusal('You cannot list that.', 403)
    const rows: [string, any][] = o.newest
      ? await listRows(prefix, Math.min(Number(o.newest), 200))
      : await memo(ctx, `list ${prefix}`, () => listRows(prefix))
    const out = await Promise.all(rows.filter(([k]) => k.startsWith(prefix)).map(async ([k, v]) => [k, await readable(ctx, k, v)]))
    return out.filter(([, v]) => v != null)
  }
  const key = String(o.key || '')
  // The mark is used up when a profile takes it (guardEmailVerified); removing it here is not needed
  if (o.op === 'delete' && key.startsWith('email_verified:')) return null
  if (o.op === 'set') {
    const size = JSON.stringify(o.value ?? null).length
    const limit = key.startsWith('resume_file:') || key.startsWith('message_file:') ? MAX_FILE : key.startsWith('verify_photo:') || key.startsWith('pwd_id_file:') ? MAX_PHOTO : MAX_VALUE
    if (size > limit) throw new Refusal('That is too large to save.', 413)
    if (o.value === undefined || o.value === null) throw new Refusal('Nothing to save.')
  }
  const value = await writable(ctx, key, o.op === 'delete' ? undefined : o.value)
  // Read before saving (the row is already loaded): an edit or a delete-for-everyone is not new
  const newMessage = o.op === 'set' && key.startsWith('message:') && !(await row(ctx, key))
  if (o.op === 'delete') await drop(key)
  else await put(key, value)
  ctx.memo.delete(`row ${key}`)
  if (newMessage && !value.deleted && (String(value.text || '').trim() || value.file)) ctx.onNewMessage?.(key.split(':')[1], value)
  return null
}

const ID = /^[\w-]+$/

/**
 * Loads, in as few queries as possible, every row the batch reads and every row its
 * rules will look at (the jobs, conversations and lists they name), so checking 40
 * reads costs a few queries instead of 40.
 */
async function prefetch(ctx: Ctx, ops: Op[]) {
  const keys = new Set<string>()
  const related = (key: string) => {
    const [kind, a = ''] = key.split(':')
    if (!ID.test(a)) return
    if (['application', 'interview', 'interview_reply', 'ats_review', 'job_applications'].includes(kind)) keys.add(`job:${a}`)
    if (['conversation', 'message', 'messages', 'message_file'].includes(kind) && ctx.s) {
      keys.add(`conversation:${a}`); keys.add(`conversation_member:${me(ctx)}:${a}`); keys.add(`conversations:user:${me(ctx)}`)
    }
  }
  for (const o of ops) {
    if ((o.op === 'get' || o.op === 'set' || o.op === 'delete') && typeof o.key === 'string' && o.key.length < 300) { keys.add(o.key); related(o.key) }
    if (o.op === 'list' && typeof o.prefix === 'string') related(o.prefix)
  }
  if (isRole(ctx, 'employer')) keys.add(`employer_jobs:${me(ctx)}`)
  const all = [...keys]
  for (let i = 0; i < all.length; i += 100) {
    const part = all.slice(i, i + 100)
    const { data, error } = await db.from(TABLE).select('key, value').in('key', part)
    if (error) return // each read then loads its own row
    const found = new Map((data || []).map(r => [String(r.key), r.value]))
    for (const k of part) ctx.memo.set(`row ${k}`, Promise.resolve(found.get(k) ?? null))
  }
}

/** The rows of every plain list in the batch (no `newest`), in one query. */
async function prefetchLists(ctx: Ctx, ops: Op[]) {
  const prefixes = [...new Set(ops.filter(o => o.op === 'list' && !o.newest && typeof o.prefix === 'string' && listable(ctx, o.prefix)).map(o => o.prefix!))]
    .filter(p => p.split(':').every(part => part === '' || ID.test(part)))
  if (prefixes.length < 2) return
  const { data, error } = await db.from(TABLE).select('key, value').or(prefixes.map(p => `key.like.${p}*`).join(','))
  if (error) return
  for (const p of prefixes) {
    ctx.memo.set(`list ${p}`, Promise.resolve((data || []).filter(r => String(r.key).startsWith(p)).map(r => [String(r.key), r.value])))
  }
}

export async function runBatch(session: Session | null, ops: unknown, onNewMessage?: OnNewMessage): Promise<{ value?: unknown; error?: string; code?: string }[]> {
  if (!Array.isArray(ops) || ops.length > MAX_OPS) throw new Refusal('Too many requests at once.')
  const ctx: Ctx = { s: session, memo: new Map(), onNewMessage }
  await Promise.all([prefetch(ctx, ops), prefetchLists(ctx, ops)])
  return Promise.all(ops.map(async (o: Op) => {
    try { return { value: await runOp(ctx, o) } }
    catch (e) {
      if (e instanceof Refusal) return { error: e.message, code: e.code }
      console.error('kv op failed', o?.op, o?.key || o?.prefix, e)
      return { error: 'Something went wrong. Please try again.' }
    }
  }))
}

// ── job alerts ───────────────────────────────────────────────────────────────

/**
 * For a job its employer just posted: the applicants it could be announced to. Only
 * what the matching needs, without names or contact details; the job's visual
 * categories are applied here, so a disability type is returned only when it is one
 * the job named itself.
 */
export async function matchProfiles(session: Session | null, jobId: unknown) {
  const ctx: Ctx = { s: session, memo: new Map() }
  if (!(await ownsJob(ctx, String(jobId || '')))) throw new Refusal('You cannot do that.', 403)
  const job = await row(ctx, `job:${jobId}`)
  const cats: string[] = (job.disabilityCategories || []).map((c: string) => String(c).toLowerCase())
  const rows = await listRows('applicant_profile:')
  return rows
    .map(([, p]) => p)
    .filter(p => p?.userId && (!cats.length || cats.includes(String(p.disabilityType || '').toLowerCase())))
    .map(p => ({
      userId: p.userId, skills: p.skills, location: p.location || '',
      experience: (Array.isArray(p.experience) ? p.experience : []).map((x: any) => ({ title: x?.title || '', company: '', period: '' })),
      disabilityType: cats.length ? p.disabilityType : '',
    }))
}

export { likePrefix }
