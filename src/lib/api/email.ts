// What the blindjobs-email Edge Function (supabase/functions/blindjobs-email) does:
// the code that proves an email address is real, the welcome email, the new sign-in
// alert, password reset, and checking a Sign in with Google.
// The Gmail password and the codes stay on the server; the browser only asks.
import { t } from '@/lib/i18n'
import type { GoogleSignUp, Role, User } from '@/types'
import { FUNCTION, setSessionToken, supabase } from './client'

/** The function's answer; throws its refusal in words to show. `offline` replaces the no-answer message. */
async function call(action: string, body: Record<string, unknown>, offline?: string): Promise<any> {
  const { data, error } = await supabase.functions.invoke(FUNCTION, { body: { action, ...body } })
  if (!error) return data
  const response: Response | undefined = (error as any).context instanceof Response ? (error as any).context : undefined
  // Supabase's own answer when the function was never deployed (see README, "Email")
  if (response?.status === 404 && !(await response.clone().json().catch(() => null))?.error) {
    throw new Error(t('VI Jobs cannot send codes yet: this service has not been set up. Please try again later, or ask VI Jobs for help.'))
  }
  // No answer at all: offline, or the service is not set up (an undeployed function also
  // fails this way in the browser), so the message names both instead of blaming the connection
  if (!response) throw new Error(offline || t('VI Jobs could not send the code. Check your internet connection and try again. If it keeps happening, this service may not be set up yet: please ask VI Jobs for help.'))
  // The function answers refusals with { error: "words to show the user" }
  let message = ''
  try { message = (await response.json())?.error ?? '' } catch { /* not JSON */ }
  throw new Error(message || t('The code could not be sent right now. Please try again in a minute.'))
}

/** Emails a 6-digit code to an email address (any domain) that has no account yet. */
export const sendEmailCode = (email: string) => call('send-code', { email })

/** Checks the code; on success the address may be used to register. */
export const verifyEmailCode = (email: string, code: string) => call('verify-code', { email, code })

/**
 * Nothing to do any more: the server uses up its "this address was proved" mark itself
 * when the profile saves the address as confirmed (gateway.ts, guardEmailVerified).
 */
export const clearEmailVerified = (_email: string) => Promise.resolve()

/**
 * Emails "your account was just signed in to", to the account's email or its confirmed
 * email (the server decides). Never blocks signing in: a failure is only logged.
 */
export function sendLoginAlert(userId: string) {
  call('login-alert', { userId }).catch(e => console.warn('Sign-in alert not sent:', e.message))
}

/**
 * Emails "your account is ready", once per account: an employer when the account is
 * made, an applicant when they confirm an email. A failure is only logged.
 */
export function sendWelcome(userId: string) {
  call('welcome', { userId }).catch(e => console.warn('Welcome email not sent:', e.message))
}

// ── Forgot password ───────────────────────────────────────────────────────────

/**
 * Emails a 6-digit reset code to `email`, if an account signs in with it or an applicant
 * confirmed it on their profile. The server answers the same either way, so this never
 * tells whether an account uses it. (The server can also text codes; nothing asks it to.)
 */
export const sendResetCode = (email: string) => call('send-reset', { login: email, channel: 'email', contact: email })

/** Sets a new password with the emailed code; answers the account's type and what it signs in with. */
export async function resetPassword(email: string, code: string, password: string): Promise<{ role: Role; login: string }> {
  const data = await call('reset-password', { login: email, code, password })
  return { role: data.role, login: data.login }
}

// ── Sign in with Google ───────────────────────────────────────────────────────

/**
 * Signs in to the account that uses the email Google's button proved, with the ID token
 * it gave. The server checks the token with Google; nothing is trusted from the browser.
 * With no account yet, answers who Google proved instead, and the server marks that
 * email as confirmed so `register` accepts it without a code.
 */
export async function signInWithGoogle(credential: string): Promise<{ user: User } | { newAccount: Omit<GoogleSignUp, 'role'> }> {
  const data = await call('google-sign-in', { credential },
    t('Could not reach VI Jobs to finish signing in with Google. Check your internet connection and try again.'))
  if (data.newAccount) return { newAccount: data.newAccount }
  setSessionToken(data.token)
  return { user: data.user }
}
