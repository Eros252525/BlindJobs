// Accounts on the server: passwords, sign-in sessions, signing in, registering and
// signing out. The browser never sees a password hash or another person's account row.
//
// Passwords are stored as PBKDF2-SHA-256 with a random salt ("pbkdf2$<rounds>$<salt>$<hash>").
// Older accounts have a plain SHA-256 hash, or (three from before hashing) the password
// as typed; either is replaced by the PBKDF2 form at the account's next sign-in.
//
// A session is a random token the browser keeps for the tab. Only its SHA-256 is
// stored (session:<sha256>), so reading the table never gives a working token.
import { Refusal, db, drop, get, likePrefix, put, sha256, TABLE } from './store.ts'

const encoder = new TextEncoder()
const ROUNDS = 100_000
const SESSION_DAYS = 7
const MAX_FAILS = 8
const LOCK_MINUTES = 15
export const MIN_PASSWORD = 8

const b64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes))
const unb64 = (s: string) => Uint8Array.from(atob(s), c => c.charCodeAt(0))
const b64url = (bytes: Uint8Array) => b64(bytes).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

async function pbkdf2(password: string, salt: Uint8Array, rounds: number) {
  const key = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits'])
  return new Uint8Array(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: rounds }, key, 256))
}

export async function hashPassword(password: string) {
  const salt = crypto.getRandomValues(new Uint8Array(16))
  return `pbkdf2$${ROUNDS}$${b64(salt)}$${b64(await pbkdf2(password, salt, ROUNDS))}`
}

function sameBytes(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false
  let diff = 0
  for (let i = 0; i < a.length; i++) diff |= a[i] ^ b[i]
  return diff === 0
}

/** Whether `password` is right for the stored value, and whether the stored form is an old one. */
async function checkPassword(stored: unknown, password: string): Promise<{ ok: boolean; old: boolean }> {
  if (typeof stored !== 'string' || !stored || !password) return { ok: false, old: false }
  if (stored.startsWith('pbkdf2$')) {
    const [, rounds, salt, hash] = stored.split('$')
    return { ok: sameBytes(await pbkdf2(password, unb64(salt), Number(rounds)), unb64(hash)), old: false }
  }
  // A plain SHA-256 matches only the password it was made from, never the hash typed in
  if (/^[0-9a-f]{64}$/.test(stored)) return { ok: stored === await sha256(password), old: true }
  return { ok: stored === password, old: true }
}

// ── sessions ─────────────────────────────────────────────────────────────────

export interface Session { userId: string; role: 'applicant' | 'employer' | 'admin'; expiresAt: number }

export async function startSession(userId: string, role: Session['role']) {
  const token = b64url(crypto.getRandomValues(new Uint8Array(32)))
  await put(`session:${await sha256(token)}`, { userId, role, createdAt: Date.now(), expiresAt: Date.now() + SESSION_DAYS * 86_400_000 })
  return token
}

/** The session a token belongs to, or null when it is missing, wrong or expired. */
export async function sessionOf(token: unknown): Promise<Session | null> {
  if (typeof token !== 'string' || token.length < 20 || token.length > 100) return null
  const key = `session:${await sha256(token)}`
  const s = await get(key)
  if (!s || Date.now() > s.expiresAt) { if (s) await drop(key).catch(() => {}); return null }
  return s
}

export async function endSession(token: unknown) {
  if (typeof token === 'string' && token) await drop(`session:${await sha256(token)}`).catch(() => {})
}

/** Signs the account out everywhere: after a password reset, nobody keeps a session made with the old one. */
export async function endAllSessions(userId: string) {
  const { error } = await db.from(TABLE).delete().like('key', likePrefix('session:')).eq('value->>userId', userId)
  if (error) console.error('Sessions not ended:', error.message)
}

// ── signing in ───────────────────────────────────────────────────────────────

/**
 * The account for what was typed: an applicant's username, or an email address of any
 * domain. A bare name is also tried as a Gmail, for older accounts that signed in by
 * typing only the part before the @.
 */
async function findUser(input: string) {
  const raw = input || ''
  const typed = raw.trim()
  if (typed && !typed.includes('@')) {
    const ref = await get(`user_by_username:${typed.toLowerCase()}`)
    if (ref) return await get(`user:${ref.userId}`)
  }
  const lower = typed.toLowerCase()
  const candidates = lower.includes('@') ? [lower] : [...new Set([`${raw}@gmail.com`, `${typed}@gmail.com`, `${lower}@gmail.com`])]
  for (const email of candidates) {
    const ref = await get(`user_by_email:${email}`)
    if (ref) return await get(`user:${ref.userId}`)
  }
  return null
}

/** What the app shows as the signed-in user. */
async function publicUser(user: any) {
  const signIn: string = user.email || user.username
  if (user.role === 'admin') return { id: user.id, role: 'admin', email: signIn, name: 'VI Jobs admin' }
  if (user.role === 'applicant') {
    const p = await get(`applicant_profile:${user.id}`)
    return { id: user.id, role: user.role, email: signIn, name: (p && `${p.firstName || ''} ${p.lastName || ''}`.trim()) || signIn }
  }
  return { id: user.id, role: user.role, email: signIn, name: (await get(`employer_profile:${user.id}`))?.companyName || signIn }
}

/** For sign-in by Google (index.ts): a session for an account already found. */
export async function signedIn(user: any) {
  return { user: await publicUser(user), token: await startSession(user.id, user.role) }
}

/**
 * Checks the password and starts a session. Every failure gives the same answer, so it
 * never tells whether an account exists. After MAX_FAILS wrong passwords in a row the
 * account waits LOCK_MINUTES before it can be tried again.
 */
export async function login(body: Record<string, unknown>) {
  const typed = String(body.login || ''), password = String(body.password || '')
  const bad = new Refusal('Email, username or password is incorrect.', 401, 'bad-sign-in')
  if (!typed.trim() || !password) throw bad
  const user = await findUser(typed)
  if (!user) { await sha256(password); throw bad }
  const failKey = `login_fail:${user.id}`
  const fails = await get(failKey)
  if (fails && fails.count >= MAX_FAILS && Date.now() - fails.at < LOCK_MINUTES * 60_000) {
    throw new Refusal(`Too many wrong passwords. Wait ${LOCK_MINUTES} minutes, or use "Forgot your password?".`, 429, 'locked')
  }
  const { ok, old } = await checkPassword(user.password, password)
  if (!ok) {
    await put(failKey, { count: (fails && Date.now() - fails.at < LOCK_MINUTES * 60_000 ? fails.count : 0) + 1, at: Date.now() })
    throw bad
  }
  if (fails) await drop(failKey).catch(() => {})
  if (old) await put(`user:${user.id}`, { ...user, password: await hashPassword(password) })
  // The admin signs in from either account type
  if (user.role !== 'admin' && user.role !== body.role) {
    throw new Refusal(`This account is registered as ${user.role === 'employer' ? 'an Employer' : 'an Applicant'}.`, 409, user.role === 'employer' ? 'is-employer' : 'is-applicant')
  }
  return await signedIn(user)
}

// ── registering ──────────────────────────────────────────────────────────────

const text = (v: unknown, max = 200) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
const textList = (v: unknown) => (Array.isArray(v) ? v.filter(x => typeof x === 'string' && x.trim()).map(x => x.trim().slice(0, 100)).slice(0, 100) : [])

/**
 * Makes an account with an email address (any domain) the email function has proved (a typed-back code, or
 * Google), and signs it in. The app checks the form first; this checks again what
 * matters for safety: the email is proved and unused, the password is long enough,
 * and consent was given.
 */
export async function register(body: Record<string, any>, emailAddress: (input: unknown) => string) {
  const role = body.role === 'employer' ? 'employer' : body.role === 'applicant' ? 'applicant' : ''
  if (!role) throw new Refusal('Choose applicant or employer.')
  const google = body.google === true
  const password = String(body.password || '')
  if (!google && password.length < MIN_PASSWORD) throw new Refusal(`Your password needs at least ${MIN_PASSWORD} characters.`)
  if (!body.consent?.privacy || !body.consent?.terms) throw new Refusal('You must agree to the Privacy Notice and the Terms and Conditions')
  const email = emailAddress(body.email)
  if (await get(`user_by_email:${email}`)) throw new Refusal('Email already registered')
  if (!(await get(`email_verified:${email}`))) throw new Refusal('Please confirm your email address first, with the code we emailed to it.')
  const firstName = text(body.firstName, 60), lastName = text(body.lastName, 60)
  if (role === 'applicant' && (!firstName || !lastName)) throw new Refusal('First name and last name are required')

  const id = crypto.randomUUID()
  const createdAt = new Date().toISOString()
  const record = body.consentRecord || {}
  const consent = { privacyVersion: text(record.privacyVersion, 10), termsVersion: text(record.termsVersion, 10), acceptedAt: createdAt }
  await put(`user:${id}`, { id, role, email, password: google ? null : await hashPassword(password), createdAt, consent })
  await put(`user_by_email:${email}`, { userId: id })
  await drop(`email_verified:${email}`)
  if (role === 'applicant') {
    await put(`applicant_profile:${id}`, {
      userId: id, username: '', firstName, lastName, middleName: text(body.middleName, 60), suffix: text(body.suffix, 10),
      email, emailVerified: true, mobile: text(body.mobile, 20), gender: text(body.gender, 40), disabilityType: text(body.disabilityType, 60),
      skills: textList(body.skills), photoUrl: null,
    })
  } else {
    await put(`employer_profile:${id}`, { userId: id, companyName: text(body.companyName, 120) || email, email })
  }
  return await signedIn({ id, role, email })
}
