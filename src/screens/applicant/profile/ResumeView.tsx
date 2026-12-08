import type { ReactNode } from 'react'
import { getLang, t } from '@/lib/i18n'
import { formatDate, fullDateTime, initials } from '@/lib/format'
import { formatMobile } from '@/lib/phone'
import { fullName, resumeSections, yearsLabel } from '@/lib/resume'
import { openPrintableResume } from '@/lib/resume-print'
import { resultVars } from '@/lib/skills/typing-check'
import type { ApplicantProfile, Hire, ResumeProof } from '@/types'
import { PWD_BUTTON_ID } from './PwdIdDialog'

const formatUpdated = (iso?: string) => (iso ? fullDateTime(iso) : '')

/**
 * The saved resume, read-only, as an employer will read it. The story of the
 * applicant (about, experience, education) runs down the wide column;
 * the facts someone looks up (contact, skills, tools) sit in the side panel.
 * In the page's reading order the wide column comes first.
 */
export function ResumeView({ profile, skills, onEdit, onUpload, onUploadPwdId, onViewPwdId, onRemovePwdId, onDownloadFile, onRemoveFile, top, proof, allHires, onToggleHire }: {
  profile: ApplicantProfile; skills: string[]; onEdit: () => void
  /** Opens the form at "Fill in from your resume file". */
  onUpload: () => void
  /** Opens the PWD ID photo dialog; View and Remove act on the photo already added. */
  onUploadPwdId: () => void; onViewPwdId: () => void; onRemovePwdId: () => void
  onDownloadFile: () => void; onRemoveFile: () => void
  /** Shown above the resume, e.g. "Confirm your Gmail address". */
  top?: ReactNode
  /** What Blind Jobs vouches for: PWD ID verified, and the hires shown on the resume. */
  proof: ResumeProof
  /** Every job hired for through Blind Jobs, shown or not, so each can be hidden or shown again. */
  allHires: Hire[]
  onToggleHire: (jobId: string) => void
}) {
  const name = fullName(profile) || t('Your name')
  const updated = formatUpdated(profile.updatedAt)
  const sections = resumeSections(profile)
  const done = sections.filter(s => s.done).length
  const missing = sections.filter(s => !s.done).map(s => s.label)
  const experience = (profile.experience ?? []).filter(x => x.title.trim() || x.company.trim())
  const trainings = (profile.trainings || '').split('\n').map(x => x.trim()).filter(Boolean)
  // Saved values (disability type, work setups) are English; shown in the chosen language
  const tested = (profile.testedSkills ?? []).filter(r => r.passed)
  const hidden = new Set(profile.hiddenHires ?? [])
  const print = () => openPrintableResume({ ...profile, skills }, proof, t, getLang() === 'fil' ? 'fil' : 'en')
  const headline = [profile.disabilityType && t(profile.disabilityType), profile.location, (profile.workSetup ?? []).map(w => t(w)).join(` ${t('or')} `)].filter(Boolean)

  return (
    <div className="flex-1 p-4 sm:p-6 pb-24 sm:pb-24">
      {top}
      <article aria-labelledby="pf-view-title" className="w-full bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <header className="px-6 sm:px-8 py-6 flex flex-wrap items-center gap-5 border-b border-gray-200">
          {profile.photoUrl ? (
            <img src={profile.photoUrl} alt={t('Your profile photo')} className="w-20 h-20 shrink-0 rounded-full object-cover border border-gray-300" />
          ) : (
            <span aria-hidden="true" className="w-20 h-20 shrink-0 rounded-full bg-[#1a4fa0] text-white text-2xl font-bold grid place-items-center">
              {initials(name)}
            </span>
          )}
          <div className="flex-1 min-w-[12rem]">
            <p className="text-xs font-semibold uppercase tracking-wider text-gray-600">{t('My resume')}</p>
            <h1 id="pf-view-title" tabIndex={-1} className="text-3xl font-bold text-gray-900 leading-tight">{name}</h1>
            {headline.length > 0 && <p className="mt-0.5 text-base text-gray-700">{headline.join(' · ')}</p>}
            <p className="mt-1.5 inline-flex flex-wrap items-center gap-1.5 text-sm font-medium text-[#1a7a3c]">
              <span aria-hidden="true" className="w-5 h-5 rounded-full bg-[#1a7a3c] text-white text-xs grid place-items-center">✓</span>
              {t('Saved')}{updated && <span className="text-gray-600 font-normal">· {t('last updated {when}', { when: updated })}</span>}
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={onEdit} className="btn-primary min-h-11 flex items-center gap-2 px-5">
              <span aria-hidden="true">✎</span> {t('Edit resume')}
            </button>
            <button type="button" onClick={onUpload} className="min-h-11 px-5 rounded-md border border-[#1a4fa0] bg-white text-[#1a4fa0] font-semibold text-sm hover:bg-blue-50 flex items-center gap-2">
              <span aria-hidden="true">📄</span> {t('Upload resume file')}
            </button>
            <button type="button" id={PWD_BUTTON_ID} onClick={onUploadPwdId} className="min-h-11 px-5 rounded-md border border-[#1a4fa0] bg-white text-[#1a4fa0] font-semibold text-sm hover:bg-blue-50 flex items-center gap-2">
              <span aria-hidden="true">🆔</span> {t('Upload PWD ID')}
            </button>
            <button type="button" onClick={print} className="min-h-11 px-5 rounded-md border border-[#1a4fa0] bg-white text-[#1a4fa0] font-semibold text-sm hover:bg-blue-50 flex items-center gap-2">
              <span aria-hidden="true">⬇️</span> {t('Download or print')}<span className="sr-only">{t('(opens in a new tab)')}</span>
            </button>
          </div>
        </header>

        {/* Only while something is missing: a finished resume does not need a full-width bar saying so */}
        {missing.length > 0 && (
          <div className="px-6 sm:px-8 py-4 bg-[#eff6ff] border-b border-gray-200">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <p className="font-semibold text-gray-900">{t('Resume strength: {done} of {total} sections added', { done, total: sections.length })}</p>
              <div aria-hidden="true" className="flex-1 min-w-[8rem] h-2.5 rounded-full bg-white border border-[#1a4fa0] overflow-hidden">
                <div className="h-full bg-[#1a4fa0]" style={{ width: `${(done / sections.length) * 100}%` }} />
              </div>
            </div>
            <p className="mt-1 text-sm text-gray-700">{t('Still to add: {items}. A fuller resume helps employers understand your skills.', { items: missing.join(', ') })}</p>
          </div>
        )}

        <div className="px-6 sm:px-8 py-7 grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-8 min-w-0">
            <ResumeSection id="pf-v-about" title={t('About me')}>
              {profile.about?.trim()
                ? <p className="text-base text-gray-900 whitespace-pre-line max-w-4xl">{profile.about}</p>
                : <Empty>{t('No introduction added yet.')}</Empty>}
            </ResumeSection>

            <ResumeSection id="pf-v-skills" title={t('Skills')}>
              <ChipList items={skills} empty={t('No skills added yet.')} />
            </ResumeSection>

            <ResumeSection id="pf-v-exp" title={t('Work experience')}>
              {allHires.length > 0 && (
                <ul className="space-y-4 mb-4">
                  {allHires.map(h => (
                    <li key={h.jobId} className={`border-l-4 pl-4 ${hidden.has(h.jobId) ? 'border-gray-400' : 'border-green-700'}`}>
                      <p className="text-base font-semibold text-gray-900">{h.jobTitle}</p>
                      <p className="text-sm text-gray-700">{[h.company, formatDate(h.hiredAt)].filter(Boolean).join(' · ')}</p>
                      <p className={`text-sm font-semibold ${hidden.has(h.jobId) ? 'text-gray-700' : 'text-green-800'}`}>
                        {hidden.has(h.jobId)
                          ? t('Hidden from your resume. Employers do not see it.')
                          : <><span aria-hidden="true">✓ </span>{t('Verified: hired through Blind Jobs')}</>}
                      </p>
                      <button type="button" onClick={() => onToggleHire(h.jobId)}
                        className="mt-1 min-h-11 text-sm font-semibold text-[#1a4fa0] underline">
                        {hidden.has(h.jobId) ? t('Show on my resume') : t('Hide from my resume')}<span className="sr-only">: {h.jobTitle}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              {experience.length ? (
                <ul className="space-y-4">
                  {experience.map((x, i) => (
                    <li key={i} className="border-l-4 border-[#1a4fa0] pl-4">
                      <p className="text-base font-semibold text-gray-900">{x.title || 'Untitled role'}</p>
                      <p className="text-sm text-gray-700">{[x.company, yearsLabel(x.period)].filter(Boolean).join(' · ')}</p>
                    </li>
                  ))}
                </ul>
              ) : !allHires.length && <Empty>{t('No work experience added.')}</Empty>}
            </ResumeSection>

            <ResumeSection id="pf-v-edu" title={t('Education and training')}>
              <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-3">
                <ResumeItem label={t('Highest education')} value={profile.educationLevel && t(profile.educationLevel)} />
                <ResumeItem label={t('School and course')} value={profile.school} />
                <div className="sm:col-span-2">
                  <dt className="text-sm text-gray-600">{t('Trainings and certifications')}</dt>
                  <dd className="text-base font-medium text-gray-900">
                    {trainings.length
                      ? <ul className="list-disc pl-5 space-y-0.5">{trainings.map(t => <li key={t}>{t}</li>)}</ul>
                      : <span className="text-gray-600 font-normal">{t('Not provided')}</span>}
                  </dd>
                </div>
              </dl>
            </ResumeSection>

            <ResumeSection id="pf-v-acc" title={t('Accommodations I would ask for')}>
              {(profile.accommodations ?? []).length
                // sentences, not chips: these are requests an employer reads in full
                ? <ul className="list-disc pl-5 space-y-1 text-base text-gray-900">{profile.accommodations!.map(a => <li key={a}>{t(a)}</li>)}</ul>
                : <Empty>{t('Not provided')}</Empty>}
            </ResumeSection>
          </div>

          <div className="space-y-7 min-w-0 bg-gray-50 rounded-xl border border-gray-200 p-5 self-start w-full">
            <ResumeSection id="pf-v-verified" title={t('Verified by Blind Jobs')}>
              {proof.pwdVerified || tested.length || proof.hires.length ? (
                <ul className="space-y-2 text-sm text-gray-900">
                  {proof.pwdVerified && <li><span aria-hidden="true" className="text-green-800">✓ </span>{t('PWD ID verified')}</li>}
                  {tested.map(r => (
                    <li key={r.skill}><span aria-hidden="true" className="text-green-800">✓ </span>
                      {t('{skill} tested: {result}', { skill: t(r.skill), result: t('{wpm} words a minute, {pct}% accurate', resultVars(r)) })}</li>
                  ))}
                  {proof.hires.length > 0 && <li><span aria-hidden="true" className="text-green-800">✓ </span>{t('Hired through Blind Jobs: {n}', { n: proof.hires.length })}</li>}
                </ul>
              ) : <Empty>{t('Nothing yet. Take the typing check above. Everything else on your resume is what you wrote.')}</Empty>}
            </ResumeSection>

            <ResumeSection id="pf-v-file" title={t('My resume file')}>
              {profile.resumeFile ? (
                <div className="space-y-2">
                  <p className="text-base font-medium text-gray-900 break-all">{profile.resumeFile.name}</p>
                  <p className="text-sm text-gray-700">{t('{size} KB, attached {date}. Employers you apply to can download it.', { size: Math.max(1, Math.round(profile.resumeFile.size / 1024)), date: formatDate(profile.resumeFile.uploadedAt) })}</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={onDownloadFile} className="min-h-11 px-3 rounded-md border border-gray-500 bg-white text-sm font-semibold text-gray-800 hover:bg-gray-100">{t('Download')}<span className="sr-only">: {profile.resumeFile.name}</span></button>
                    <button type="button" onClick={onRemoveFile} className="min-h-11 px-3 rounded-md border border-red-700 bg-white text-sm font-semibold text-red-800 hover:bg-red-50">{t('Remove')}<span className="sr-only">: {profile.resumeFile.name}</span></button>
                  </div>
                </div>
              ) : <Empty>{t('None attached. Choose Upload resume file to add one and fill in your profile from it.')}</Empty>}
            </ResumeSection>

            <ResumeSection id="pf-v-pwd" title={t('My PWD ID')}>
              {profile.pwdIdFile ? (
                <div className="space-y-2">
                  <p className="text-sm text-gray-700">{t('Photo added {date}. Employers you apply to can see it.', { date: formatDate(profile.pwdIdFile.uploadedAt) })}</p>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" onClick={onViewPwdId} className="min-h-11 px-3 rounded-md border border-gray-500 bg-white text-sm font-semibold text-gray-800 hover:bg-gray-100">{t('View')}<span className="sr-only">: {t('PWD ID photo')} {t('(opens in a new tab)')}</span></button>
                    <button type="button" onClick={onRemovePwdId} className="min-h-11 px-3 rounded-md border border-red-700 bg-white text-sm font-semibold text-red-800 hover:bg-red-50">{t('Remove')}<span className="sr-only">: {t('PWD ID photo')}</span></button>
                  </div>
                </div>
              ) : <Empty>{t('None added. Optional: choose Upload PWD ID to add a photo of it for employers.')}</Empty>}
            </ResumeSection>

            <ResumeSection id="pf-v-contact" title={t('Contact')}>
              <dl className="space-y-3">
                {profile.email && <ResumeItem label={t('Email')} value={profile.email} />}
                <ResumeItem label={t('Mobile number')} value={formatMobile(profile.mobile)} />
                <ResumeItem label={t('City or province')} value={profile.location} />
              </dl>
            </ResumeSection>

            <ResumeSection id="pf-v-personal" title={t('Personal details')}>
              <dl className="space-y-3">
                <ResumeItem label={t('Disability type')} value={profile.disabilityType && t(profile.disabilityType)} />
                <ResumeItem label={t('Gender')} value={profile.gender && t(profile.gender)} />
              </dl>
            </ResumeSection>

            <ResumeSection id="pf-v-tools" title={t('Tools and preferences')}>
              <div className="space-y-4">
                <Group label={t('Assistive technology')}><ChipList items={profile.assistiveTech ?? []} empty={t('Not provided')} /></Group>
                <Group label={t('Preferred work setup')}><ChipList items={profile.workSetup ?? []} empty={t('Not provided')} /></Group>
                <Group label={t('Languages')}><ChipList items={profile.languages ?? []} empty={t('Not provided')} /></Group>
              </div>
            </ResumeSection>

          </div>
        </div>

        <footer className="px-6 sm:px-8 py-4 bg-gray-50 border-t border-gray-200 text-sm text-gray-700">
          {t('Employers see this resume when you apply for a job.')}
        </footer>
      </article>
    </div>
  )
}

function ResumeSection({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section aria-labelledby={id}>
      <h2 id={id} tabIndex={-1} className="focus:outline-none text-sm font-bold uppercase tracking-wider text-[#1a4fa0] pb-2 mb-3 border-b border-gray-200">{title}</h2>
      {children}
    </section>
  )
}

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="text-sm text-gray-600 mb-1.5">{label}</h3>
      {children}
    </div>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return <p className="text-sm text-gray-600">{children}</p>
}

function ResumeItem({ label, value }: { label: string; value?: string }) {
  return (
    <div>
      <dt className="text-sm text-gray-600">{label}</dt>
      <dd className="text-base font-medium text-gray-900 break-words">{value || <span className="text-gray-600 font-normal">{t('Not provided')}</span>}</dd>
    </div>
  )
}

function ChipList({ items, empty }: { items: string[]; empty: string }) {
  if (!items.length) return <Empty>{empty}</Empty>
  return (
    <ul className="flex flex-wrap gap-2">
      {items.map(s => (
        <li key={s} className="px-3 py-1 rounded-full border border-[#1a4fa0] bg-white text-[#1a4fa0] font-semibold text-sm">{t(s)}</li>
      ))}
    </ul>
  )
}
