import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { t, useLang } from '@/lib/i18n'
import { toast } from '@/lib/toast'
import { cleanPwdId, expiredProblem, pwdIdProblem, type Verification } from '@/lib/verification'
import { focusFirst, missingFields, missingMessage } from '@/lib/validation'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { FormField } from '@/components/ui/FormField'
import { BTN_SECONDARY } from '@/components/ui/PageCard'
import { Spinner } from '@/components/ui/Spinner'
import type { User } from '@/types'

const ERROR_ID = 'pwd-error'
const BOX = 'mb-4 rounded-xl border-2 p-4 sm:p-5'

/**
 * The applicant's PWD ID verification, on the Profile page: send the PWD ID number,
 * see whether the admin has checked it, and send it again if it was not approved.
 * Optional: applying never waits for it, but employers see "PWD ID verified".
 */
export function PwdIdVerification({ user, name }: { user: User; name: string }) {
  useLang()
  const [v, setV] = useState<Verification | null>(null)
  const [loadError, setLoadError] = useState('')
  const [open, setOpen] = useState(false)
  const [form, setForm] = useState({ pwdId: '', issuedBy: '', expires: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState<Set<string>>(new Set())
  const statusRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    api.getVerification(user.id).then(res => {
      setV(res)
      const p = res.request?.proof
      if (p?.kind === 'applicant') setForm({ pwdId: p.pwdId, issuedBy: p.issuedBy, expires: p.expires })
      if (res.status === 'rejected') setOpen(true)
    }).catch((e: any) => setLoadError(e.message))
  }, [user.id])

  const set = (k: keyof typeof form, val: string) => setForm(f => ({ ...f, [k]: val }))
  const fail = (id: string, message: string) => { setInvalid(new Set([id])); setError(message); document.getElementById(id)?.focus() }
  const describe = (id: string, ...help: string[]) => [...help, invalid.has(id) ? ERROR_ID : ''].filter(Boolean).join(' ') || undefined

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const missing = missingFields([
      { id: 'pwd-id', label: t('PWD ID number'), value: form.pwdId },
      { id: 'pwd-issued', label: t('City or municipality that issued it'), value: form.issuedBy },
    ])
    setInvalid(new Set(missing.map(f => f.id)))
    if (missing.length) { setError(missingMessage(missing)); focusFirst(missing); return }
    const bad = pwdIdProblem(form.pwdId)
    if (bad) { fail('pwd-id', t(bad)); return }
    const expired = expiredProblem(form.expires)
    if (expired) { fail('pwd-expires', t(expired)); return }
    setBusy(true); setError('')
    try {
      const next = await api.submitVerification(user, name, { kind: 'applicant', pwdId: cleanPwdId(form.pwdId), issuedBy: form.issuedBy.trim(), expires: form.expires })
      setV(next); setOpen(false)
      toast(t('Your PWD ID was sent for checking. We will tell you in your notifications.'), 'success')
      requestAnimationFrame(() => statusRef.current?.focus())
    } catch (e: any) { setError(e.message) }
    finally { setBusy(false) }
  }

  if (loadError) return <p className={`${BOX} border-red-700 bg-red-50 text-sm text-red-900`}>{t('Could not load your PWD ID verification: {reason}', { reason: loadError })}</p>
  if (!v) return null

  const id = v.request?.proof.kind === 'applicant' ? v.request.proof.pwdId : ''
  const tone = v.status === 'approved' ? 'border-green-700 bg-green-50' : v.status === 'rejected' ? 'border-red-700 bg-red-50' : v.status === 'pending' ? 'border-[#a16207] bg-yellow-50' : 'border-[#1a4fa0] bg-blue-50'
  const status = {
    none: t('Optional. Send your PWD ID number and Blind Jobs checks it in the DOH PWD Registry. Employers then see "PWD ID verified" when you apply.'),
    pending: t('Your PWD ID number, {id}, was sent on {date} and is waiting to be checked. We will tell you in your notifications.', { id, date: v.request ? formatDate(v.request.submittedAt) : '' }),
    approved: t('Your PWD ID is verified. Employers see "PWD ID verified" when you apply.'),
    rejected: t('Your PWD ID could not be verified: {reason} Correct it below and send it again.', { reason: v.review?.reason || '' }),
  }[v.status]

  return (
    <section aria-labelledby="pwd-title" className={`${BOX} ${tone}`}>
      <h2 id="pwd-title" className="font-bold text-gray-900">
        {v.status === 'approved' ? <><span aria-hidden="true">✓ </span>{t('PWD ID verified')}</> : t('PWD ID verification')}
      </h2>
      <p ref={statusRef} tabIndex={-1} className="mt-1 text-sm text-gray-900 focus:outline-none">{status}</p>

      {!open && (v.status === 'none' || v.status === 'pending') && (
        <button type="button" className={`${v.status === 'none' ? 'btn-primary min-h-11 px-5' : BTN_SECONDARY} mt-3`}
          onClick={() => { setOpen(true); requestAnimationFrame(() => document.getElementById('pwd-id')?.focus()) }}>
          {v.status === 'none' ? t('Verify my PWD ID') : t('Change the details')}
        </button>
      )}

      {open && v.status !== 'approved' && (
        <form className="mt-4 space-y-4" onSubmit={submit} noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-x-4 gap-y-4">
            <FormField id="pwd-id" label={t('PWD ID number')} required>
              <p id="pwd-id-help" className="text-sm text-gray-700 mb-2">{t('Every number on the ID, with its dashes.')}</p>
              <input id="pwd-id" className="input" type="text" autoComplete="off" spellCheck={false} required maxLength={40}
                value={form.pwdId} onChange={(e) => set('pwdId', e.target.value)}
                aria-invalid={invalid.has('pwd-id')} aria-describedby={describe('pwd-id', 'pwd-id-help')} />
            </FormField>
            <FormField id="pwd-issued" label={t('City or municipality that issued it')} required>
              <p id="pwd-issued-help" className="text-sm text-gray-700 mb-2">{t('For example Quezon City.')}</p>
              <input id="pwd-issued" className="input" type="text" required maxLength={80}
                value={form.issuedBy} onChange={(e) => set('issuedBy', e.target.value)}
                aria-invalid={invalid.has('pwd-issued')} aria-describedby={describe('pwd-issued', 'pwd-issued-help')} />
            </FormField>
            <FormField id="pwd-expires" label={t('Valid until')}>
              <p id="pwd-expires-help" className="text-sm text-gray-700 mb-2">{t('Leave it empty if your ID has no date.')}</p>
              <input id="pwd-expires" className="input" type="date"
                value={form.expires} onChange={(e) => set('expires', e.target.value)}
                aria-invalid={invalid.has('pwd-expires')} aria-describedby={describe('pwd-expires', 'pwd-expires-help')} />
            </FormField>
          </div>
          <p className="text-sm text-gray-800">{t('Only the number is sent, never a photo of your ID. Blind Jobs staff use it only to check the registry.')}</p>
          <ErrorMsg id={ERROR_ID} msg={error} />
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy} aria-busy={busy} className="btn-primary min-h-11 px-5 flex items-center gap-2 disabled:opacity-70">
              {busy ? <Spinner label={t('Sending')} /> : t('Send for checking')}
            </button>
            {v.status !== 'rejected' && (
              <button type="button" className={BTN_SECONDARY} onClick={() => { setOpen(false); setError(''); setInvalid(new Set()) }}>{t('Cancel')}</button>
            )}
          </div>
        </form>
      )}
    </section>
  )
}
