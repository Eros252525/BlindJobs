import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { formatDate, stageColor } from '@/lib/format'
import { yearsLabel } from '@/lib/resume'
import { formatMobile } from '@/lib/phone'
import { fitLabel, jobFit } from '@/lib/jobs/job-fit'
import { interviewWhen } from '@/lib/ats/interview'
import { fillTemplate, STARTER_TEMPLATES } from '@/lib/ats/templates'
import { toast } from '@/lib/toast'
import { openDataUrl } from '@/lib/image'
import { openPrintableResume } from '@/lib/resume-print'
import { resultVars } from '@/lib/skills/typing-check'
import { KANBAN_COLS } from '@/constants'
import { useUpdateTick } from '@/hooks/useUpdateTick'
import { ModalDialog } from '@/components/ui/ModalDialog'
import { Spinner } from '@/components/ui/Spinner'
import type { Applicant, Conversation, Hire, Job, MessageTemplate, User } from '@/types'
import { FitAndAccommodations } from './applicants/FitAndAccommodations'
import { InterviewPanel } from './applicants/InterviewPanel'
import { ReviewPanel } from './applicants/ReviewPanel'
import { HistoryPanel } from './applicants/HistoryPanel'
import { TemplatePicker, TemplatesDialog } from './applicants/Templates'
import { BulkDialog } from './applicants/BulkDialog'

const keyOf = (a: Pick<Applicant, 'jobId' | 'applicantId'>) => `${a.jobId}:${a.applicantId}`
const FIT_LEVELS = ['Strong fit', 'Good fit', 'Partial fit', 'Low fit']
// English with {name} filled in: employer screens are English only
const englishText = (en: string, vars?: Record<string, string | number>) => (vars ? en.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? '')) : en)

const SORTS = { fit: 'Best fit first', newest: 'Newest first', rating: 'Your rating', interview: 'Interview soonest' } as const
type Sort = keyof typeof SORTS

export function EmpApplicantsScreen({ user, initialJobId }: { user: User; initialJobId?: string | null }) {
  const [applicants, setApplicants] = useState<Applicant[]>([])
  const [filter, setFilter] = useState('All Posted Jobs')
  const [jobs, setJobs] = useState<Job[]>([])
  const [modal, setModal] = useState<Applicant | null>(null)
  // Jobs the open applicant was hired for through Blind Jobs (null while loading)
  const [hires, setHires] = useState<Hire[] | null>(null)
  // The open applicant's PWD ID photo: a data URL, 'loading', or null when there is none
  const [pwdPhoto, setPwdPhoto] = useState<string | null>(null)
  const [modalStep, setModalStep] = useState<'main' | 'hire' | 'reject' | 'discuss'>('main')
  const [responseMsg, setResponseMsg] = useState('')
  const [updating, setUpdating] = useState(false)
  // Until the first load ends the board says so, instead of showing every column empty
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  // Finding and choosing applicants, and the saved messages
  const [search, setSearch] = useState('')
  const [fitFilter, setFitFilter] = useState('')
  const [sort, setSort] = useState<Sort>('fit')
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [bulkOpen, setBulkOpen] = useState(false)
  const [templates, setTemplates] = useState<MessageTemplate[]>(STARTER_TEMPLATES)
  const [templatesOpen, setTemplatesOpen] = useState(false)

  // reloads when the bell reports a new application, so the board matches what it said
  const reload = useUpdateTick()
  useEffect(() => {
    api.getEmployerApplicants(user.id)
      .then(a => { setApplicants(a); setLoadError('') })
      .catch((e: any) => setLoadError(`Couldn't load your applicants: ${e.message}. Reload the page to try again.`))
      .finally(() => setLoading(false))
  }, [user.id, reload])

  useEffect(() => {
    api.getEmployerJobs(user.id).then((js: Job[]) => {
      setJobs(js)
      // opened from a job's "Candidates" button: start filtered to that job
      const picked = js.find(j => j.id === initialJobId)
      if (picked) setFilter(picked.jobTitle)
    }).catch(() => {})
  }, [user.id, initialJobId])

  useEffect(() => { api.getTemplates(user.id).then(t => { if (t) setTemplates(t) }).catch(() => {}) }, [user.id])

  // The same score and reasons the applicant sees on the Jobs page (job-fit.ts)
  const fitOf = (a: Applicant) => (a.job ? jobFit(a.job, a.profile) : null)

  const fullName = (a: Applicant) =>
    a.profile ? `${a.profile.firstName || ''} ${a.profile.lastName || ''}`.trim() || 'Applicant' : 'Applicant'
  // The interview counts only with the answer given to it, not to an earlier one
  const replyTo = (a: Applicant) => (a.interview && a.reply?.interviewId === a.interview.id ? a.reply : null)

  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const matchesSearch = (a: Applicant) => {
    if (!words.length) return true
    const hay = [fullName(a), a.jobTitle, ...(a.profile?.skills || []), a.profile?.location || ''].join(' ').toLowerCase()
    return words.every(w => hay.includes(w))
  }
  const sortValue = (a: Applicant): number | string => {
    if (sort === 'newest') return a.appliedAt || ''
    if (sort === 'rating') return a.review?.rating ?? -1
    if (sort === 'interview') return a.interview?.at ?? '9999'
    return fitOf(a)?.score ?? -1
  }
  const filtered = applicants
    .filter(a => filter === 'All Posted Jobs' || a.jobTitle === filter)
    .filter(matchesSearch)
    .filter(a => !fitFilter || (fitOf(a) && fitLabel(fitOf(a)!.score) === fitFilter))
    .map(a => ({ a, v: sortValue(a) }))
    // soonest interview ascending; everything else highest or newest first
    .sort((x, y) => (sort === 'interview' ? String(x.v).localeCompare(String(y.v)) : typeof x.v === 'number' ? (y.v as number) - (x.v as number) : String(y.v).localeCompare(String(x.v))))
    .map(x => x.a)
  const chosen = applicants.filter(a => selected.has(keyOf(a)))
  const filtering = words.length > 0 || !!fitFilter || filter !== 'All Posted Jobs'

  const toggle = (a: Applicant) => setSelected(s => { const n = new Set(s); if (n.has(keyOf(a))) n.delete(keyOf(a)); else n.add(keyOf(a)); return n })

  // One application changed: the board and the open window both follow
  const patch = (a: Pick<Applicant, 'jobId' | 'applicantId'>, change: Partial<Applicant>) => {
    setApplicants(prev => prev.map(x => (keyOf(x) === keyOf(a) ? { ...x, ...change } : x)))
    setModal(m => (m && keyOf(m) === keyOf(a) ? { ...m, ...change } : m))
  }
  // Stage moved here: its history gets the same entry the server added
  const movedTo = (a: Applicant, stage: string): Partial<Applicant> =>
    a.stage === stage ? {} : { stage, history: [...(a.history ?? [{ stage: 'New', at: a.appliedAt }]), { stage, at: new Date().toISOString() }] }

  const openModal = (a: Applicant) => {
    setModal(a); setModalStep('main'); setResponseMsg('')
    setHires(null)
    api.getResumeProof(a.applicantId).then(p => setHires(p.hires)).catch(() => setHires([]))
    // The PWD ID photo the applicant added, shown in the window like the profile photo
    setPwdPhoto(a.profile?.pwdIdFile ? 'loading' : null)
    if (a.profile?.pwdIdFile) {
      api.getPwdIdPhoto(a.applicantId)
        .then(url => setPwdPhoto(cur => (cur === 'loading' ? url : cur)))
        .catch(() => setPwdPhoto(cur => (cur === 'loading' ? null : cur)))
    }
  }
  const closeModal = () => { setModal(null); setModalStep('main'); setResponseMsg('') }

  const handleStageChange = async (a: Applicant, stage: string) => {
    setUpdating(true)
    try {
      await api.updateStage(a.jobId, a.applicantId, stage)
      patch(a, movedTo(a, stage))
      toast(`Moved to ${stage}.`, 'info')
    } catch (e: any) { toast(`Couldn't change the stage: ${e.message}`, 'error') }
    finally { setUpdating(false) }
  }

  const conversationFor = async (a: Applicant) => {
    const convs = await api.getConversations(user.id)
    return convs.find((c: Conversation) => c.applicantId === a.applicantId && c.jobId === a.jobId) ?? await api.createConversation({
      applicantId: a.applicantId, employerId: user.id,
      applicantName: fullName(a), employerName: user.name,
      jobTitle: a.jobTitle, jobId: a.jobId,
    })
  }

  const handleSendAndFinalize = async (stage: 'Hired' | 'Rejected') => {
    if (!modal) return
    setUpdating(true)
    try {
      await api.updateStage(modal.jobId, modal.applicantId, stage)
      patch(modal, movedTo(modal, stage))
      if (responseMsg.trim()) await api.sendMessage((await conversationFor(modal)).id, user.id, user.name, responseMsg.trim())
      toast(stage === 'Hired' ? 'Applicant hired and notified!' : 'Application rejected and applicant notified.', stage === 'Hired' ? 'success' : 'info')
      closeModal()
    } catch (e: any) { toast(`Couldn't finish: ${e.message}`, 'error') }
    finally { setUpdating(false) }
  }

  // Opens (or continues) the conversation for this application with a message about
  // accommodations. The stage is left alone: asking what someone needs is not a decision.
  const handleSendAccommodationMessage = async () => {
    if (!modal || !responseMsg.trim()) return
    setUpdating(true)
    try {
      await api.sendMessage((await conversationFor(modal)).id, user.id, user.name, responseMsg.trim())
      toast('Message sent. The conversation is on the Messages page.', 'success')
      setModalStep('main'); setResponseMsg('')
    } catch (e: any) { toast(`Message not sent: ${e.message}`, 'error') }
    finally { setUpdating(false) }
  }

  const startDiscussion = (a: Applicant) => {
    const asked = a.profile?.accommodations || []
    const first = a.profile?.firstName?.trim()
    setResponseMsg(
      `Hello${first ? ` ${first}` : ''}, thank you for applying for ${a.jobTitle}. ` +
      (asked.length
        ? `Your profile says you would ask for: ${asked.join('; ')}. We would like to talk about how to arrange these. `
        : 'We would like to make sure you have what you need to do this job well. ') +
      'Is there anything else that would help you at work, or during the interview?')
    setModalStep('discuss')
  }

  const applyTemplate = (t: MessageTemplate) => {
    if (!modal) return
    setResponseMsg(fillTemplate(t.text, { name: modal.profile?.firstName?.trim() || '', job: modal.jobTitle, company: user.name }))
  }

  return (
    <div className="flex-1 p-4 sm:p-6 pb-24 sm:pb-24 overflow-y-auto">
      {/* Header (sits on the blue backdrop, so white text) */}
      <div className="flex flex-wrap items-start justify-between gap-3 mb-4 text-white">
        <div>
          <h1 className="text-2xl font-bold">Applicant Tracking Board</h1>
          <p className="text-sm mt-0.5">Manage candidate pipelines, interviews and notes.</p>
        </div>
        <button type="button" onClick={() => setTemplatesOpen(true)}
          className="min-h-11 px-4 rounded-md bg-white text-[#1a4fa0] text-sm font-semibold hover:bg-blue-50">
          Saved messages
        </button>
      </div>

      {/* Find applicants */}
      <div role="search" aria-label="Find applicants" className="mb-3 bg-white rounded-xl p-3 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div>
          <label htmlFor="ats-search" className="field-label">Search name, skill or place</label>
          <input id="ats-search" type="search" className="input" value={search} onChange={e => setSearch(e.target.value)} />
        </div>
        <div>
          <label htmlFor="ats-filter" className="field-label">Job</label>
          <select id="ats-filter" className="input" value={filter} onChange={(e) => setFilter(e.target.value)}>
            <option>All Posted Jobs</option>
            {jobs.map(j => <option key={j.id}>{j.jobTitle}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ats-fit" className="field-label">Job fit</label>
          <select id="ats-fit" className="input" value={fitFilter} onChange={e => setFitFilter(e.target.value)}>
            <option value="">Any fit</option>
            {FIT_LEVELS.map(l => <option key={l}>{l}</option>)}
          </select>
        </div>
        <div>
          <label htmlFor="ats-sort" className="field-label">Order in each column</label>
          <select id="ats-sort" className="input" value={sort} onChange={e => setSort(e.target.value as Sort)}>
            {(Object.keys(SORTS) as Sort[]).map(s => <option key={s} value={s}>{SORTS[s]}</option>)}
          </select>
        </div>
      </div>

      <div role="status" className={loading || loadError ? 'mb-3 bg-white rounded-xl px-4 py-3 text-sm text-gray-900 flex items-center gap-2' : 'sr-only'}>
        {loading ? <><Spinner /> Loading applicants…</> : loadError || (filtering ? `${filtered.length} of ${applicants.length} applications shown.` : '')}
      </div>

      {/* Chosen applicants: what can be done to all of them */}
      {selected.size > 0 && (
        <div className="mb-3 bg-white rounded-xl px-4 py-3 flex flex-wrap items-center gap-3 border-2 border-[#1a4fa0]">
          <p className="text-sm font-semibold text-gray-900">{selected.size} selected</p>
          <button type="button" onClick={() => setBulkOpen(true)} className="btn-primary min-h-11 px-4">Update selected…</button>
          <button type="button" onClick={() => setSelected(new Set())} className="min-h-11 px-4 rounded-md border border-gray-500 bg-white text-sm text-gray-900 hover:bg-gray-50">Clear selection</button>
        </div>
      )}

      {/* Kanban */}
      {!loading && !loadError && <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        {KANBAN_COLS.map(col => {
          const colApps = filtered.filter(a => a.stage === col)
          return (
            <section key={col} aria-labelledby={`col-${col}`} className="flex flex-col bg-[#f1f5f9] rounded-xl p-3 shadow-lg">
              <div className="flex items-center justify-between pb-2 border-b-2 border-[#1a4fa0] mb-3">
                <h2 id={`col-${col}`} className="text-sm font-semibold text-gray-800">
                  {col}<span className="sr-only">, {colApps.length} candidate{colApps.length === 1 ? '' : 's'}</span>
                </h2>
                <span aria-hidden="true" className="bg-[#1a4fa0] text-white text-xs font-bold rounded-full w-5 h-5 flex items-center justify-center">{colApps.length}</span>
              </div>
              {colApps.length === 0
                ? <p className="text-xs text-gray-600 text-center py-2 sm:py-6">No candidates</p>
                : colApps.map(a => {
                  const fit = fitOf(a), reply = replyTo(a)
                  return (
                    <div key={keyOf(a)} className="flex items-start gap-2 bg-white border border-gray-200 rounded-lg p-2 shadow-sm mb-2 hover:shadow-md hover:border-[#1a4fa0] transition-all">
                      <input type="checkbox" checked={selected.has(keyOf(a))} onChange={() => toggle(a)}
                        aria-label={`Select ${fullName(a)}, ${a.jobTitle}`} className="mt-2 w-5 h-5 shrink-0 accent-[#1a4fa0]" />
                      <button data-card={keyOf(a)} onClick={() => openModal(a)} className="flex-1 min-w-0 text-left p-1 rounded">
                        <p className="text-sm font-semibold text-gray-900">{fullName(a)}</p>
                        <p className="text-xs text-gray-600 mb-2">{a.jobTitle}</p>
                        {fit && (
                          <span className="inline-flex items-center mr-1 mb-1 bg-blue-100 text-blue-700 text-[10px] px-2 py-0.5 rounded-full font-semibold">
                            {fitLabel(fit.score)}: {fit.score}/100
                          </span>
                        )}
                        {a.review?.rating && (
                          <span className="inline-flex items-center mr-1 mb-1 bg-yellow-100 text-yellow-800 text-[10px] px-2 py-0.5 rounded-full font-semibold">
                            Your rating: {a.review.rating} of 5
                          </span>
                        )}
                        {a.profile?.disabilityType && (
                          <span className="inline-flex items-center gap-1 mr-1 mb-1 bg-blue-50 text-blue-700 text-[10px] px-2 py-0.5 rounded-full border border-blue-200">
                            {a.profile.disabilityType}
                          </span>
                        )}
                        {a.pwdVerified && (
                          <span className="inline-flex items-center gap-1 mb-1 bg-green-50 text-green-800 text-[10px] px-2 py-0.5 rounded-full border border-green-700 font-semibold">
                            PWD ID verified
                          </span>
                        )}
                        {a.interview && (a.stage === 'Interviewing') && (
                          <span className="block mt-1 text-xs text-gray-800">
                            Interview {interviewWhen(a.interview.at, a.interview.minutes)}.{' '}
                            <span className={reply?.answer === 'confirmed' ? 'font-semibold text-[#1a7a3c]' : reply ? 'font-semibold text-[#a16207]' : ''}>
                              {!reply ? 'Not answered yet.' : reply.answer === 'confirmed' ? 'Confirmed.' : 'Asked for another time.'}
                            </span>
                          </span>
                        )}
                      </button>
                    </div>
                  )
                })
              }
            </section>
          )
        })}
      </div>}

      {/* Modal */}
      {modal && (
        <ModalDialog labelledBy="ats-dialog-title" onClose={closeModal} returnFocusTo={`[data-card="${keyOf(modal)}"]`} wide>
            {/* Modal header */}
            <div className="px-6 pt-6 pb-4 flex items-start justify-between gap-4">
              {modal.profile?.photoUrl && (
                <img src={modal.profile.photoUrl} alt={`Photo of ${fullName(modal)}`} className="w-16 h-16 shrink-0 rounded-full object-cover border border-gray-300" />
              )}
              <div className="flex-1 min-w-0">
                <h2 id="ats-dialog-title" className="text-lg font-bold text-[#1a4fa0]">{fullName(modal)}</h2>
                <p className="text-sm text-gray-600 mt-0.5">
                  Candidate for: <span className="font-semibold text-gray-700">
                    {applicants.filter(a => a.applicantId === modal.applicantId).map(a => a.jobTitle).join(', ')}
                  </span>
                </p>
              </div>
              <button type="button" onClick={closeModal} className="min-h-11 px-4 shrink-0 rounded-md border border-gray-500 bg-white text-sm font-semibold text-gray-800 hover:bg-gray-100">Close</button>
            </div>

            {/* Candidate info */}
            <div className="px-6 pb-4">
              {modal.profile?.about?.trim() && (
                <p className="text-sm text-gray-800 whitespace-pre-line mb-3 border-l-4 border-[#1a4fa0] pl-3">{modal.profile.about}</p>
              )}
              <div className="bg-gray-50 rounded-lg px-4 py-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm mb-4">
                <div><span className="font-semibold">Email:</span> <span className="text-gray-700">{/* an applicant who signs in with a username added any email only for password resets */}
                  {(!modal.profile?.username && modal.profile?.email) || 'Not shared. Reach this applicant in Messages or by phone.'}</span></div>
                <div><span className="font-semibold">Disability:</span> <span className="text-gray-700">{modal.profile?.disabilityType || '—'}</span>{' '}
                  {modal.pwdVerified
                    ? <span className="font-semibold text-green-800">(PWD ID verified by Blind Jobs)</span>
                    : <span className="text-gray-700">{modal.profile?.pwdIdFile ? '(PWD ID photo below)' : '(no PWD ID photo added)'}</span>}</div>
                {/* Added by the applicant; Blind Jobs does not check it */}
                {modal.profile?.pwdIdFile && (
                  <div className="sm:col-span-2">
                    <span className="font-semibold">PWD ID:</span>{' '}
                    {pwdPhoto === 'loading' ? <span className="text-gray-700" role="status">loading the photo…</span>
                      : !pwdPhoto ? <span className="text-gray-700">the applicant has removed the photo.</span>
                      : (
                        <span className="mt-1 flex flex-wrap items-end gap-3">
                          <img src={pwdPhoto} alt={`PWD ID of ${fullName(modal)}, as the applicant uploaded it`}
                            className="max-h-56 max-w-full rounded-lg border border-gray-400 bg-white object-contain" />
                          <button type="button" onClick={() => openDataUrl(pwdPhoto)}
                            className="min-h-11 px-4 rounded-md border border-gray-500 bg-white text-gray-800 text-sm font-semibold hover:bg-gray-100">
                            Open full size<span className="sr-only"> (opens in a new tab)</span>
                          </button>
                        </span>
                      )}
                  </div>
                )}
                <div><span className="font-semibold">Phone:</span> <span className="text-gray-700">{formatMobile(modal.profile?.mobile) || '—'}</span></div>
                <div><span className="font-semibold">Location:</span> <span className="text-gray-700">{modal.profile?.location || '—'}</span></div>
                <div className="sm:col-span-2"><span className="font-semibold">Skills:</span> <span className="text-gray-700">{(modal.profile?.skills || []).filter(Boolean).join(', ') || '—'}</span></div>
                <div className="sm:col-span-2"><span className="font-semibold">Education:</span> <span className="text-gray-700">{[modal.profile?.educationLevel, modal.profile?.school].filter(Boolean).join(', ') || '—'}</span></div>
                <div className="sm:col-span-2"><span className="font-semibold">Experience:</span> <span className="text-gray-700">
                  {(modal.profile?.experience || []).filter(x => x.title).map(x => [x.title, x.company, yearsLabel(x.period)].filter(Boolean).join(', ')).join('; ') || 'None listed'}
                </span></div>
                {/* What Blind Jobs vouches for; everything else here is as the applicant wrote it */}
                <div className="sm:col-span-2"><span className="font-semibold">Verified by Blind Jobs:</span>{' '}
                  {hires === null ? <span className="text-gray-700">checking…</span> : (() => {
                    const facts = [
                      modal.pwdVerified ? 'PWD ID verified' : '',
                      ...(modal.profile?.testedSkills || []).filter(r => r.passed).map(r => `${r.skill} tested: ${resultVars(r).wpm} words a minute, ${resultVars(r).pct}% accurate`),
                      ...hires.map(h => `Hired as ${h.jobTitle}${h.company ? ` at ${h.company}` : ''} through Blind Jobs, ${formatDate(h.hiredAt)}`),
                    ].filter(Boolean)
                    return facts.length
                      ? <ul className="mt-1 space-y-0.5 text-green-800 font-semibold">{facts.map(f => <li key={f}>{f}</li>)}</ul>
                      : <span className="text-gray-700">nothing yet; the rest is as the applicant wrote it.</span>
                  })()}
                </div>
                <div className="sm:col-span-2 flex flex-wrap gap-2">
                  <button type="button" disabled={hires === null}
                    onClick={() => modal.profile && openPrintableResume(modal.profile, { pwdVerified: !!modal.pwdVerified, hires: hires || [] }, englishText, 'en')}
                    className="min-h-11 px-4 rounded-md border border-[#1a4fa0] bg-white text-[#1a4fa0] text-sm font-semibold hover:bg-blue-50 disabled:opacity-60">
                    Print or save resume<span className="sr-only"> (opens in a new tab)</span>
                  </button>
                  {modal.profile?.resumeFile && (
                    <button type="button" onClick={() => api.downloadResumeFile(modal.applicantId).catch((e: any) => toast(e.message, 'error'))}
                      className="min-h-11 px-4 rounded-md border border-gray-500 bg-white text-gray-800 text-sm font-semibold hover:bg-gray-100">
                      Download the applicant's own file ({modal.profile.resumeFile.name})
                    </button>
                  )}
                </div>
                <div className="sm:col-span-2"><span className="font-semibold">Assistive technology:</span> <span className="text-gray-700">{(modal.profile?.assistiveTech || []).join(', ') || '—'}</span></div>
                <div><span className="font-semibold">Work setup:</span> <span className="text-gray-700">{(modal.profile?.workSetup || []).join(', ') || '—'}</span></div>
                <div><span className="font-semibold">Languages:</span> <span className="text-gray-700">{(modal.profile?.languages || []).join(', ') || '—'}</span></div>
                <div className="flex items-center gap-2">
                  <span className="font-semibold">Current Pipeline:</span>
                  <span className={`text-xs font-semibold px-2 py-0.5 rounded ${stageColor(modal.stage)}`}>{modal.stage}</span>
                </div>
              </div>

              <FitAndAccommodations applicant={modal} />

              <div className="mb-4 space-y-4">
                <InterviewPanel key={`iv-${keyOf(modal)}`} user={user} applicant={modal}
                  onChanged={iv => patch(modal, { interview: iv, ...(iv ? movedTo(modal, 'Interviewing') : {}) })} />
                <ReviewPanel applicant={modal} onSaved={review => patch(modal, { review })} />
                <HistoryPanel applicant={modal} />
              </div>

              {/* Step: main */}
              {modalStep === 'main' && (
                <>
                  <div className="mb-4">
                    <label htmlFor="ats-stage" className="text-sm font-semibold text-gray-800 block mb-2">Change Pipeline Stage:</label>
                    <select id="ats-stage" value={modal.stage} disabled={updating}
                      onChange={(e) => handleStageChange(modal, e.target.value)}
                      className="input w-full">
                      {KANBAN_COLS.map(s => <option key={s}>{s}</option>)}
                    </select>
                  </div>
                  <button onClick={() => startDiscussion(modal)}
                    className="w-full mb-3 min-h-11 bg-white border border-[#1a4fa0] text-[#1a4fa0] hover:bg-blue-50 font-semibold rounded-full py-2.5 text-sm flex items-center justify-center gap-2 transition-colors">
                    Discuss accommodations
                  </button>
                  <div className="flex gap-3 pt-2">
                    <button onClick={() => setModalStep('hire')}
                      className="flex-1 bg-[#1a7a3c] hover:bg-[#155f30] text-white font-semibold rounded-full py-2.5 text-sm flex items-center justify-center gap-2 transition-colors">
                      Accept &amp; Hire
                    </button>
                    <button onClick={() => setModalStep('reject')}
                      className="flex-1 bg-red-700 hover:bg-red-800 text-white font-semibold rounded-full py-2.5 text-sm flex items-center justify-center gap-2 transition-colors">
                      Reject Application
                    </button>
                  </div>
                </>
              )}

              {/* Step: hire */}
              {modalStep === 'hire' && (
                <>
                  <div className="mb-4">
                    <TemplatePicker id="ats-tpl-hire" templates={templates} onUse={applyTemplate} />
                    <label htmlFor="ats-msg-hire" className="text-sm font-semibold text-gray-800 block mb-2">Write message for Acceptance</label>
                    <textarea id="ats-msg-hire" className="input resize-none h-28 font-mono text-sm"
                      placeholder="Type response details here..."
                      value={responseMsg} onChange={(e) => setResponseMsg(e.target.value)} />
                  </div>
                  <div className="flex gap-3 justify-end">
                    <button onClick={() => handleSendAndFinalize('Hired')} disabled={updating}
                      className="bg-[#1a7a3c] hover:bg-[#155f30] text-white font-semibold rounded-full px-6 py-2.5 text-sm flex items-center gap-2 transition-colors disabled:opacity-60">
                      {updating ? <Spinner label="Hiring" /> : 'Send & Hire'}
                    </button>
                    <button onClick={() => setModalStep('main')}
                      className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-full px-6 py-2.5 text-sm transition-colors">
                      Back
                    </button>
                  </div>
                </>
              )}

              {/* Step: discuss accommodations */}
              {modalStep === 'discuss' && (
                <>
                  <div className="mb-4">
                    <label htmlFor="ats-msg-discuss" className="text-sm font-semibold text-gray-800 block mb-2">Message about accommodations</label>
                    <textarea id="ats-msg-discuss" className="input resize-none h-36 text-sm" aria-describedby="ats-msg-discuss-help"
                      value={responseMsg} onChange={(e) => setResponseMsg(e.target.value)} />
                    <p id="ats-msg-discuss-help" className="mt-1 text-xs text-gray-600">
                      A draft to edit. Ask what the applicant needs rather than deciding for them. Sending it does not change their stage.
                    </p>
                  </div>
                  <div className="flex gap-3 justify-end">
                    <button onClick={handleSendAccommodationMessage} disabled={updating || !responseMsg.trim()}
                      className="bg-[#1a4fa0] hover:bg-[#1558a8] text-white font-semibold rounded-full px-6 py-2.5 text-sm flex items-center gap-2 transition-colors disabled:opacity-60">
                      {updating ? <Spinner label="Sending" /> : 'Send message'}
                    </button>
                    <button onClick={() => { setModalStep('main'); setResponseMsg('') }}
                      className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-full px-6 py-2.5 text-sm transition-colors">
                      Back
                    </button>
                  </div>
                </>
              )}

              {/* Step: reject */}
              {modalStep === 'reject' && (
                <>
                  <div className="mb-4">
                    <TemplatePicker id="ats-tpl-reject" templates={templates} onUse={applyTemplate} />
                    <label htmlFor="ats-msg-reject" className="text-sm font-semibold text-gray-800 block mb-2">Write message for Rejection</label>
                    <textarea id="ats-msg-reject" className="input resize-none h-28 font-mono text-sm"
                      placeholder="Type response details here..."
                      value={responseMsg} onChange={(e) => setResponseMsg(e.target.value)} />
                  </div>
                  <div className="flex gap-3 justify-end">
                    <button onClick={() => handleSendAndFinalize('Rejected')} disabled={updating}
                      className="bg-red-700 hover:bg-red-800 text-white font-semibold rounded-full px-6 py-2.5 text-sm flex items-center gap-2 transition-colors disabled:opacity-60">
                      {updating ? <Spinner label="Rejecting" /> : 'Send & Reject'}
                    </button>
                    <button onClick={() => setModalStep('main')}
                      className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-full px-6 py-2.5 text-sm transition-colors">
                      Back
                    </button>
                  </div>
                </>
              )}
            </div>
        </ModalDialog>
      )}

      {bulkOpen && (
        <BulkDialog user={user} selected={chosen} templates={templates} onClose={() => setBulkOpen(false)}
          onDone={moved => { for (const { a, stage } of moved) patch(a, movedTo(a, stage)); setSelected(new Set()) }} />
      )}
      {templatesOpen && (
        <TemplatesDialog employerId={user.id} templates={templates} onClose={() => setTemplatesOpen(false)} onSaved={setTemplates} />
      )}
    </div>
  )
}
