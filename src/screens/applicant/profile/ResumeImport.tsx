import { useRef, useState } from 'react'
import { api } from '@/lib/api'
import { t, useLang } from '@/lib/i18n'
import { formatMobile } from '@/lib/phone'
import { MAX_EXPERIENCE, yearsLabel } from '@/lib/resume'
import { parseResume, type ResumeFindings } from '@/lib/resume-import/parse'
import { MAX_ATTACH_BYTES, readResumeText, RESUME_TYPES, ResumeFileError } from '@/lib/resume-import/read-file'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { BTN_SECONDARY } from '@/components/ui/PageCard'
import { Spinner } from '@/components/ui/Spinner'
import type { ApplicantProfile, ResumeFileInfo } from '@/types'

const ERROR_ID = 'ri-error'

interface Item { key: string; group: string; label: string; on: boolean }

/**
 * "Fill in from my resume file", at the top of the resume form: the applicant picks a
 * PDF, Word or text file; it is read on their device; every skill, past job, school
 * and so on found in it is listed with a tick box; the ticked ones go into the form
 * below, where they can still be changed before Save resume. Optionally the file is
 * attached, so employers they apply to can download it.
 */
export function ResumeImport({ userId, profile, skills, onApply }: {
  userId: string
  profile: ApplicantProfile; skills: string[]
  /** The form with the ticked items added; `resumeFile` is set when the file was attached. */
  onApply: (next: ApplicantProfile, nextSkills: string[]) => void
}) {
  useLang()
  const [phase, setPhase] = useState<'idle' | 'reading' | 'review' | 'done'>('idle')
  const [file, setFile] = useState<File | null>(null)
  const [found, setFound] = useState<ResumeFindings | null>(null)
  const [items, setItems] = useState<Item[]>([])
  const [attach, setAttach] = useState(true)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const inputRef = useRef<HTMLInputElement>(null)
  const reviewRef = useRef<HTMLHeadingElement>(null)
  const noteRef = useRef<HTMLParagraphElement>(null)

  const choose = async (f: File | undefined) => {
    if (!f) return
    setFile(f); setError(''); setNote(''); setPhase('reading')
    try {
      const text = await readResumeText(f)
      if (text.replace(/\s/g, '').length < 30) throw new ResumeFileError('No text could be read from this file. It may be a scanned picture of a resume. Try a PDF or Word file made on a computer, or type your details below.')
      const r = parseResume(text)
      setFound(r); setItems(listItems(r, profile, skills)); setAttach(f.size <= MAX_ATTACH_BYTES)
      setPhase('review')
      requestAnimationFrame(() => reviewRef.current?.focus())
    } catch (e: any) {
      setPhase('idle')
      setError(e instanceof ResumeFileError ? t(e.message) : t('This file could not be read: {reason}', { reason: e.message }))
      requestAnimationFrame(() => inputRef.current?.focus())
    } finally { if (inputRef.current) inputRef.current.value = '' }
  }

  const toggle = (key: string) => setItems(list => list.map(i => (i.key === key ? { ...i, on: !i.on } : i)))

  const apply = async () => {
    if (!found || !file) return
    const on = new Set(items.filter(i => i.on).map(i => i.key))
    const newJobs = found.experience.filter((_, i) => on.has(`exp:${i}`))
    const keptJobs = (profile.experience ?? []).filter(x => x.title.trim() || x.company.trim())
    if (keptJobs.length + newJobs.length > MAX_EXPERIENCE) {
      setError(t('Your resume can list up to {n} past jobs, and you already have {have}. Untick some jobs, or remove one in the form first.', { n: MAX_EXPERIENCE, have: keptJobs.length }))
      return
    }
    setBusy(true); setError('')
    let resumeFile: ResumeFileInfo | undefined
    let attachNote = ''
    if (attach) {
      try { resumeFile = await api.saveResumeFile(userId, file); attachNote = t('Your file is attached for employers.') }
      catch (e: any) { attachNote = t('Your file could not be attached: {reason}', { reason: e.message }) }
    }
    const pick = (group: string, list: string[]) => list.filter(x => on.has(`${group}:${x}`))
    const trainings = found.trainings.filter((_, i) => on.has(`tr:${i}`))
    const next: ApplicantProfile = {
      ...profile,
      assistiveTech: [...(profile.assistiveTech ?? []), ...pick('at', found.assistiveTech)],
      languages: [...(profile.languages ?? []), ...pick('lang', found.languages)],
      ...(on.has('edu') && { educationLevel: found.educationLevel }),
      ...(on.has('school') && { school: found.school }),
      ...(on.has('about') && { about: found.about }),
      ...(on.has('mobile') && { mobile: found.mobile }),
      ...(trainings.length > 0 && { trainings: [profile.trainings?.trim(), ...trainings].filter(Boolean).join('\n') }),
      experience: [...keptJobs, ...newJobs],
      ...(resumeFile && { resumeFile }),
    }
    const nextSkills = [...skills, ...pick('skill', found.skills)]
    onApply(next, nextSkills)
    setBusy(false)
    setPhase('done')
    setNote([on.size
      ? t('Added {n} items to the form below. Check them, then choose Save resume at the bottom of the page.', { n: on.size })
      : t('Nothing was added to the form.'), attachNote].filter(Boolean).join(' '))
    requestAnimationFrame(() => noteRef.current?.focus())
  }

  const groups = [...new Set(items.map(i => i.group))]
  return (
    <section aria-labelledby="ri-title" className="mb-6 rounded-xl border-2 border-[#1a4fa0] bg-blue-50 p-4 sm:p-5">
      <h2 id="ri-title" className="text-lg font-bold text-gray-900">{t('Fill in from your resume file')}</h2>
      <p className="mt-1 text-sm text-gray-900">
        {t('Have a resume already? Choose the file (PDF, Word or text, up to 5 MB). Blind Jobs reads it on this device and lists the skills, jobs and schooling it finds. You choose what to add.')}
      </p>

      {(phase === 'idle' || phase === 'done') && (
        <div className="mt-3">
          <label htmlFor="ri-file" className="field-label">{phase === 'done' ? t('Read another file') : t('Resume file')}</label>
          <input ref={inputRef} id="ri-file" type="file" accept={RESUME_TYPES} onChange={(e) => choose(e.target.files?.[0])}
            aria-invalid={!!error} aria-describedby={error ? ERROR_ID : undefined}
            className="block w-full text-sm text-gray-900 file:mr-3 file:min-h-11 file:px-4 file:rounded-md file:border-0 file:bg-[#1a4fa0] file:text-white file:font-semibold file:cursor-pointer" />
        </div>
      )}
      {phase === 'reading' && <p role="status" className="mt-3 flex items-center gap-2 text-sm text-gray-900"><Spinner /> {t('Reading {file}…', { file: file?.name || '' })}</p>}
      <ErrorMsg id={ERROR_ID} msg={error} />
      {phase === 'done' && <p ref={noteRef} tabIndex={-1} role="status" className="mt-3 text-sm font-semibold text-gray-900 focus:outline-none">{note}</p>}

      {phase === 'review' && found && (
        <div className="mt-4">
          <h3 ref={reviewRef} tabIndex={-1} className="font-bold text-gray-900 focus:outline-none">
            {items.length ? t('Found in {file}: {n} items', { file: file?.name || '', n: items.length }) : t('Nothing new found in {file}', { file: file?.name || '' })}
          </h3>
          <p className="mt-1 text-sm text-gray-800">
            {items.length
              ? t('Untick anything that is wrong. Only ticked items are added to the form; nothing is saved until you choose Save resume.')
              : t('Everything Blind Jobs could pick out is already on your profile, or the file has no headings such as Skills, Work Experience or Education.')}
          </p>
          <div className="mt-3 space-y-4">
            {groups.map(g => (
              <fieldset key={g} className="rounded-lg border border-gray-300 bg-white p-3">
                <legend className="px-1 font-semibold text-gray-900">{g}</legend>
                <ul className="space-y-1">
                  {items.filter(i => i.group === g).map(i => (
                    <li key={i.key}>
                      <label className="flex items-start gap-2 min-h-11 py-1 text-sm text-gray-900 cursor-pointer">
                        <input type="checkbox" checked={i.on} onChange={() => toggle(i.key)} className="mt-0.5 w-5 h-5 shrink-0 accent-[#1a4fa0]" />
                        <span className="break-words">{i.label}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </fieldset>
            ))}
          </div>
          <label className="mt-4 flex items-start gap-2 min-h-11 text-sm text-gray-900 cursor-pointer">
            <input type="checkbox" checked={attach} disabled={!!file && file.size > MAX_ATTACH_BYTES} onChange={(e) => setAttach(e.target.checked)}
              aria-describedby="ri-attach-help" className="mt-0.5 w-5 h-5 shrink-0 accent-[#1a4fa0]" />
            <span>{t('Also attach {file} to my profile, so employers I apply to can download it', { file: file?.name || '' })}</span>
          </label>
          <p id="ri-attach-help" className="text-sm text-gray-700 ml-7">
            {file && file.size > MAX_ATTACH_BYTES ? t('This file is over 2 MB, so it cannot be attached; it can still be read.') : t('It replaces any file attached before. You can remove it later.')}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            <button type="button" onClick={apply} disabled={busy} aria-busy={busy} className="btn-primary min-h-11 px-5 flex items-center gap-2 disabled:opacity-70">
              {busy ? <Spinner label={t('Adding')} /> : t('Add the ticked items')}
            </button>
            <button type="button" className={BTN_SECONDARY} onClick={() => { setPhase('idle'); setFound(null); requestAnimationFrame(() => inputRef.current?.focus()) }}>{t('Cancel')}</button>
          </div>
        </div>
      )}
    </section>
  )
}

/** One tick box per thing found that the profile does not have yet. */
function listItems(f: ResumeFindings, p: ApplicantProfile, skills: string[]): Item[] {
  const out: Item[] = []
  const lower = (list: string[] | undefined) => new Set((list ?? []).map(s => s.toLowerCase()))
  const mySkills = lower(skills), myAt = lower(p.assistiveTech), myLangs = lower(p.languages)
  f.skills.filter(s => !mySkills.has(s.toLowerCase())).forEach(s => out.push({ key: `skill:${s}`, group: t('Skills'), label: t(s), on: true }))
  f.experience.forEach((x, i) => {
    const dup = (p.experience ?? []).some(e => e.title.trim().toLowerCase() === x.title.toLowerCase())
    if (!dup) out.push({ key: `exp:${i}`, group: t('Work experience'), label: [x.title, x.company, yearsLabel(x.period)].filter(Boolean).join(' · '), on: true })
  })
  if (f.educationLevel && f.educationLevel !== p.educationLevel) {
    out.push({ key: 'edu', group: t('Education and training'), label: p.educationLevel ? t('Highest education: {level} (in place of {old})', { level: t(f.educationLevel), old: t(p.educationLevel) }) : t('Highest education: {level}', { level: t(f.educationLevel) }), on: !p.educationLevel })
  }
  if (f.school && f.school !== p.school) {
    out.push({ key: 'school', group: t('Education and training'), label: p.school ? t('School: {school} (in place of {old})', { school: f.school, old: p.school }) : t('School: {school}', { school: f.school }), on: !p.school })
  }
  const myTrainings = new Set((p.trainings || '').split('\n').map(x => x.trim().toLowerCase()))
  f.trainings.forEach((x, i) => { if (!myTrainings.has(x.toLowerCase())) out.push({ key: `tr:${i}`, group: t('Trainings and certifications'), label: x, on: true }) })
  f.assistiveTech.filter(x => !myAt.has(x.toLowerCase())).forEach(x => out.push({ key: `at:${x}`, group: t('Assistive technology'), label: t(x), on: true }))
  f.languages.filter(x => !myLangs.has(x.toLowerCase())).forEach(x => out.push({ key: `lang:${x}`, group: t('Languages'), label: t(x), on: true }))
  if (f.about && f.about !== p.about?.trim()) {
    out.push({ key: 'about', group: t('About me'), label: p.about?.trim() ? t('{text} (in place of your current text)', { text: f.about }) : f.about, on: !p.about?.trim() })
  }
  if (f.mobile && !p.mobile) out.push({ key: 'mobile', group: t('Mobile number'), label: formatMobile(f.mobile), on: true })
  return out
}
