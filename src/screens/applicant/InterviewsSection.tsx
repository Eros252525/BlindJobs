import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { fullDateTime } from '@/lib/format'
import { t } from '@/lib/i18n'
import { downloadFile, interviewCalendarFile, interviewWhen, isLink } from '@/lib/ats/interview'
import { toast } from '@/lib/toast'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { Spinner } from '@/components/ui/Spinner'
import type { MyInterview, User } from '@/types'

// An interview stays on Home until a day after it ended
const SHOWN_AFTER_MS = 86_400_000

/**
 * The applicant's interviews on Home, soonest first: when, how, the details, and
 * buttons to confirm, ask for another time, or add it to their calendar. Shown
 * only when there is one.
 */
export function InterviewsSection({ user, reload }: { user: User; reload: number }) {
  const [list, setList] = useState<MyInterview[]>([])
  useEffect(() => {
    let live = true
    api.getMyInterviews(user.id).then(l => { if (live) setList(l) }).catch(() => {})
    return () => { live = false }
  }, [user.id, reload])

  const shown = list.filter(x => new Date(x.interview.at).getTime() + x.interview.minutes * 60_000 + SHOWN_AFTER_MS > Date.now())
  if (!shown.length) return null
  return (
    <section aria-labelledby="dash-interviews" className="rounded-xl border-2 border-[#1a4fa0] bg-white p-4 sm:p-5">
      <h2 id="dash-interviews" className="font-bold text-gray-900">
        <span aria-hidden="true">📅</span> {t(shown.length === 1 ? 'Your interview' : 'Your interviews')}
      </h2>
      <ul className="mt-3 space-y-4">
        {shown.map(x => (
          <InterviewCard key={x.interview.id} user={user} item={x}
            onReplied={reply => setList(l => l.map(y => (y.interview.id === x.interview.id ? { ...y, reply } : y)))} />
        ))}
      </ul>
    </section>
  )
}

function InterviewCard({ user, item, onReplied }: { user: User; item: MyInterview; onReplied: (r: MyInterview['reply']) => void }) {
  const { job, interview: iv, reply } = item
  const [asking, setAsking] = useState(false)
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const base = `iv-${iv.id}`
  const past = new Date(iv.at).getTime() + iv.minutes * 60_000 < Date.now()

  const answer = async (kind: 'confirmed' | 'another-time') => {
    if (kind === 'another-time' && !note.trim()) {
      setError(t('Say which days or times suit you, so the employer can choose another.'))
      document.getElementById(`${base}-note`)?.focus()
      return
    }
    setBusy(true); setError('')
    try {
      onReplied(await api.replyToInterview(user, iv, kind, kind === 'another-time' ? note : ''))
      toast(kind === 'confirmed' ? t('Interview confirmed. The employer was told.') : t('Your request was sent to the employer.'), 'success')
      setAsking(false); setNote('')
      // the button pressed is gone now, so focus moves to the line that says what happened
      setTimeout(() => document.getElementById(`${base}-status`)?.focus(), 0)
    } catch (e: any) { setError(t('Not sent: {reason}', { reason: e.message })) }
    finally { setBusy(false) }
  }

  const addToCalendar = () => downloadFile(`interview-${job.jobTitle.replace(/[^a-z0-9]+/gi, '-').toLowerCase()}.ics`,
    interviewCalendarFile(iv, job.jobTitle, job.companyName), 'text/calendar')

  return (
    <li className="rounded-lg border border-gray-200 p-4">
      <h3 id={`${base}-title`} className="font-semibold text-gray-900">{t('{job} at {company}', { job: job.jobTitle, company: job.companyName })}</h3>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
        <dt className="font-semibold text-gray-900">{t('When')}</dt><dd className="text-gray-800">{interviewWhen(iv.at, iv.minutes)}</dd>
        <dt className="font-semibold text-gray-900">{t('How')}</dt>
        <dd className="text-gray-800 break-words">
          {t(iv.mode)}
          {iv.mode === 'Phone call' && <>: {iv.where ? t('they will call you from {number}', { number: iv.where }) : t('they will call you on the mobile number on your profile')}</>}
          {iv.mode !== 'Phone call' && iv.where && <>: {isLink(iv.where) ? <a href={iv.where} target="_blank" rel="noreferrer" className="text-[#1a4fa0] underline">{iv.where}</a> : iv.where}</>}
        </dd>
        {iv.details && <><dt className="font-semibold text-gray-900">{t('Details')}</dt><dd className="text-gray-800 whitespace-pre-line">{iv.details}</dd></>}
      </dl>

      <p id={`${base}-status`} tabIndex={-1} className={`mt-3 text-sm font-semibold focus:outline-none ${reply?.answer === 'confirmed' ? 'text-[#1a7a3c]' : 'text-gray-900'}`}>
        {past ? t('This interview time has passed.')
          : !reply ? t('Please confirm this interview, or ask for another time.')
          : reply.answer === 'confirmed' ? t('You confirmed this interview on {when}.', { when: fullDateTime(reply.at) })
          : t('You asked for another time on {when}. The employer will set a new time.', { when: fullDateTime(reply.at) })}
      </p>

      {asking && (
        <div className="mt-3">
          <label htmlFor={`${base}-note`} className="field-label">{t('Which days or times suit you?')}</label>
          <textarea id={`${base}-note`} className="input resize-y h-20 text-sm" maxLength={500} value={note} onChange={e => setNote(e.target.value)}
            aria-describedby={error ? `${base}-error` : undefined} />
        </div>
      )}
      <ErrorMsg id={`${base}-error`} msg={error} />

      <div className="mt-3 flex flex-wrap gap-2">
        {!past && reply?.answer !== 'confirmed' && !asking && (
          <button type="button" onClick={() => answer('confirmed')} disabled={busy} aria-describedby={`${base}-title`}
            className="min-h-11 px-4 rounded-md bg-[#1a7a3c] text-white text-sm font-semibold hover:bg-[#155f30] disabled:opacity-60 flex items-center gap-2">
            {busy ? <Spinner label={t('Sending')} /> : t('Confirm the interview')}
          </button>
        )}
        {!past && !asking && (
          <button type="button" onClick={() => { setAsking(true); setTimeout(() => document.getElementById(`${base}-note`)?.focus(), 0) }}
            aria-describedby={`${base}-title`}
            className="min-h-11 px-4 rounded-md border border-[#1a4fa0] bg-white text-sm font-semibold text-[#1a4fa0] hover:bg-blue-50">
            {t('Ask for another time')}
          </button>
        )}
        {asking && (
          <>
            <button type="button" onClick={() => answer('another-time')} disabled={busy}
              className="min-h-11 px-4 rounded-md bg-[#1a4fa0] text-white text-sm font-semibold hover:bg-[#1558a8] disabled:opacity-60 flex items-center gap-2">
              {busy ? <Spinner label={t('Sending')} /> : t('Send my request')}
            </button>
            <button type="button" onClick={() => { setAsking(false); setError('') }}
              className="min-h-11 px-4 rounded-md bg-gray-100 text-sm font-semibold text-gray-800 hover:bg-gray-200">{t('Back')}</button>
          </>
        )}
        {!past && !asking && (
          <button type="button" onClick={addToCalendar} aria-describedby={`${base}-title`}
            className="min-h-11 px-4 rounded-md border border-gray-500 bg-white text-sm font-semibold text-gray-900 hover:bg-gray-50">
            <span aria-hidden="true">🗓️</span> {t('Add to my calendar')}
          </button>
        )}
      </div>
    </li>
  )
}
