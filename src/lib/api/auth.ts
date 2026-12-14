// Registering, signing in and signing out. The server checks the password and keeps
// the accounts (supabase/functions/blindjobs-email/accounts.ts); the browser never sees
// a password hash. Signing in gives a session token, kept for the tab (client.ts).
import { consentRecord } from '@/lib/documents/legal'
import { normalizeUsername } from '@/lib/username'
import { emailAddress, emailProblem, nameProblem, passwordProblem } from '@/lib/validation'
import { mobileProblem, phMobile } from '@/lib/phone'
import { t } from '@/lib/i18n'
import type { User } from '@/types'
import { callServer, kvGet, ServerError, setSessionToken } from './client'
import { sendLoginAlert, sendWelcome } from './email'

// ── Auth ──────────────────────────────────────────────────────────────────────

// Users type either "name" or a full "name@domain" into the username box, with
// stray spaces/capitals. Normalize to one canonical lowercase email. A bare name is
// still tried as a Gmail, for older accounts that signed in with only that part.
function normalizeEmail(input: string): string {
  const v = (input || '').trim().toLowerCase()
  return v.includes('@') ? v : `${v}@gmail.com`
}

/** False when an account already uses this email (the server answers only whether one does). */
export async function emailAvailable(email: string): Promise<boolean> {
  const raw = email || ''
  const candidates = [...new Set([normalizeEmail(raw), `${raw.trim().toLowerCase()}@gmail.com`])]
  for (const e of candidates) if (await kvGet(`user_by_email:${e}`)) return false
  return true
}

/**
 * False when an applicant already has this username, or when it would clash with
 * an older account that signs in by typing only the part of its Gmail before the @.
 */
export async function usernameAvailable(username: string): Promise<boolean> {
  const name = normalizeUsername(username)
  return !(await kvGet(`user_by_username:${name}`)) && !(await kvGet(`user_by_email:${name}@gmail.com`))
}

// The server's refusals, in the words the app shows (and translates)
function signInError(e: unknown): Error {
  if (!(e instanceof ServerError)) return e as Error
  if (e.code === 'bad-sign-in') return new Error(t('Email, username or password is incorrect.'))
  if (e.code === 'is-employer') return new Error(t('This account is registered as an Employer. Select "Employer" and try again.'))
  if (e.code === 'is-applicant') return new Error(t('This account is registered as an Applicant. Select "Applicant" and try again.'))
  return new Error(t(e.message))
}

/** Keeps the session the server started, and answers the signed-in user. */
function signedIn(answer: { user: User; token: string }): User {
  setSessionToken(answer.token)
  return answer.user
}

/**
 * Makes an account with a proved email address of any domain (`optionalEmail` for
 * applicants, `emailUsername` for employers) and signs it in. With `google: true` it is
 * the address Google proved, and no password: the person signs in with Google, and can
 * set a password later with Forgot password. The form is checked here first; the server
 * checks again what matters for safety (the email is proved and unused, the password, consent).
 */
export async function register(body: Record<string, any>) {
  const { role, emailUsername, optionalEmail, password, firstName, lastName, middleName, suffix, mobile, gender, disabilityType, skills, companyName, consent, google } = body
  if (!google) {
    if (!password) throw new Error(t('Please fill in: {fields}.', { fields: t('Password') }))
    const weak = passwordProblem(password)
    if (weak) throw new Error(weak)
  }
  // No account without consent, whatever the form did (Data Privacy Act, RA 10173)
  if (!consent?.privacy || !consent?.terms) throw new Error('You must agree to the Privacy Notice and the Terms and Conditions')
  const input = role === 'applicant' ? optionalEmail : emailUsername
  if (!input?.trim()) throw new Error('Email address is required')
  const problem = emailProblem(input)
  if (problem) throw new Error(problem)
  if (role === 'applicant') {
    if (!firstName?.trim() || !lastName?.trim()) throw new Error('First name and last name are required')
    const badMobile = mobileProblem(mobile)
    if (badMobile) throw new Error(badMobile)
    const tooLong = nameProblem('First name', firstName) || nameProblem('Middle name', middleName) || nameProblem('Last name', lastName)
    if (tooLong) throw new Error(tooLong)
  }
  try {
    const user = signedIn(await callServer('register', {
      role, email: emailAddress(input), password: google ? undefined : password, google: !!google,
      consent: { privacy: !!consent.privacy, terms: !!consent.terms }, consentRecord: consentRecord(),
      firstName, lastName, middleName, suffix, gender, disabilityType, skills, companyName,
      mobile: role === 'applicant' ? phMobile(mobile) ?? '' : undefined,
    }))
    sendWelcome(user.id)
    return user
  } catch (e) { throw signInError(e) }
}

export async function login(emailOrUsername: string, password: string, role: string): Promise<User> {
  if (!emailOrUsername.trim() || !password) throw new Error(t('Please fill in: {fields}.', { fields: `${t('Email or username')}, ${t('Password')}` }))
  let user: User
  try { user = signedIn(await callServer('login', { login: emailOrUsername, password, role })) }
  catch (e) { throw signInError(e) }
  // The email alert goes to the account's own address; the server decides which
  if (user.role !== 'admin') sendLoginAlert(user.id)
  return user
}

/** Ends the session on the server too, so the token can never be used again. */
export async function logout() {
  await callServer('logout').catch(() => {})
  setSessionToken(null)
}
