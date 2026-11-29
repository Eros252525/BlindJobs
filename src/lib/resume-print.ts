// The printable resume: one plain page the applicant (or an employer they applied
// to) can print or save as a PDF with the browser's Print. Real headings, lists and
// a language set, so a PDF saved from it reads well with a screen reader too.
// What Blind Jobs vouches for (PWD ID verified, hired through Blind Jobs, tested
// skills) is marked as such; everything else is what the applicant wrote.
import { formatDate } from '@/lib/format'
import { formatMobile } from '@/lib/phone'
import { fullName, yearsLabel } from '@/lib/resume'
import { resultVars } from '@/lib/skills/typing-check'
import { downloadFile } from '@/lib/ats/interview'
import type { ApplicantProfile, ResumeProof } from '@/types'

type Tr = (en: string, vars?: Record<string, string | number>) => string

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!))

export function resumeHtml(p: ApplicantProfile, proof: ResumeProof, tr: Tr, lang: string): string {
  const name = fullName(p) || tr('Resume')
  const tested = (p.testedSkills || []).filter(r => r.passed)
  const experience = (p.experience || []).filter(x => x.title?.trim() || x.company?.trim())
  const trainings = (p.trainings || '').split('\n').map(x => x.trim()).filter(Boolean)
  const list = (items: string[]) => (items.length ? `<ul>${items.map(i => `<li>${esc(i)}</li>`).join('')}</ul>` : `<p class="none">${esc(tr('Not provided'))}</p>`)
  const section = (title: string, body: string) => `<section><h2>${esc(title)}</h2>${body}</section>`
  const contact = [p.email, formatMobile(p.mobile), p.location].filter(Boolean).map(esc).join(' · ')
  const verifiedItems = [
    proof.pwdVerified ? tr('PWD ID verified by Blind Jobs (checked in the DOH PWD Registry)') : '',
    ...tested.map(r => tr('{skill}: {result} (tested on Blind Jobs, {date})', { skill: tr(r.skill), result: tr('{wpm} words a minute, {pct}% accurate', resultVars(r)), date: formatDate(r.at) })),
    ...proof.hires.map(h => tr('Hired as {job} at {company} through Blind Jobs ({date})', { job: h.jobTitle, company: h.company, date: formatDate(h.hiredAt) })),
  ].filter(Boolean)

  return `<!doctype html>
<html lang="${esc(lang)}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(tr('Resume of {name}', { name }))}</title>
<style>
  body { font: 16px/1.55 Arial, Helvetica, sans-serif; color: #111; background: #fff; max-width: 780px; margin: 0 auto; padding: 24px 20px 48px; }
  h1 { font-size: 30px; margin: 0; } h2 { font-size: 17px; text-transform: uppercase; letter-spacing: .05em; color: #1a4fa0; border-bottom: 2px solid #1a4fa0; padding-bottom: 3px; margin: 26px 0 8px; }
  .sub { margin: 4px 0 0; color: #333; } ul { margin: 0; padding-left: 22px; } li { margin: 2px 0; } .none { color: #444; margin: 0; }
  .verified { border: 2px solid #166534; background: #f0fdf4; border-radius: 8px; padding: 10px 14px; }
  .verified h2 { color: #166534; border-color: #166534; margin-top: 0; }
  .job { margin: 0 0 8px; } .job strong { display: block; } footer { margin-top: 32px; font-size: 14px; color: #333; }
  .bar { display: flex; gap: 12px; align-items: center; flex-wrap: wrap; margin-bottom: 20px; padding: 12px; border-radius: 8px; background: #eff6ff; }
  .bar button { font: inherit; font-weight: bold; min-height: 44px; padding: 0 18px; border-radius: 6px; border: 0; background: #1a4fa0; color: #fff; cursor: pointer; }
  .bar button:focus-visible { outline: 3px solid #111; outline-offset: 2px; }
  @media print { .bar { display: none; } body { padding: 0; } }
</style></head><body>
<div class="bar" role="region" aria-label="${esc(tr('Print'))}">
  <button type="button" onclick="window.print()">${esc(tr('Print or save as PDF'))}</button>
  <span>${esc(tr('In the Print window, choose "Save as PDF" to keep a file.'))}</span>
</div>
<header>
  <h1>${esc(name)}</h1>
  ${contact ? `<p class="sub">${contact}</p>` : ''}
  ${p.disabilityType ? `<p class="sub">${esc(tr(p.disabilityType))}${(p.workSetup || []).length ? ` · ${esc((p.workSetup || []).map(w => tr(w)).join(` ${tr('or')} `))}` : ''}</p>` : ''}
</header>
<main>
${verifiedItems.length ? `<section class="verified"><h2>${esc(tr('Verified by Blind Jobs'))}</h2><ul>${verifiedItems.map(i => `<li>${esc(i)}</li>`).join('')}</ul></section>` : ''}
${p.about?.trim() ? section(tr('About me'), `<p>${esc(p.about).replace(/\n/g, '<br>')}</p>`) : ''}
${section(tr('Skills'), list((p.skills || []).map(s => tr(s))))}
${section(tr('Work experience'), experience.length || proof.hires.length
    ? [...proof.hires.map(h => `<p class="job"><strong>${esc(h.jobTitle)}</strong>${esc([h.company, tr('hired through Blind Jobs, {date}', { date: formatDate(h.hiredAt) })].filter(Boolean).join(' · '))}</p>`),
      ...experience.map(x => `<p class="job"><strong>${esc(x.title || '')}</strong>${esc([x.company, yearsLabel(x.period)].filter(Boolean).join(' · '))}</p>`)].join('')
    : `<p class="none">${esc(tr('No work experience added.'))}</p>`)}
${section(tr('Education and training'), list([[p.educationLevel && tr(p.educationLevel), p.school].filter(Boolean).join(', '), ...trainings].filter(Boolean) as string[]))}
${section(tr('Assistive technology'), list(p.assistiveTech || []))}
${(p.languages || []).length ? section(tr('Languages'), list((p.languages || []).map(l => tr(l)))) : ''}
${(p.accommodations || []).length ? section(tr('Accommodations I would ask for'), list((p.accommodations || []).map(a => tr(a)))) : ''}
</main>
<footer>${esc(tr('Made with Blind Jobs on {date}. Items under "Verified by Blind Jobs" were checked by Blind Jobs; the rest was written by the applicant.', { date: formatDate(new Date().toISOString()) }))}</footer>
</body></html>`
}

/**
 * Opens the printable resume in a new tab. If the browser blocks the tab, the page
 * is downloaded as a file instead, to open and print from there.
 */
export function openPrintableResume(p: ApplicantProfile, proof: ResumeProof, tr: Tr, lang: string) {
  const html = resumeHtml(p, proof, tr, lang)
  const w = window.open('', '_blank')
  if (w) {
    w.document.open(); w.document.write(html); w.document.close()
    w.focus()
    return
  }
  const file = (fullName(p) || 'resume').replace(/[^\w.-]+/g, '-').toLowerCase()
  downloadFile(`${file}-resume.html`, html, 'text/html;charset=utf-8')
}
