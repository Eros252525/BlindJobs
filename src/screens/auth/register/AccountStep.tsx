import { useState, type FormEvent, type RefObject } from 'react'
import { api } from '@/lib/api'
import type { Consent } from '@/lib/documents/legal'
import { t, useLang } from '@/lib/i18n'
import { mobileDigits, mobileProblem } from '@/lib/phone'
import { emailAddress, emailProblem, focusFirst, missingFields, missingMessage, NAME_MAX, nameProblem, PASSWORD_MIN, passwordProblem } from '@/lib/validation'
import { AuthShell } from '@/components/auth/AuthShell'
import { EmailCodeForm } from '@/components/auth/EmailCodeForm'
import { ConsentFields, consentMessage, untickedConsent } from '@/components/legal/ConsentFields'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { FormField } from '@/components/ui/FormField'
import { PasswordInput } from '@/components/ui/PasswordInput'
import { Spinner } from '@/components/ui/Spinner'
import { STEPS, type AccountForm } from './steps'

const ERROR_ID = 'reg-app-error'

/**
 * Registration step 1: first, middle and last name, mobile number, email address (any
 * domain), password, and the two consent boxes. The email is the account's sign-in, and
 * one account per email; it is confirmed here with an emailed code before step 2, so a
 * forgotten password can be reset with it even before the first sign-in.
 * The mobile number is asked now because applying needs it.
 */
export function AccountStep({ headingRef, google, form, consent, provedEmail, onForm, onConsent, onProved, onContinue, onBack }: {
  headingRef: RefObject<HTMLHeadingElement | null>
  /** Arrived from Sign in with Google: `form.email` is the confirmed address they sign in with, so there is no password or code. */
  google: boolean
  form: AccountForm; consent: Consent
  /** The email already confirmed with a code in this registration, so coming back to this step does not ask again. */
  provedEmail: string
  onForm: (f: AccountForm) => void; onConsent: (c: Consent) => void
  onProved: (email: string) => void
  onContinue: () => void
  /** Back to the sign-in screen. */
  onBack: () => void
}) {
  useLang()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState<Set<string>>(new Set())
  // The address the last code went to: the code box shows while it is set
  const [codeSentTo, setCodeSentTo] = useState('')
  const [awaitingCode, setAwaitingCode] = useState(false)

  const set = (k: keyof AccountForm, v: string) => onForm({ ...form, [k]: v })
  // aria-invalid + a pointer to the error message, only on fields that failed
  const describe = (id: string, ...help: string[]) => [...help, invalid.has(id) ? ERROR_ID : ''].filter(Boolean).join(' ') || undefined
  const fail = (id: string, message: string) => {
    setInvalid(new Set([id])); setError(message)
    document.getElementById(id)?.focus()
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (loading) return
    const missing = missingFields([
      { id: 'reg-first', label: t('First name'), value: form.firstName },
      { id: 'reg-last', label: t('Last name'), value: form.lastName },
      { id: 'reg-mobile', label: t('Mobile number'), value: form.mobile },
      ...(google ? [] : [
        { id: 'reg-email', label: t('Email address'), value: form.email },
        { id: 'reg-password', label: t('Password'), value: form.password },
      ]),
    ])
    if (!missing.length) {
      // the boxes stop at NAME_MAX characters, so this catches only a pasted-in name
      const tooLong = ([['reg-first', t('First name'), form.firstName], ['reg-middle', t('Middle name'), form.middleName], ['reg-last', t('Last name'), form.lastName]] as const)
        .find(([, label, v]) => nameProblem(label, v))
      if (tooLong) { fail(tooLong[0], nameProblem(tooLong[1], tooLong[2])!); return }
      const badMobile = mobileProblem(form.mobile)
      if (badMobile) { fail('reg-mobile', badMobile); return }
      if (!google) {
        const badEmail = emailProblem(form.email)
        if (badEmail) { fail('reg-email', badEmail); return }
        const weak = passwordProblem(form.password)
        if (weak) { fail('reg-password', weak); return }
      }
    }
    // consent is checked once the fields are complete, so the error names one thing at a time
    const unticked = missing.length ? [] : untickedConsent('reg-consent', consent)
    setInvalid(new Set([...missing, ...unticked].map(f => f.id)))
    if (missing.length) { setError(missingMessage(missing)); focusFirst(missing); return }
    if (unticked.length) { setError(consentMessage(unticked)); focusFirst(unticked); return }
    setError('')
    const email = emailAddress(form.email)
    if (google || email === provedEmail) { onContinue(); return }
    // A code went to this address a moment ago: show its box again instead of a "wait a minute" error
    if (email === codeSentTo) { setAwaitingCode(true); return }
    setLoading(true)
    try {
      // Asked now, not at the end: nobody should answer every question to learn the email is taken
      if (!(await api.emailAvailable(email))) {
        fail('reg-email', t('An account already uses {email}. Sign in with it instead, or use "Forgot your password?" on the sign-in page.', { email }))
        return
      }
      await api.sendEmailCode(email)
      setCodeSentTo(email); setAwaitingCode(true)
    } catch (e: any) { setError(e.message) }
    finally { setLoading(false) }
  }

  if (awaitingCode) {
    return (
      <AuthShell width="max-w-md" braille showcase={t('Confirm your email address')}>
        <EmailCodeForm email={codeSentTo} translate
          onVerified={() => { onProved(codeSentTo); setAwaitingCode(false); onContinue() }}
          onChangeEmail={() => { setAwaitingCode(false); requestAnimationFrame(() => document.getElementById('reg-email')?.focus()) }} />
      </AuthShell>
    )
  }

  const nameField = (id: string, key: 'firstName' | 'middleName' | 'lastName', label: string, autoComplete: string, required: boolean) => (
    <FormField id={id} label={label} required={required}>
      <input id={id} className="input" type="text" autoComplete={autoComplete} required={required} maxLength={NAME_MAX}
        value={form[key]} onChange={(e) => set(key, e.target.value)}
        aria-invalid={invalid.has(id)} aria-describedby={describe(id, 'reg-name-help')} />
    </FormField>
  )

  return (
    <AuthShell width="max-w-md" braille showcase={t('Register as applicant')}>
      <h1 ref={headingRef} tabIndex={-1} className="text-3xl font-bold text-gray-900 focus:outline-none">{t('Register as applicant')}</h1>
      {google ? (
        <p role="status" className="mt-3 rounded-lg border-2 border-green-700 bg-green-50 p-3 text-gray-900">
          <strong>{t('Google confirmed {email}.', { email: form.email })}</strong>{' '}
          {t('Step 1 of {n}. No account uses it yet, so you are creating one. You will sign in with Google: there is no username or password to make. After this come your skills and work preferences.', { n: STEPS.length })}
        </p>
      ) : (
        <p className="mt-2 text-gray-700">
          {t('Step 1 of {n}. You sign in with your email address and a password. We email a code to it to confirm it is yours. After this come your skills and work preferences. Your account is created at the end.', { n: STEPS.length })}
        </p>
      )}
      <form className="mt-6 space-y-5" onSubmit={submit} noValidate>
        <fieldset className="space-y-4">
          <legend className="field-label">{t('Your name')}</legend>
          <p id="reg-name-help" className="text-sm text-gray-600 -mt-1">{t('As on your ID. Up to {n} characters each.', { n: NAME_MAX })}</p>
          {nameField('reg-first', 'firstName', t('First name'), 'given-name', true)}
          {nameField('reg-middle', 'middleName', t('Middle name'), 'additional-name', false)}
          {nameField('reg-last', 'lastName', t('Last name'), 'family-name', true)}
        </fieldset>
        <FormField id="reg-mobile" label={t('Mobile number')} required>
          <p id="reg-mobile-help" className="text-sm text-gray-600 mb-2">{t('Employers call you on it.')}</p>
          <div className="flex">
            <span id="reg-mobile-prefix" className="flex items-center px-2 border border-r-0 border-gray-500 rounded-l-md bg-gray-50 text-gray-600 text-sm">+63</span>
            <input id="reg-mobile" className="input rounded-l-none flex-1 min-w-0" type="tel" inputMode="numeric" autoComplete="tel-national" required
              placeholder={t('e.g., 9171234567')} value={form.mobile} onChange={(e) => set('mobile', mobileDigits(e.target.value))}
              aria-invalid={invalid.has('reg-mobile')} aria-describedby={describe('reg-mobile', 'reg-mobile-prefix', 'reg-mobile-help')} />
          </div>
        </FormField>
        {google ? (
          <FormField id="reg-email" label={t('Email address')}>
            <p id="reg-email-help" className="text-sm text-gray-600 mb-2">{t('Confirmed by Google. You sign in with it, and codes for a forgotten password go to it.')}</p>
            <input id="reg-email" className="input bg-gray-50" value={form.email} readOnly aria-describedby="reg-email-help" />
          </FormField>
        ) : (<>
          <FormField id="reg-email" label={t('Email address')} required>
            <p id="reg-email-help" className="text-sm text-gray-600 mb-2">{t('Any email address, such as Gmail, Yahoo or Outlook. You sign in with it. Codes for a forgotten password go to it, so use one you can open.')}</p>
            <input id="reg-email" className="input" type="email" inputMode="email" autoComplete="email" autoCapitalize="none" spellCheck={false} required
              placeholder={t('e.g., juan.cruz@gmail.com')} value={form.email} onChange={(e) => set('email', e.target.value)}
              aria-invalid={invalid.has('reg-email')} aria-describedby={describe('reg-email', 'reg-email-help')} />
          </FormField>
          <FormField id="reg-password" label={t('Password')} required>
            <p id="reg-password-help" className="text-sm text-gray-600 mb-2">{t('At least {n} characters.', { n: PASSWORD_MIN })}</p>
            <PasswordInput id="reg-password" value={form.password} onChange={(v) => set('password', v)} autoComplete="new-password"
              invalid={invalid.has('reg-password')} describedBy={describe('reg-password', 'reg-password-help')} />
          </FormField>
        </>)}

        <ConsentFields idPrefix="reg-consent" role="applicant" value={consent} onChange={onConsent} invalid={invalid} errorId={ERROR_ID} />
        <ErrorMsg id={ERROR_ID} msg={error} />

        <button type="submit" className="btn-primary w-full flex items-center justify-center gap-2 disabled:opacity-70" disabled={loading} aria-busy={loading}>
          {loading ? <Spinner label={t('Checking your email and sending a code')} /> : t('Continue')}
        </button>
      </form>
      <button type="button" className="auth-link block mx-auto mt-5" onClick={onBack}>{t('Back to sign in')}</button>
    </AuthShell>
  )
}
