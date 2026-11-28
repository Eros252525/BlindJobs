import { useState } from 'react'
import { api } from '@/lib/api'
import { STARTER_TEMPLATES } from '@/lib/ats/templates'
import { toast } from '@/lib/toast'
import { ModalDialog } from '@/components/ui/ModalDialog'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { Spinner } from '@/components/ui/Spinner'
import type { MessageTemplate } from '@/types'

/**
 * "Use a saved message" above a message box. A list and a button, not a list that
 * fills the box as it changes: arrowing through a closed list would replace the
 * message at every step.
 */
export function TemplatePicker({ id, templates, onUse }: { id: string; templates: MessageTemplate[]; onUse: (t: MessageTemplate) => void }) {
  const [picked, setPicked] = useState(templates[0]?.id ?? '')
  if (!templates.length) return null
  const chosen = templates.find(t => t.id === picked) ?? templates[0]
  return (
    <div className="mb-3 flex flex-wrap items-end gap-2">
      <div className="flex-1 min-w-[12rem]">
        <label htmlFor={id} className="field-label">Saved message</label>
        <select id={id} className="input" value={chosen.id} onChange={e => setPicked(e.target.value)}>
          {templates.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
        </select>
      </div>
      <button type="button" onClick={() => onUse(chosen)}
        className="min-h-11 px-4 rounded-md border border-[#1a4fa0] bg-white text-sm font-semibold text-[#1a4fa0] hover:bg-blue-50">
        Use it<span className="sr-only">: {chosen.name}</span>
      </button>
    </div>
  )
}

/** The employer's saved messages: change, add or delete them. Saved together with one button. */
export function TemplatesDialog({ employerId, templates, onClose, onSaved }: {
  employerId: string; templates: MessageTemplate[]; onClose: () => void; onSaved: (t: MessageTemplate[]) => void
}) {
  const [list, setList] = useState<MessageTemplate[]>(templates)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const set = (id: string, patch: Partial<MessageTemplate>) => setList(l => l.map(t => (t.id === id ? { ...t, ...patch } : t)))

  const add = () => {
    const id = crypto.randomUUID()
    setList(l => [...l, { id, name: '', text: '' }])
    setTimeout(() => document.getElementById(`tpl-name-${id}`)?.focus(), 0)
  }

  const save = async () => {
    const empty = list.find(t => !t.name.trim() || !t.text.trim())
    if (empty) {
      setError('Each saved message needs a name and a message. Fill them in, or delete the empty one.')
      document.getElementById(`tpl-${!empty.name.trim() ? 'name' : 'text'}-${empty.id}`)?.focus()
      return
    }
    setBusy(true); setError('')
    try {
      const clean = list.map(t => ({ ...t, name: t.name.trim(), text: t.text.trim() }))
      await api.saveTemplates(employerId, clean)
      onSaved(clean)
      toast('Saved messages updated.', 'success')
      onClose()
    } catch (e: any) { setError(`Not saved: ${e.message}`) }
    finally { setBusy(false) }
  }

  return (
    <ModalDialog labelledBy="tpl-title" onClose={onClose} wide>
      <div className="p-6">
        <h2 id="tpl-title" className="text-lg font-bold text-[#1a4fa0]">Saved messages</h2>
        <p className="mt-1 text-sm text-gray-700">
          Reuse them when you hire, reject or message applicants. <strong>{'{name}'}</strong> becomes the applicant's first name, <strong>{'{job}'}</strong> the job and <strong>{'{company}'}</strong> your company.
        </p>
        <ul className="mt-4 space-y-4">
          {list.map((t, i) => (
            <li key={t.id} className="rounded-lg border border-gray-200 p-3">
              <fieldset>
                <legend className="text-sm font-semibold text-gray-900">Saved message {i + 1}{t.name.trim() ? `: ${t.name}` : ''}</legend>
                <label htmlFor={`tpl-name-${t.id}`} className="field-label mt-2">Name</label>
                <input id={`tpl-name-${t.id}`} className="input" maxLength={80} value={t.name} onChange={e => set(t.id, { name: e.target.value })} />
                <label htmlFor={`tpl-text-${t.id}`} className="field-label mt-2">Message</label>
                <textarea id={`tpl-text-${t.id}`} className="input resize-y h-24 text-sm" maxLength={1500} value={t.text} onChange={e => set(t.id, { text: e.target.value })} />
                <button type="button" onClick={() => setList(l => l.filter(x => x.id !== t.id))}
                  className="mt-2 min-h-11 px-3 text-sm font-semibold text-red-700 hover:underline">
                  Delete<span className="sr-only"> saved message {i + 1}</span>
                </button>
              </fieldset>
            </li>
          ))}
        </ul>
        <div className="mt-3 flex flex-wrap gap-2">
          <button type="button" onClick={add} className="min-h-11 px-4 rounded-md border border-[#1a4fa0] bg-white text-sm font-semibold text-[#1a4fa0] hover:bg-blue-50">Add a saved message</button>
          <button type="button" onClick={() => setList(STARTER_TEMPLATES)} className="min-h-11 px-4 rounded-md border border-gray-500 bg-white text-sm text-gray-900 hover:bg-gray-50">Start over with the examples</button>
        </div>
        <ErrorMsg msg={error} />
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" onClick={save} disabled={busy} aria-busy={busy} className="btn-primary min-h-11 px-6 flex items-center gap-2 disabled:opacity-70">
            {busy ? <Spinner label="Saving" /> : 'Save'}
          </button>
          <button type="button" onClick={onClose} className="min-h-11 px-6 rounded-md bg-gray-100 text-gray-800 font-semibold hover:bg-gray-200">Close without saving</button>
        </div>
      </div>
    </ModalDialog>
  )
}
