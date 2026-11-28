import { useEffect, useRef, useState, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { toast } from '@/lib/toast'
import { formatTin, regNumberProblem, tinProblem, type RegistrationType, type Verification } from '@/lib/verification'
import { focusFirst, missingFields, missingMessage } from '@/lib/validation'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { FormField } from '@/components/ui/FormField'
import { BTN_SECONDARY } from '@/components/ui/PageCard'
import { Spinner } from '@/components/ui/Spinner'
import type { User } from '@/types'

const ERROR_ID = 'bv-error'
const REG_TYPES: [RegistrationType, string][] = [
  ['DTI', 'DTI (sole proprietorship)'],
  ['SEC', 'SEC (corporation or partnership)'],
  ['Other', 'Another office (cooperative, foundation, government)'],
]

/**
 * The employer's business verification, at the top of their dashboard. Until Blind
 * Jobs approves it, the employer cannot post jobs and their jobs are hidden from
 * applicants. Shown in full until approved; after that, one line.
 */
export function BusinessVerification({ user, onStatus }: { user: User; onStatus?: (v: Verification) => void }) {
  const [v, setV] = useState<Verification | null>(null)
  const [loadError, setLoadError] = useState('')
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState({ regType: 'DTI' as RegistrationType, regOffice: '', regNumber: '', tin: '', address: '' })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState<Set<string>>(new Set())
  const statusRef = useRef<HTMLParagraphElement>(null)

  useEffect(() => {
    api.getVerification(user.id).then(res => {
      setV(res); onStatus?.(res)
      const p = res.request?.proof
      if (p?.kind === 'employer') setForm({ regType: p.regType, regOffice: p.regOffice, regNumber: p.regNumber, tin: p.tin, address: p.address })
    }).catch((e: any) => setLoadError(e.message))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user.id])

  const set = (k: keyof typeof form, val: string) => setForm(f => ({ ...f, [k]: val }))
  const fail = (id: string, message: string) => { setInvalid(new Set([id])); setError(message); document.getElementById(id)?.focus() }
  const field = (id: string, ...help: string[]) => ({
    'aria-invalid': invalid.has(id),
    'aria-describedby': [...help, invalid.has(id) ? ERROR_ID : ''].filter(Boolean).join(' ') || undefined,
  })

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy) return
    const missing = missingFields([
      ...(form.regType === 'Other' ? [{ id: 'bv-office', label: 'Office that registered the business', value: form.regOffice }] : []),
      { id: 'bv-number', label: 'Registration number', value: form.regNumber },
      { id: 'bv-tin', label: 'TIN', value: form.tin },
      { id: 'bv-address', label: 'Business address', value: form.address },
    ])
    setInvalid(new Set(missing.map(f => f.id)))
    if (missing.length) { setError(missingMessage(missing)); focusFirst(missing); return }
    const bad = regNumberProblem(form.regNumber)
    if (bad) { fail('bv-number', bad); return }
    const badTin = tinProblem(form.tin)
    if (badTin) { fail('bv-tin', badTin); return }
    setBusy(true); setError('')
    try {
      const next = await api.submitVerification(user, user.name, {
        kind: 'employer', regType: form.regType, regOffice: form.regType === 'Other' ? form.regOffice.trim() : '',
        regNumber: form.regNumber.trim(), tin: formatTin(form.tin), address: form.address.trim(),
      })
      setV(next); onStatus?.(next); setEditing(false)
      toast('Your business details were sent for checking. You will be told in your notifications.', 'success')
      requestAnimationFrame(() => statusRef.current?.focus())
    } catch (e: any) { setError(e.message) }
    finally { setBusy(false) }
  }

  if (loadError) return <p className="mb-6 rounded-xl border-2 border-red-700 bg-red-50 p-4 text-sm text-red-900">Could not load your business verification: {loadError}</p>
  if (!v) return null

  if (v.status === 'approved') {
    return (
      <p className="mb-6 inline-flex items-center gap-2 rounded-full bg-green-50 border-2 border-green-700 px-4 min-h-11 text-sm font-semibold text-green-900">
        <span aria-hidden="true">✓</span> Verified employer since {formatDate(v.review!.reviewedAt)}. Applicants see this badge on your jobs.
      </p>
    )
  }

  const showForm = v.status === 'none' || v.status === 'rejected' || editing
  const tone = v.status === 'rejected' ? 'border-red-700 bg-red-50' : v.status === 'pending' ? 'border-[#a16207] bg-yellow-50' : 'border-[#1a4fa0] bg-blue-50'
  const status = {
    none: 'To protect blind job seekers from fake job posts, every employer is checked before posting. Send your business registration below. Blind Jobs looks it up with DTI or SEC. Until then you cannot post jobs, and applicants do not see your jobs.',
    pending: `Your business details were sent on ${v.request ? formatDate(v.request.submittedAt) : ''} and are waiting to be checked. You can post jobs once they are approved. You will be told in your notifications.`,
    rejected: `Your business could not be verified: ${v.review?.reason || ''} Correct the details below and send them again.`,
  }[v.status]

  return (
    <section aria-labelledby="bv-title" className={`mb-6 rounded-xl border-2 p-4 sm:p-5 ${tone}`}>
      <h2 id="bv-title" className="font-bold text-gray-900">{v.status === 'pending' ? 'Business verification: waiting for review' : 'Verify your business'}</h2>
      <p ref={statusRef} tabIndex={-1} className="mt-1 text-sm text-gray-900 max-w-3xl focus:outline-none">{status}</p>

      {v.status === 'pending' && !editing && (
        <button type="button" className={`${BTN_SECONDARY} mt-3`} onClick={() => { setEditing(true); requestAnimationFrame(() => document.getElementById('bv-type')?.focus()) }}>
          Change the details
        </button>
      )}

      {showForm && (
        <form className="mt-4 space-y-4" onSubmit={submit} noValidate>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-4">
            <FormField id="bv-type" label="Registered with" required>
              <select id="bv-type" className="input" value={form.regType} onChange={(e) => set('regType', e.target.value)}>
                {REG_TYPES.map(([val, label]) => <option key={val} value={val}>{label}</option>)}
              </select>
            </FormField>
            {form.regType === 'Other' && (
              <FormField id="bv-office" label="Office that registered the business" required>
                <input id="bv-office" className="input" type="text" maxLength={80} placeholder="e.g., Cooperative Development Authority"
                  value={form.regOffice} onChange={(e) => set('regOffice', e.target.value)} {...field('bv-office')} />
              </FormField>
            )}
            <FormField id="bv-number" label="Registration number" required>
              <p id="bv-number-help" className="text-sm text-gray-700 mb-2">DTI business name number, or SEC registration number, as on the certificate.</p>
              <input id="bv-number" className="input" type="text" autoComplete="off" spellCheck={false} maxLength={40}
                value={form.regNumber} onChange={(e) => set('regNumber', e.target.value)} {...field('bv-number', 'bv-number-help')} />
            </FormField>
            <FormField id="bv-tin" label="TIN" required>
              <p id="bv-tin-help" className="text-sm text-gray-700 mb-2">The business's Tax Identification Number, for example 123-456-789-000.</p>
              <input id="bv-tin" className="input" type="text" inputMode="numeric" autoComplete="off" maxLength={20}
                value={form.tin} onChange={(e) => set('tin', e.target.value)} {...field('bv-tin', 'bv-tin-help')} />
            </FormField>
            <FormField id="bv-address" label="Business address" required>
              <input id="bv-address" className="input" type="text" autoComplete="street-address" maxLength={200}
                value={form.address} onChange={(e) => set('address', e.target.value)} {...field('bv-address')} />
            </FormField>
          </div>
          <ErrorMsg id={ERROR_ID} msg={error} />
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy} aria-busy={busy} className="btn-primary min-h-11 px-5 flex items-center gap-2 disabled:opacity-70">
              {busy ? <Spinner label="Sending" /> : 'Send for checking'}
            </button>
            {editing && (
              <button type="button" className={BTN_SECONDARY} onClick={() => { setEditing(false); setError(''); setInvalid(new Set()) }}>Cancel</button>
            )}
          </div>
        </form>
      )}
    </section>
  )
}
