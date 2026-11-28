import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { fullDateTime } from '@/lib/format'
import { INTERVIEW_LENGTHS, INTERVIEW_MODES, interviewWhen, isLink } from '@/lib/ats/interview'
import { toast } from '@/lib/toast'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { Spinner } from '@/components/ui/Spinner'
import type { Applicant, Interview, InterviewMode, User } from '@/types'

const ERROR_ID = 'iv-error'
const BTN = 'min-h-11 px-4 rounded-md text-sm font-semibold disabled:opacity-60 flex items-center justify-center gap-2'

// What the "where" box asks for, by kind of interview
const WHERE: Record<InterviewMode, { label: string; help: string; required: boolean }> = {
  'Phone call': { label: 'Number you will call from (optional)', help: 'You call the applicant on the mobile number on their profile.', required: false },
  'Video call': { label: 'Video call link', help: 'For example a Google Meet, Zoom or Messenger link. Pick a service that works with screen readers.', required: true },
  'On-site': { label: 'Address', help: 'Include the floor and who to ask for at the entrance.', required: true },
}

const pad = (n: number) => String(n).padStart(2, '0')
const dateInput = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`

/**
 * The application's interview: what was set and whether the applicant confirmed it,
 * and a form to set, change or cancel it. Setting one moves the application to
 * Interviewing and tells the applicant; see scheduleInterview.
 */
export function InterviewPanel({ user, applicant, onChanged }: {
  user: User; applicant: Applicant
  /** After a save: the new interview (null when cancelled). */
  onChanged: (interview: Interview | null) => void
}) {
  const iv = applicant.interview ?? null
  const reply = iv && applicant.reply?.interviewId === iv.id ? applicant.reply : null
  const [mode, setMode] = useState<'view' | 'edit' | 'cancel'>('view')
  const start = iv ? new Date(iv.at) : (() => { const d = new Date(); d.setDate(d.getDate() + 1); d.setHours(10, 0, 0, 0); return d })()
  const [date, setDate] = useState(dateInput(start))
  const [time, setTime] = useState(`${pad(start.getHours())}:${pad(start.getMinutes())}`)
  const [minutes, setMinutes] = useState(iv?.minutes ?? 30)
  const [kind, setKind] = useState<InterviewMode>(iv?.mode ?? 'Video call')
  const [where, setWhere] = useState(iv?.where ?? '')
  const [details, setDetails] = useState(iv?.details ?? '')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [invalid, setInvalid] = useState('')
  const finished = applicant.stage === 'Hired' || applicant.stage === 'Rejected'

  // The button pressed disappears with the part it opened, so focus moves on with it:
  // into the form, or back to this section's heading when the form closes
  const opened = useRef(false)
  useEffect(() => {
    if (mode === 'edit') document.getElementById('iv-date')?.focus()
    else if (mode === 'cancel') document.getElementById('iv-reason')?.focus()
    else if (opened.current) document.getElementById('ats-interview')?.focus()
    opened.current = true
  }, [mode])

  const fail = (id: string, msg: string) => { setInvalid(id); setError(msg); document.getElementById(id)?.focus() }
  const describedBy = (id: string, help?: string) => [help, invalid === id ? ERROR_ID : ''].filter(Boolean).join(' ') || undefined

  const submit = async () => {
    if (!date) return fail('iv-date', 'Choose the date of the interview.')
    if (!time) return fail('iv-time', 'Choose the time of the interview.')
    const at = new Date(`${date}T${time}`)
    if (Number.isNaN(at.getTime())) return fail('iv-date', 'That date or time is not valid.')
    if (at.getTime() < Date.now()) return fail('iv-date', 'That time has already passed. Choose a later date or time.')
    if (WHERE[kind].required && !where.trim()) return fail('iv-where', `Type the ${WHERE[kind].label.toLowerCase()}.`)
    if (kind === 'Video call' && !isLink(where)) return fail('iv-where', 'Type the whole link, starting with https://')
    setBusy(true); setError(''); setInvalid('')
    try {
      const saved = await api.scheduleInterview(user, applicant.jobId, applicant.applicantId,
        { at: at.toISOString(), minutes, mode: kind, where: where.trim(), details: details.trim() })
      onChanged(saved)
      toast(iv ? 'Interview changed. The applicant was told.' : 'Interview set. The applicant was told.', 'success')
      setMode('view')
    } catch (e: any) { setError(`Not saved: ${e.message}`) }
    finally { setBusy(false) }
  }

  const cancel = async () => {
    setBusy(true); setError('')
    try {
      await api.cancelInterview(user, applicant.jobId, applicant.applicantId, reason)
      onChanged(null)
      toast('Interview cancelled. The applicant was told.', 'info')
      setMode('view'); setReason('')
    } catch (e: any) { setError(`Not cancelled: ${e.message}`) }
    finally { setBusy(false) }
  }

  return (
    <section aria-labelledby="ats-interview" className="rounded-lg border border-gray-200 px-4 py-3">
      <h3 id="ats-interview" tabIndex={-1} className="text-sm font-bold text-[#1a4fa0] focus:outline-none">Interview</h3>

      {mode === 'view' && (
        <>
          {iv ? (
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
              <dt className="font-semibold text-gray-900">When</dt><dd className="text-gray-800">{interviewWhen(iv.at, iv.minutes)}</dd>
              <dt className="font-semibold text-gray-900">How</dt>
              <dd className="text-gray-800 break-words">{iv.mode}{iv.where && <>{': '}{isLink(iv.where) ? <a href={iv.where} target="_blank" rel="noreferrer" className="text-[#1a4fa0] underline">{iv.where}</a> : iv.where}</>}</dd>
              {iv.details && <><dt className="font-semibold text-gray-900">Details</dt><dd className="text-gray-800 whitespace-pre-line">{iv.details}</dd></>}
              <dt className="font-semibold text-gray-900">Answer</dt>
              <dd className={reply?.answer === 'confirmed' ? 'text-[#1a7a3c] font-semibold' : reply ? 'text-[#a16207] font-semibold' : 'text-gray-800'}>
                {!reply ? 'Not answered yet'
                  : reply.answer === 'confirmed' ? `Confirmed, ${fullDateTime(reply.at)}`
                  : `Asked for another time, ${fullDateTime(reply.at)}`}
                {reply?.note && <span className="block font-normal text-gray-800 whitespace-pre-line">“{reply.note}”</span>}
              </dd>
            </dl>
          ) : (
            <p className="mt-1 text-sm text-gray-800">{finished ? `No interview. This application is ${applicant.stage.toLowerCase()}.` : 'No interview set yet.'}</p>
          )}
          {!finished && (
            <div className="mt-3 flex flex-wrap gap-2">
              <button type="button" onClick={() => setMode('edit')} className={`${BTN} bg-[#1a4fa0] text-white hover:bg-[#1558a8]`}>
                {iv ? 'Change the interview' : 'Set an interview'}
              </button>
              {iv && <button type="button" onClick={() => setMode('cancel')} className={`${BTN} border border-red-700 text-red-700 bg-white hover:bg-red-50`}>Cancel the interview</button>}
            </div>
          )}
        </>
      )}

      {mode === 'edit' && (
        <div className="mt-2 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label htmlFor="iv-date" className="field-label">Date</label>
              <input id="iv-date" type="date" className="input" min={dateInput(new Date())} value={date} onChange={e => setDate(e.target.value)}
                aria-invalid={invalid === 'iv-date'} aria-describedby={describedBy('iv-date')} />
            </div>
            <div>
              <label htmlFor="iv-time" className="field-label">Start time</label>
              <input id="iv-time" type="time" className="input" value={time} onChange={e => setTime(e.target.value)}
                aria-invalid={invalid === 'iv-time'} aria-describedby={describedBy('iv-time')} />
            </div>
            <div>
              <label htmlFor="iv-length" className="field-label">Length</label>
              <select id="iv-length" className="input" value={minutes} onChange={e => setMinutes(Number(e.target.value))}>
                {INTERVIEW_LENGTHS.map(m => <option key={m} value={m}>{m} minutes</option>)}
              </select>
            </div>
          </div>
          <fieldset>
            <legend className="field-label">Kind of interview</legend>
            <div className="flex flex-wrap gap-2">
              {INTERVIEW_MODES.map(m => (
                <label key={m} className="inline-flex items-center gap-2 min-h-11 px-3 rounded-md border border-gray-300 has-[:checked]:border-[#1a4fa0] has-[:checked]:bg-blue-50 text-sm cursor-pointer">
                  <input type="radio" name="iv-mode" checked={kind === m} onChange={() => setKind(m)} /> {m}
                </label>
              ))}
            </div>
          </fieldset>
          <div>
            <label htmlFor="iv-where" className="field-label">{WHERE[kind].label}</label>
            <p id="iv-where-help" className="text-sm text-gray-700 mb-1">{WHERE[kind].help}</p>
            <input id="iv-where" className="input" type={kind === 'Video call' ? 'url' : 'text'} value={where} onChange={e => setWhere(e.target.value)}
              aria-invalid={invalid === 'iv-where'} aria-describedby={describedBy('iv-where', 'iv-where-help')} />
          </div>
          <div>
            <label htmlFor="iv-details" className="field-label">Details (optional)</label>
            <p id="iv-details-help" className="text-sm text-gray-700 mb-1">Who will interview, what to prepare, and the accommodations you arranged, such as sending documents in a format their screen reader can read.</p>
            <textarea id="iv-details" className="input resize-y h-24 text-sm" maxLength={1000} value={details} onChange={e => setDetails(e.target.value)} aria-describedby="iv-details-help" />
          </div>
          <ErrorMsg id={ERROR_ID} msg={error} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={submit} disabled={busy} aria-busy={busy} className={`${BTN} bg-[#1a7a3c] text-white hover:bg-[#155f30]`}>
              {busy ? <Spinner label="Saving" /> : iv ? 'Save and tell the applicant' : 'Set and tell the applicant'}
            </button>
            <button type="button" onClick={() => { setMode('view'); setError(''); setInvalid('') }} className={`${BTN} bg-gray-100 text-gray-800 hover:bg-gray-200`}>Back</button>
          </div>
        </div>
      )}

      {mode === 'cancel' && (
        <div className="mt-2 space-y-3">
          <p className="text-sm text-gray-800">The applicant is told the interview on {iv && interviewWhen(iv.at, iv.minutes)} is cancelled. Their stage does not change.</p>
          <div>
            <label htmlFor="iv-reason" className="field-label">Message to the applicant (optional)</label>
            <textarea id="iv-reason" className="input resize-y h-20 text-sm" maxLength={1000} value={reason} onChange={e => setReason(e.target.value)} />
          </div>
          <ErrorMsg id={ERROR_ID} msg={error} />
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={cancel} disabled={busy} aria-busy={busy} className={`${BTN} bg-red-700 text-white hover:bg-red-800`}>
              {busy ? <Spinner label="Cancelling" /> : 'Cancel the interview'}
            </button>
            <button type="button" onClick={() => setMode('view')} className={`${BTN} bg-gray-100 text-gray-800 hover:bg-gray-200`}>Keep it</button>
          </div>
        </div>
      )}
    </section>
  )
}
