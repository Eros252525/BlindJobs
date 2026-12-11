// VI Jobs email: proves a Gmail address is real with a 6-digit code, welcomes new
// accounts, tells people by email when their account is signed in to, and sends each
// new message to the other person's Gmail as well as to their VI Jobs messages.
//
// Runs on Supabase (Deno). It sends through a Gmail account made for VI Jobs,
// using a Google "app password". Secrets, set once with `supabase secrets set`:
//   GMAIL_USER          the VI Jobs Gmail address that sends the emails
//   GMAIL_APP_PASSWORD  its 16-letter app password (not the normal password)
//   CODE_SECRET         any long random text; codes are stored only as HMACs keyed by it
//   SEMAPHORE_API_KEY   (optional) Semaphore SMS API key, for password-reset codes by text
//                       message to applicants' Philippine mobile numbers (semaphore.co)
//   SITE_URL            (optional) the app's address, linked in the welcome email
//   GOOGLE_CLIENT_ID    (optional) the OAuth Client ID of the web client in Google Cloud,
//                       for Sign in with Google (the same one as src/lib/google.ts)
// SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY are provided by Supabase itself.
//
// Actions (POST JSON with an `action` field):
//   send-code    { email }        emails a code, before an account is created
//   verify-code  { email, code }  checks it; on success marks the address as confirmed
//   login-alert  { userId }       emails "your account was just signed in to"
//   welcome      { userId }       emails "your account is ready", once per account
//                (both go only to the account's own address: an employer's Gmail, or an
//                applicant's Gmail once they confirmed it with a code)
//   send-reset   { role?, login, channel: 'sms' | 'email', contact }
//                texts or emails a password-reset code, if `contact` is the mobile
//                number or email saved on the account `login` (username or email);
//                without `role`, `login` is the email and finds the account by itself
//   reset-password { role?, login, code, password }  checks the code, sets the new
//                password; answers { role, login } of the account, for signing in
//   google-sign-in { credential }  checks Google's ID token; answers { user, token } for
//                the account that uses that Gmail, or { newAccount } when none does yet
//
// Accounts and data (accounts.ts, gateway.ts); `session` is the token from signing in:
//   login        { login, password, role }   answers { user, token }
//   register     { role, email, password | google, consent, consentRecord, ...profile }
//                answers { user, token }
//   logout       { session }
//   kv           { session, ops: [{ op: get|set|delete|list, key|prefix, value?, newest? }] }
//                every read and write the app makes, each checked; answers { results }
//   match-profiles { session, jobId }  the applicants a newly posted job may be announced to
import nodemailer from 'npm:nodemailer@6.9.16'
import { Refusal, db, drop, get, put, TABLE } from './store.ts'
import { endAllSessions, endSession, hashPassword, login, register, sessionOf, signedIn } from './accounts.ts'
import { matchProfiles, runBatch } from './gateway.ts'

const CODE_MINUTES = 10
const MAX_TRIES = 5
const RESEND_SECONDS = 60
const ALERT_SECONDS = 60
// Code emails one address (IP) may ask for in an hour, so nobody can use up the Gmail's daily sending limit
const CODES_PER_HOUR = 10
// Spaces removed: Google shows app passwords as "abcd efgh ijkl mnop", and a pasted
// secret easily carries a stray space or line break
const FROM = (Deno.env.get('GMAIL_USER') || '').replace(/\s/g, '')
// Supabase blocks ports 25 and 587 for outgoing mail; 465 (SSL) is allowed
const mailer = nodemailer.createTransport({
  host: 'smtp.gmail.com', port: 465, secure: true,
  auth: { user: FROM, pass: (Deno.env.get('GMAIL_APP_PASSWORD') || '').replace(/\s/g, '') },
})

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
}
const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, 'Content-Type': 'application/json' } })

/** At most CODES_PER_HOUR code emails or texts per hour from one IP address. */
async function limitCodes(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || '').split(',')[0].trim() || 'unknown'
  const key = `send_limit:${ip}`
  const now = Date.now()
  const entry = await get(key)
  const fresh = !entry || now - entry.since > 3_600_000
  if (!fresh && entry.count >= CODES_PER_HOUR) throw new Refusal('Too many codes were asked for from this connection. Please try again in an hour.', 429)
  await put(key, fresh ? { since: now, count: 1 } : { ...entry, count: entry.count + 1 })
}

// ── Gmail addresses (same rules as src/lib/gmail.ts) ──────────────────────────

function gmail(input: unknown): string {
  const name = String(input || '').trim().toLowerCase().replace(/@(gmail|googlemail)\.com$/, '')
  if (!/^[a-z0-9.]{6,30}$/.test(name) || /^\.|\.$|\.\./.test(name)) throw new Refusal('That is not a Gmail address.')
  return `${name}@gmail.com`
}

// ── codes ─────────────────────────────────────────────────────────────────────

const encoder = new TextEncoder()
const secretKey = crypto.subtle.importKey(
  'raw', encoder.encode(Deno.env.get('CODE_SECRET')!), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])

// Stored instead of the code, so reading the table does not reveal it
async function seal(email: string, code: string) {
  const mac = await crypto.subtle.sign('HMAC', await secretKey, encoder.encode(`${email}:${code}`))
  return Array.from(new Uint8Array(mac)).map(b => b.toString(16).padStart(2, '0')).join('')
}

function newCode() {
  const n = crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000
  return String(n).padStart(6, '0')
}

// ── emails: short, plain, large text, the code spaced out for screen readers ──

function page(lines: string[]) {
  return `<div style="font-family:Arial,sans-serif;font-size:18px;line-height:1.6;color:#111;max-width:560px">${
    lines.map(l => `<p>${l}</p>`).join('')}</div>`
}

async function sendCode(email: string) {
  if (await get(`user_by_email:${email}`)) throw new Refusal('An account already uses this Gmail address. Sign in instead.')
  const last = await get(`email_code:${email}`)
  const wait = last ? RESEND_SECONDS - Math.floor((Date.now() - last.sentAt) / 1000) : 0
  if (wait > 0) throw new Refusal(`A code was just sent. You can ask for another in ${wait} seconds.`, 429)

  const code = newCode()
  await put(`email_code:${email}`, { mac: await seal(email, code), sentAt: Date.now(), expiresAt: Date.now() + CODE_MINUTES * 60_000, tries: 0 })
  const spaced = code.split('').join(' ')
  await unlessSent(`email_code:${email}`, () => mailer.sendMail({
    from: `VI Jobs <${FROM}>`, to: email,
    subject: `Your VI Jobs code is ${code}`,
    text: `Your VI Jobs code is ${spaced}.\n\nType it on the VI Jobs page to confirm this is your Gmail address. It works for ${CODE_MINUTES} minutes.\n\nIf you did not ask for this, you can ignore this email.`,
    html: page([
      'Your VI Jobs code is:',
      `<strong style="font-size:32px;letter-spacing:8px">${code}</strong>`,
      `Type it on the VI Jobs page to confirm this is your Gmail address. It works for ${CODE_MINUTES} minutes.`,
      'If you did not ask for this, you can ignore this email.',
    ]),
  }))
}

// A code is stored before it is sent; if sending fails, it is removed again, so the
// next try sends a new one instead of being told (or silently treated as if) one was just sent
async function unlessSent(key: string, send: () => Promise<unknown>) {
  try { await send() } catch (e) { await drop(key).catch(() => {}); throw e }
}

async function verifyCode(email: string, code: unknown) {
  const entry = await get(`email_code:${email}`)
  if (!entry || Date.now() > entry.expiresAt) throw new Refusal('That code has expired. Ask for a new one.')
  if (entry.tries >= MAX_TRIES) throw new Refusal('Too many wrong tries. Ask for a new code.')
  const typed = String(code || '').replace(/\D/g, '')
  if (typed.length !== 6 || (await seal(email, typed)) !== entry.mac) {
    const left = MAX_TRIES - entry.tries - 1
    await put(`email_code:${email}`, { ...entry, tries: entry.tries + 1 })
    throw new Refusal(left > 0
      ? `That code is not right. Check the email and try again (${left} ${left === 1 ? 'try' : 'tries'} left).`
      : 'That code is not right, and that was the last try. Ask for a new code.')
  }
  await drop(`email_code:${email}`)
  await put(`email_verified:${email}`, { verifiedAt: new Date().toISOString() })
}

/**
 * The account `userId` and the address its emails go to, or null when it has none:
 * an employer's Gmail, or an applicant's added Gmail once confirmed with a code.
 */
async function accountAddress(userId: unknown) {
  const id = String(userId || '')
  const user = id && await get(`user:${id}`)
  if (!user) return null
  if (user.email) return { user, email: String(user.email).trim().toLowerCase() }
  const profile = user.role === 'applicant' ? await get(`applicant_profile:${user.id}`) : null
  const email = profile?.emailVerified && profile.email ? String(profile.email).trim().toLowerCase() : ''
  return email ? { user, email } : null
}

async function loginAlert(userId: unknown, req: Request) {
  // Only to the account's own address, and at most once a minute, so this cannot be used to flood an inbox
  const account = await accountAddress(userId)
  if (!account) return
  const { email } = account
  const key = `login_alert:${account.user.id}`
  const last = await get(key)
  if (last && Date.now() - last.sentAt < ALERT_SECONDS * 1000) return
  await put(key, { sentAt: Date.now() })

  const when = new Date().toLocaleString('en-PH', { timeZone: 'Asia/Manila', dateStyle: 'full', timeStyle: 'short' })
  const device = describeDevice(req.headers.get('user-agent') || '')
  await mailer.sendMail({
    from: `VI Jobs <${FROM}>`, to: email,
    subject: 'New sign-in to your VI Jobs account',
    text: `Your VI Jobs account was just signed in to.\n\nWhen: ${when} (Philippine time)\nDevice: ${device}\n\nIf this was you, there is nothing to do.\nIf it was not you, reply to this email straight away so we can help you secure your account.`,
    html: page([
      'Your VI Jobs account was just signed in to.',
      `<strong>When:</strong> ${when} (Philippine time)<br><strong>Device:</strong> ${device}`,
      'If this was you, there is nothing to do.',
      'If it was not you, reply to this email straight away so we can help you secure your account.',
    ]),
  })
}

async function welcome(userId: unknown) {
  // Once per account, ever, so asking again sends nothing
  const account = await accountAddress(userId)
  if (!account) return
  const { user, email } = account
  const key = `welcome_sent:${user.id}`
  if (await get(key)) return
  await put(key, { sentAt: Date.now() })

  const signIn = user.email || user.username
  const site = Deno.env.get('SITE_URL') || ''
  await mailer.sendMail({
    from: `VI Jobs <${FROM}>`, to: email,
    subject: 'Welcome to VI Jobs',
    text: `Welcome to VI Jobs. Your account is ready.\n\nYou sign in with: ${signIn}${site ? `\nSign in at: ${site}` : ''}\n\nMessages sent to you on VI Jobs, codes for a forgotten password, and an alert each time your account is signed in to, will be sent to this address.\n\nIf you did not make this account, reply to this email and we will help.`,
    html: page([
      'Welcome to VI Jobs. Your account is ready.',
      `<strong>You sign in with:</strong> ${signIn}${site ? `<br><strong>Sign in at:</strong> <a href="${site}">${site}</a>` : ''}`,
      'Messages sent to you on VI Jobs, codes for a forgotten password, and an alert each time your account is signed in to, will be sent to this address.',
      'If you did not make this account, reply to this email and we will help.',
    ]),
  })
}

// ── messages: a copy of each new message goes to the other person's Gmail ─────

// Message emails one person may get in an hour; more than that and they are clearly
// chatting in the app already. Keeps one busy conversation from using up the Gmail's
// daily sending limit (about 500).
const MESSAGE_EMAILS_PER_HOUR = 30

const escapeHtml = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/** The sender's name as VI Jobs knows it (never the name the browser sent): a person's name, or a company's. */
async function displayName(userId: string) {
  const user = await get(`user:${userId}`)
  if (user?.role === 'applicant') {
    const p = await get(`applicant_profile:${userId}`)
    const name = p && `${p.firstName || ''} ${p.lastName || ''}`.trim()
    if (name) return name
  }
  if (user?.role === 'employer') {
    const company = (await get(`employer_profile:${userId}`))?.companyName
    if (company) return company
  }
  return 'Someone on VI Jobs'
}

/**
 * Emails a new message to everyone else in its conversation who has an address
 * (an employer's Gmail, or an applicant's Gmail once confirmed). The message is
 * already saved and shown in the app; a failed email is only logged.
 */
async function emailNewMessage(convId: string, message: any) {
  const conv = await get(`conversation:${convId}`)
  if (!conv) return
  const senderId = String(message.senderId || '')
  const to = [conv.applicantId, conv.employerId].filter((id: unknown) => id && id !== senderId)
  if (!to.length) return
  const from = await displayName(senderId)
  const text = String(message.text || '').slice(0, 5000)
  const site = (Deno.env.get('SITE_URL') || '').replace(/\/?$/, '/')
  // A photo or document sent with it is attached to the email (saved just before the message)
  const file = message.file ? await get(`message_file:${convId}:${message.id}`) : null
  const data = typeof file?.dataUrl === 'string' ? file.dataUrl.match(/^data:([^;,]+);base64,(.*)$/s) : null
  const attachments = data ? [{ filename: String(file.name || 'file'), content: data[2], encoding: 'base64', contentType: data[1] }] : []
  const description = String(message.file?.description || '').slice(0, 500)
  const fileLine = data
    ? `${data[1].startsWith('image/') ? 'Photo' : 'File'} attached: ${file.name}${description ? `. Description: ${description}` : ''}`
    : message.file ? `A file was sent with this message (${message.file.name || 'file'}); open VI Jobs to get it.` : ''
  for (const id of to) {
    const account = await accountAddress(id)
    if (!account) continue
    const key = `message_emails:${id}`
    const entry = await get(key)
    const fresh = !entry || Date.now() - entry.since > 3_600_000
    if (!fresh && entry.count >= MESSAGE_EMAILS_PER_HOUR) continue
    await put(key, fresh ? { since: Date.now(), count: 1 } : { ...entry, count: entry.count + 1 })

    const link = site !== '/' ? `${site}${account.user.role === 'employer' ? 'employer/messages' : 'messages'}` : ''
    const about = conv.jobTitle ? ` about ${conv.jobTitle}` : ''
    await mailer.sendMail({
      from: `VI Jobs <${FROM}>`, to: account.email,
      subject: `New message from ${from} on VI Jobs`,
      text: `${from} sent you a message on VI Jobs${about}:\n\n${[text, fileLine].filter(Boolean).join('\n\n')}\n\nTo answer, open your messages on VI Jobs${link ? `: ${link}` : '.'}\nReplying to this email does not reach ${from}.`,
      html: page([
        `<strong>${escapeHtml(from)}</strong> sent you a message on VI Jobs${escapeHtml(about)}:`,
        ...(text ? [`<span style="white-space:pre-wrap">${escapeHtml(text)}</span>`] : []),
        ...(fileLine ? [`<strong>${escapeHtml(fileLine)}</strong>`] : []),
        `To answer, open your messages on VI Jobs${link ? `: <a href="${link}">${link}</a>` : '.'}`,
        `Replying to this email does not reach ${escapeHtml(from)}.`,
      ]),
      attachments,
    }).catch(e => console.error('message email failed', e))
  }
}

/** Runs `work` after the answer is sent, so saving a message never waits for Gmail. */
function afterReply(work: Promise<unknown>) {
  const runtime = (globalThis as any).EdgeRuntime
  if (runtime?.waitUntil) runtime.waitUntil(work)
  else work.catch(() => {})
}

function describeDevice(ua: string) {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : 'a web browser'
  const system = /Android/.test(ua) ? 'Android' : /iPhone|iPad/.test(ua) ? 'iPhone or iPad' : /Windows/.test(ua) ? 'Windows' : /Mac OS/.test(ua) ? 'Mac' : /Linux/.test(ua) ? 'Linux' : 'an unknown device'
  return `${browser} on ${system}`
}

// ── password reset ────────────────────────────────────────────────────────────
// A forgotten password is reset with a 6-digit code sent to what the account already
// has: the applicant's Philippine mobile number (older username accounts may have no email),
// or an email address. The person types the number or address themselves, and the
// answer is the same whether or not it matched, so the page never reveals whether an
// account exists or what its number is.

const SMS_KEY = Deno.env.get('SEMAPHORE_API_KEY') || ''
const MIN_PASSWORD = 8

/** The 10 digits after +63 of a Philippine mobile number, or null (same rules as src/lib/phone.ts). */
function phMobile(input: unknown): string | null {
  const raw = String(input || '').trim()
  if (!raw || /[^\d\s()+.-]/.test(raw)) return null
  const digits = raw.replace(/\D/g, '')
  const local = raw.startsWith('+') || digits.startsWith('63')
    ? (digits.startsWith('63') ? digits.slice(2) : null)
    : digits.startsWith('0') ? digits.slice(1) : digits
  return local && /^9\d{9}$/.test(local) ? local : null
}

/**
 * The account using this email: one that signs in with it, or else an applicant who
 * has it on their profile (only once confirmed, with `confirmedOnly`).
 */
async function accountByEmail(email: string, confirmedOnly: boolean) {
  let ref = await get(`user_by_email:${email}`)
  if (!ref) {
    let query = db.from(TABLE).select('key').like('key', 'applicant_profile:%').eq('value->>email', email)
    if (confirmedOnly) query = query.eq('value->>emailVerified', 'true')
    const { data, error } = await query.limit(1)
    if (error) throw new Error(error.message)
    if (data?.[0]) ref = { userId: String(data[0].key).slice('applicant_profile:'.length) }
  }
  return ref ? await get(`user:${ref.userId}`) : null
}

/**
 * The account a reset is asked for, or null. `login` is an applicant's username or an
 * email address. Without `role` (the Forgot password page asks only for the Gmail), the
 * account is found by that address alone, whichever kind it is.
 */
async function findAccount(role: unknown, login: unknown) {
  const typed = String(login || '').trim().toLowerCase()
  if (!typed || (role !== undefined && role !== 'applicant' && role !== 'employer')) return null
  const user = role === undefined
    ? (typed.includes('@') ? await accountByEmail(typed, true) : null)
    : await (async () => {
      const ref = (!typed.includes('@') && await get(`user_by_username:${typed}`)) || await get(`user_by_email:${typed}`)
      return ref && await get(`user:${ref.userId}`)
    })()
  if (!user || (role !== undefined && user.role !== role)) return null
  const profile = user.role === 'applicant' ? await get(`applicant_profile:${user.id}`) : null
  return { user, profile }
}

async function sendSms(mobile: string, message: string) {
  const res = await fetch('https://api.semaphore.co/api/v4/messages', {
    method: 'POST',
    body: new URLSearchParams({ apikey: SMS_KEY, number: `0${mobile}`, message }),
  })
  if (!res.ok) throw new Error(`Semaphore answered ${res.status}: ${await res.text()}`)
}

async function sendReset(body: Record<string, unknown>) {
  const channel = body.channel === 'sms' ? 'sms' : 'email'
  // Said before any lookup, so it tells nothing about the account
  if (channel === 'sms' && !SMS_KEY) throw new Refusal('Codes by text message are not set up yet. Choose email, or ask VI Jobs for help.', 503)
  const account = await findAccount(body.role, body.login)
  if (!account) return
  const { user, profile } = account
  let to = ''
  if (channel === 'sms') {
    const typed = phMobile(body.contact)
    if (typed && typed === phMobile(profile?.mobile)) to = typed
  } else {
    const typed = String(body.contact || '').trim().toLowerCase()
    // an applicant's added email only once they confirmed it with a code, so a typo never gets codes
    const known = [user.email, profile?.emailVerified ? profile.email : ''].filter(Boolean).map((e: string) => e.trim().toLowerCase())
    if (typed && known.includes(typed)) to = typed
  }
  if (!to) return

  const key = `reset_code:${user.id}`
  const last = await get(key)
  if (last && Date.now() - last.sentAt < RESEND_SECONDS * 1000) return // one code a minute, silently
  const code = newCode()
  await put(key, { mac: await seal(user.id, code), sentAt: Date.now(), expiresAt: Date.now() + CODE_MINUTES * 60_000, tries: 0 })
  const spaced = code.split('').join(' ')
  await unlessSent(key, () => channel === 'sms'
    ? sendSms(to, `VI Jobs: your code to reset your password is ${spaced}. It works for ${CODE_MINUTES} minutes. Do not share it with anyone.`)
    : mailer.sendMail({
      from: `VI Jobs <${FROM}>`, to,
      subject: `Your VI Jobs password reset code is ${code}`,
      text: `Your code to reset your VI Jobs password is ${spaced}.\n\nIt works for ${CODE_MINUTES} minutes. Do not share it with anyone.\n\nIf you did not ask for this, you can ignore this email: your password has not changed.`,
      html: page([
        'Your code to reset your VI Jobs password is:',
        `<strong style="font-size:32px;letter-spacing:8px">${code}</strong>`,
        `It works for ${CODE_MINUTES} minutes. Do not share it with anyone.`,
        'If you did not ask for this, you can ignore this email: your password has not changed.',
      ]),
    }))
}

async function resetPassword(body: Record<string, unknown>) {
  const password = String(body.password || '')
  if (password.length < MIN_PASSWORD) throw new Refusal(`The new password needs at least ${MIN_PASSWORD} characters.`)
  const wrong = 'That code is not right, or it has expired. Check it, or ask for a new code.'
  const account = await findAccount(body.role, body.login)
  if (!account) throw new Refusal(wrong)
  const key = `reset_code:${account.user.id}`
  const entry = await get(key)
  if (!entry || Date.now() > entry.expiresAt) throw new Refusal(wrong)
  if (entry.tries >= MAX_TRIES) throw new Refusal('Too many wrong tries. Ask for a new code.')
  const typed = String(body.code || '').replace(/\D/g, '')
  if (typed.length !== 6 || (await seal(account.user.id, typed)) !== entry.mac) {
    await put(key, { ...entry, tries: entry.tries + 1 })
    throw new Refusal(wrong)
  }
  await drop(key)
  await put(`user:${account.user.id}`, { ...account.user, password: await hashPassword(password), passwordChangedAt: new Date().toISOString() })
  // Signed out everywhere, and the wrong-password count starts again
  await endAllSessions(account.user.id)
  await drop(`login_fail:${account.user.id}`).catch(() => {})
  // What the sign-in page fills in next: the right account type, and what they sign in with
  return { role: account.user.role, login: account.user.email || account.user.username }
}

// ── Sign in with Google ───────────────────────────────────────────────────────
// Google's button gives the browser an ID token saying which Gmail the person proved
// they own. Google itself checks the token here (signature, expiry); then it must be
// meant for VI Jobs (aud) and the address confirmed. With no account yet, the Gmail
// is marked proved, as a typed-back code would, and the person goes on to register
// without a code or a password; consent and the profile are still asked there.

const GOOGLE_CLIENT_ID = Deno.env.get('GOOGLE_CLIENT_ID') || ''

async function googleSignIn(credential: unknown, req: Request) {
  if (!GOOGLE_CLIENT_ID) throw new Refusal('Sign in with Google is not set up yet. Sign in with your password instead.', 503)
  const res = await fetch(`https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(String(credential || ''))}`)
  const claims = res.ok ? await res.json() : null
  const fromGoogle = claims && ['accounts.google.com', 'https://accounts.google.com'].includes(claims.iss)
  const confirmed = claims?.email_verified === true || claims?.email_verified === 'true'
  if (!fromGoogle || claims.aud !== GOOGLE_CLIENT_ID || !confirmed || !claims.email) {
    throw new Refusal('Google could not confirm your account. Please try again.', 401)
  }
  const email = String(claims.email).trim().toLowerCase()

  // An account registered with this address (employers, and applicants from before
  // usernames), or else an applicant who added it to their profile
  const user = await accountByEmail(email, false)
  // The person proved they own this address, so saying no account uses it reveals nothing
  if (!user) {
    // VI Jobs accounts use Gmail only (the codes and alerts are sent to Gmail)
    if (!/@gmail\.com$/.test(email)) throw new Refusal(`No VI Jobs account uses ${email}, and new accounts need a Gmail address. Choose a Gmail account in Google.`, 404)
    await put(`email_verified:${email}`, { verifiedAt: new Date().toISOString(), by: 'google' })
    return { newAccount: { email, firstName: String(claims.given_name || ''), lastName: String(claims.family_name || '') } }
  }

  if (user.role === 'applicant') {
    const p = await get(`applicant_profile:${user.id}`)
    // Google has just proved the profile's Gmail, so it counts as confirmed
    if (p && String(p.email || '').trim().toLowerCase() === email && !p.emailVerified) await put(`applicant_profile:${user.id}`, { ...p, emailVerified: true })
  }
  // As with a password sign-in; never stops the sign-in
  await loginAlert(user.id, req).catch(e => console.error('Sign-in alert not sent:', e))
  return await signedIn(user)
}

// ── entry ─────────────────────────────────────────────────────────────────────

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS })
  if (req.method !== 'POST') return reply({ error: 'Use POST.' }, 405)
  try {
    const body = await req.json()
    switch (body.action) {
      case 'kv': return reply({ ok: true, results: await runBatch(await sessionOf(body.session), body.ops,
        (convId, message) => afterReply(emailNewMessage(convId, message).catch(e => console.error('message email failed', e)))) })
      case 'login': return reply({ ok: true, ...await login(body) })
      case 'register': return reply({ ok: true, ...await register(body, gmail) })
      case 'logout': await endSession(body.session); return reply({ ok: true })
      case 'match-profiles': return reply({ ok: true, profiles: await matchProfiles(await sessionOf(body.session), body.jobId) })
      case 'google-sign-in': return reply({ ok: true, ...await googleSignIn(body.credential, req) })
      case 'reset-password': return reply({ ok: true, ...await resetPassword(body) })
    }
    switch (body.action) {
      case 'send-code': { const email = gmail(body.email); await limitCodes(req); await sendCode(email); break }
      case 'verify-code': await verifyCode(gmail(body.email), body.code); break
      case 'login-alert': await loginAlert(body.userId, req); break
      case 'welcome': await welcome(body.userId); break
      case 'send-reset': await limitCodes(req); await sendReset(body); break
      default: throw new Refusal('Unknown action.')
    }
    return reply({ ok: true })
  } catch (e) {
    if (e instanceof Refusal) return reply({ error: e.message, code: e.code }, e.status)
    console.error(e)
    return reply({ error: 'VI Jobs could not do that right now. Please try again in a minute.' }, 500)
  }
})
