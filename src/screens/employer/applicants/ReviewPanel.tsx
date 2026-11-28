import { useState } from 'react'
import { api } from '@/lib/api'
import { fullDateTime } from '@/lib/format'
import { toast } from '@/lib/toast'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { Spinner } from '@/components/ui/Spinner'
import type { Applicant, ApplicantReview } from '@/types'

const NOTE_MAX = 1000

/**
 * The employer's private rating (1 to 5) and notes on one application. Saved
 * straight away; the applicant is never shown them in the app.
 */
export function ReviewPanel({ applicant, onSaved }: { applicant: Applicant; onSaved: (review: ApplicantReview) => void }) {
  const review: ApplicantReview = applicant.review ?? { rating: null, notes: [] }
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = `${applicant.jobId}:${applicant.applicantId}`

  const save = async (next: ApplicantReview, done: string) => {
    setBusy(true); setError('')
    try {
      await api.saveReview(applicant.jobId, applicant.applicantId, next)
      onSaved(next)
      toast(done, 'success')
      return true
    } catch (e: any) { setError(`Not saved: ${e.message}`); return false }
    finally { setBusy(false) }
  }

  const addNote = async () => {
    if (!note.trim()) { setError('Type a note first.'); document.getElementById('ats-note')?.focus(); return }
    const ok = await save({ ...review, notes: [...review.notes, { id: crypto.randomUUID(), text: note.trim().slice(0, NOTE_MAX), at: new Date().toISOString() }] }, 'Note saved.')
    if (ok) setNote('')
  }

  return (
    <section aria-labelledby="ats-review" className="rounded-lg border border-gray-200 px-4 py-3">
      <h3 id="ats-review" className="text-sm font-bold text-[#1a4fa0]">Your rating and notes</h3>
      <p className="text-sm text-gray-700">Private to you. The applicant does not see them.</p>

      {/* Buttons, not radio buttons: arrowing through radio buttons would save at every step */}
      <p id={`rating-label-${key}`} className="mt-3 text-sm font-semibold text-gray-900">
        Rating: {review.rating ? `${review.rating} out of 5` : 'none'}
      </p>
      <div role="group" aria-labelledby={`rating-label-${key}`} className="mt-1 flex flex-wrap gap-2">
        {[1, 2, 3, 4, 5].map(n => (
          <button key={n} type="button" aria-pressed={review.rating === n} disabled={busy}
            onClick={() => save({ ...review, rating: n }, `Rated ${n} out of 5.`)}
            className="min-h-11 min-w-11 px-3 rounded-md border border-gray-500 text-sm font-semibold text-gray-900 aria-pressed:border-[#1a4fa0] aria-pressed:bg-[#1a4fa0] aria-pressed:text-white disabled:opacity-60">
            <span aria-hidden="true">{n}★</span><span className="sr-only">{n} out of 5</span>
          </button>
        ))}
        {review.rating !== null && (
          <button type="button" disabled={busy} onClick={() => save({ ...review, rating: null }, 'Rating removed.')}
            className="min-h-11 px-3 rounded-md border border-gray-500 text-sm text-gray-900 disabled:opacity-60">
            Remove rating
          </button>
        )}
      </div>

      <div className="mt-4">
        <label htmlFor="ats-note" className="text-sm font-semibold text-gray-900 block mb-1">Add a note</label>
        <textarea id="ats-note" className="input resize-y h-20 text-sm" maxLength={NOTE_MAX} value={note} onChange={e => setNote(e.target.value)}
          aria-describedby={error ? 'ats-note-error' : undefined} />
        <ErrorMsg id="ats-note-error" msg={error} />
        <button type="button" onClick={addNote} disabled={busy}
          className="mt-2 min-h-11 px-4 rounded-md border border-[#1a4fa0] bg-white text-sm font-semibold text-[#1a4fa0] hover:bg-blue-50 disabled:opacity-60 flex items-center gap-2">
          {busy ? <Spinner label="Saving" /> : 'Save note'}
        </button>
      </div>

      {review.notes.length > 0 && (
        <ul className="mt-3 space-y-2" aria-label="Your notes">
          {[...review.notes].reverse().map(n => (
            <li key={n.id} className="rounded-md bg-gray-50 px-3 py-2 text-sm text-gray-900">
              <span className="block whitespace-pre-line">{n.text}</span>
              <span className="mt-1 flex flex-wrap items-center justify-between gap-2 text-sm text-gray-700">
                {fullDateTime(n.at)}
                <button type="button" disabled={busy} className="min-h-11 px-2 text-sm font-semibold text-red-700 hover:underline"
                  onClick={() => save({ ...review, notes: review.notes.filter(x => x.id !== n.id) }, 'Note deleted.')}>
                  Delete<span className="sr-only"> note from {fullDateTime(n.at)}</span>
                </button>
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
