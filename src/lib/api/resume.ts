// What Blind Jobs vouches for on a resume: a verified PWD ID, jobs hired for through
// Blind Jobs, and skills checks passed here. Shown on the applicant's resume, to the
// employers they apply to, and on the printable resume (lib/resume-print.ts).
import { betterResult } from '@/lib/skills/typing-check'
import { MAX_ATTACH_BYTES } from '@/lib/resume-import/read-file'
import type { ShrunkPhoto } from '@/lib/image'
import type { Hire, ResumeFileInfo, ResumeProof, TestedSkill } from '@/types'
import { kvDelete, kvGet, kvSet } from './client'
import { getVerification } from './verification'

/**
 * Jobs this applicant was hired for through Blind Jobs, newest first: applications an
 * employer moved to Hired. The date is when it reached Hired, or when they applied
 * for applications from before stage dates were kept.
 */
export async function getHires(applicantId: string): Promise<Hire[]> {
  const applied = (await kvGet(`applied_jobs:${applicantId}`))?.jobIds || []
  const rows = await Promise.all(applied.map(async (jobId: string) => {
    const [app, job] = await Promise.all([kvGet(`application:${jobId}:${applicantId}`), kvGet(`job:${jobId}`)])
    if (!app || app.stage !== 'Hired' || !job) return null
    const hiredAt = [...(app.history || [])].reverse().find((h: any) => h.stage === 'Hired')?.at || app.appliedAt || ''
    return { jobId, jobTitle: job.jobTitle || 'Job', company: job.companyName || '', hiredAt } as Hire
  }))
  return rows.filter((h): h is Hire => !!h).sort((a, b) => b.hiredAt.localeCompare(a.hiredAt))
}

/** PWD ID verified, and the hires the applicant has not hidden from their resume. */
export async function getResumeProof(applicantId: string): Promise<ResumeProof> {
  const [verification, hires, profile] = await Promise.all([getVerification(applicantId), getHires(applicantId), kvGet(`applicant_profile:${applicantId}`)])
  const hidden = new Set<string>(profile?.hiddenHires || [])
  return { pwdVerified: verification.status === 'approved', hires: hires.filter(h => !hidden.has(h.jobId)) }
}

/**
 * Keeps a skills check result if it beats the one saved. A passed skill is added to
 * the profile's skills if it is not there yet. Returns what the profile now holds.
 */
export async function saveSkillCheck(applicantId: string, result: TestedSkill): Promise<{ testedSkills: TestedSkill[]; skills: string[] }> {
  const profile = await kvGet(`applicant_profile:${applicantId}`) || {}
  const list: TestedSkill[] = Array.isArray(profile.testedSkills) ? profile.testedSkills : []
  const best = betterResult(list.find(r => r.skill === result.skill), result)
  const testedSkills = [...list.filter(r => r.skill !== result.skill), best]
  const skills: string[] = Array.isArray(profile.skills) ? profile.skills : []
  const nextSkills = best.passed && !skills.some(s => s.toLowerCase() === result.skill.toLowerCase()) ? [...skills, result.skill] : skills
  await kvSet(`applicant_profile:${applicantId}`, { ...profile, testedSkills, skills: nextSkills })
  return { testedSkills, skills: nextSkills }
}

/** Shows or hides one hire on the applicant's resume. */
export async function setHireHidden(applicantId: string, jobId: string, hidden: boolean): Promise<string[]> {
  const profile = await kvGet(`applicant_profile:${applicantId}`) || {}
  const now = new Set<string>(profile.hiddenHires || [])
  if (hidden) now.add(jobId); else now.delete(jobId)
  const hiddenHires = [...now]
  await kvSet(`applicant_profile:${applicantId}`, { ...profile, hiddenHires })
  return hiddenHires
}

// ── the applicant's own resume file ──────────────────────────────────────────


const asDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result))
  r.onerror = () => reject(new Error('The file could not be read.'))
  r.readAsDataURL(file)
})

/** Attaches the file to the applicant's profile, in place of any earlier one. */
export async function saveResumeFile(applicantId: string, file: File): Promise<ResumeFileInfo> {
  if (file.size > MAX_ATTACH_BYTES) throw new Error('Files up to 2 MB can be attached. Save a smaller copy, for example as PDF without pictures.')
  const info: ResumeFileInfo = { name: file.name, type: file.type || 'application/octet-stream', size: file.size, uploadedAt: new Date().toISOString() }
  await kvSet(`resume_file:${applicantId}`, { ...info, dataUrl: await asDataUrl(file) })
  const profile = await kvGet(`applicant_profile:${applicantId}`) || {}
  await kvSet(`applicant_profile:${applicantId}`, { ...profile, resumeFile: info })
  return info
}

export async function removeResumeFile(applicantId: string) {
  await kvDelete(`resume_file:${applicantId}`)
  const profile = await kvGet(`applicant_profile:${applicantId}`) || {}
  await kvSet(`applicant_profile:${applicantId}`, { ...profile, resumeFile: null })
}

// ── a photo of the applicant's PWD ID ────────────────────────────────────────
// Kept like the resume file: the applicant adds or removes it, and the employers they
// apply to can see it. Blind Jobs does not check it.

/** Adds the photo (already shrunk, lib/image.ts) in place of any earlier one. */
export async function savePwdIdPhoto(applicantId: string, photo: ShrunkPhoto): Promise<ResumeFileInfo> {
  const info: ResumeFileInfo = { name: photo.name, type: photo.type, size: photo.size, uploadedAt: new Date().toISOString() }
  await kvSet(`pwd_id_file:${applicantId}`, { ...info, dataUrl: photo.dataUrl })
  const profile = await kvGet(`applicant_profile:${applicantId}`) || {}
  await kvSet(`applicant_profile:${applicantId}`, { ...profile, pwdIdFile: info })
  return info
}

export async function removePwdIdPhoto(applicantId: string) {
  await kvDelete(`pwd_id_file:${applicantId}`)
  const profile = await kvGet(`applicant_profile:${applicantId}`) || {}
  await kvSet(`applicant_profile:${applicantId}`, { ...profile, pwdIdFile: null })
}

/** The photo as a data URL, for the applicant and the employers they applied to; null if there is none. */
export async function getPwdIdPhoto(applicantId: string): Promise<string | null> {
  const row = await kvGet(`pwd_id_file:${applicantId}`)
  // Only an image stored as a data URL: never load an address someone wrote into the row
  return typeof row?.dataUrl === 'string' && /^data:image\/(jpeg|png|webp);base64,/.test(row.dataUrl) ? row.dataUrl : null
}

/** Saves the attached file to this device, under its own name. */
export async function downloadResumeFile(applicantId: string) {
  const row = await kvGet(`resume_file:${applicantId}`)
  // Only a file stored as a data URL: never fetch an address someone wrote into the row
  if (typeof row?.dataUrl !== 'string' || !row.dataUrl.startsWith('data:')) throw new Error('The file is no longer attached.')
  const blob = await (await fetch(row.dataUrl)).blob()
  const url = URL.createObjectURL(blob)
  const a = Object.assign(document.createElement('a'), { href: url, download: row.name || 'resume' })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
