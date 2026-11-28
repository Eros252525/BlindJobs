import { useState } from 'react'
import { api } from '@/lib/api'
import { fillTemplate } from '@/lib/ats/templates'
import { toast } from '@/lib/toast'
import { KANBAN_COLS } from '@/constants'
import { ModalDialog } from '@/components/ui/ModalDialog'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { Spinner } from '@/components/ui/Spinner'
import type { Applicant, MessageTemplate, User } from '@/types'
import { TemplatePicker } from './Templates'

const KEEP = 'keep'

/**
 * Several applications at once: move them to a stage, send each the same message
 * (with their own name filled in), or both. Each applicant is told as if moved
 * one by one; a failure for one does not stop the rest, and is reported.
 */
export function BulkDialog({ user, selected, templates, onClose, onDone }: {
  user: User; selected: Applicant[]; templates: MessageTemplate[]; onClose: () => void
  /** The applications that were moved, with their new stage, so the board can follow. */
  onDone: (moved: { a: Applicant; stage: string }[]) => void
}) {
  const [stage, setStage] = useState(KEEP)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState('')
  const n = selected.length
  const noun = n === 1 ? 'applicant' : 'applicants'
  const firstName = (a: Applicant) => a.profile?.firstName?.trim() || ''

  const run = async () => {
    if (stage === KEEP && !message.trim()) { setError('Choose a stage, write a message, or both.'); document.getElementById('bulk-stage')?.focus(); return }
    setBusy(true); setError('')
    const moved: { a: Applicant; stage: string }[] = []
    const failed: string[] = []
    for (const [i, a] of selected.entries()) {
      setProgress(`Updating ${i + 1} of ${n}…`)
      try {
        if (stage !== KEEP && a.stage !== stage) { await api.updateStage(a.jobId, a.applicantId, stage); moved.push({ a, stage }) }
        if (message.trim()) {
          await api.messageApplicant(user, a.jobId, a.applicantId,
            fillTemplate(message.trim(), { name: firstName(a), job: a.jobTitle, company: user.name }))
        }
      } catch (e: any) { failed.push(`${firstName(a) || 'Applicant'} (${a.jobTitle}): ${e.message}`) }
    }
    setBusy(false); setProgress('')
    onDone(moved)
    if (failed.length) { setError(`Done for ${n - failed.length} of ${n}. Not done for: ${failed.join('; ')}`); return }
    toast(`Updated ${n} ${noun}.`, 'success')
    onClose()
  }

  return (
    <ModalDialog labelledBy="bulk-title" onClose={busy ? () => {} : onClose}>
      <div className="p-6">
        <h2 id="bulk-title" className="text-lg font-bold text-[#1a4fa0]">Update {n} {noun}</h2>
        <p className="mt-1 text-sm text-gray-700">{selected.map(a => `${`${a.profile?.firstName || ''} ${a.profile?.lastName || ''}`.trim() || 'Applicant'} (${a.jobTitle})`).join(', ')}</p>

        <label htmlFor="bulk-stage" className="field-label mt-4">Move to stage</label>
        <select id="bulk-stage" className="input" value={stage} onChange={e => setStage(e.target.value)} disabled={busy}>
          <option value={KEEP}>Keep their stage</option>
          {KANBAN_COLS.map(s => <option key={s} value={s}>{s}</option>)}
        </select>
        <p className="mt-1 text-sm text-gray-700">Each applicant is told about a stage change, as when you move them one by one.</p>

        <div className="mt-4">
          <TemplatePicker id="bulk-template" templates={templates} onUse={t => setMessage(t.text)} />
          <label htmlFor="bulk-message" className="field-label">Message to each (optional)</label>
          <textarea id="bulk-message" className="input resize-y h-28 text-sm" maxLength={1500} value={message} onChange={e => setMessage(e.target.value)} disabled={busy}
            aria-describedby="bulk-message-help" />
          <p id="bulk-message-help" className="mt-1 text-sm text-gray-700">{'{name}'} becomes each applicant's first name, {'{job}'} their job and {'{company}'} your company. It goes to their Messages.</p>
        </div>

        <p role="status" className="mt-3 text-sm font-semibold text-gray-900">{progress}</p>
        <ErrorMsg msg={error} />
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={run} disabled={busy} aria-busy={busy} className="btn-primary min-h-11 px-6 flex items-center gap-2 disabled:opacity-70">
            {busy ? <Spinner label="Updating" /> : `Update ${n} ${noun}`}
          </button>
          <button type="button" onClick={onClose} disabled={busy} className="min-h-11 px-6 rounded-md bg-gray-100 text-gray-800 font-semibold hover:bg-gray-200 disabled:opacity-60">Cancel</button>
        </div>
      </div>
    </ModalDialog>
  )
}
