// The job-fit score: how well one job suits one applicant, as a number from 0 to
// 100 and, more importantly, the reasons behind it. The applicant's Jobs screen
// and the employer's applicant view both read it from here, so the two always
// show the same number for the same pair.
//
// What goes in: skills, work setup, location and experience. What never goes in: the type of visual
// disability, which may not count against an applicant (Magna Carta for Persons
// with Disability, RA 7277).
import { isCommonSkill, isGoodMatch, jobSkillList, matchReason, relatedExperience, sameArea, skillMatch, skillMatches, skillWeight } from '@/lib/jobs/matching'
import { passedSkills } from '@/lib/skills/typing-check'
import type { ApplicantProfile, Job } from '@/types'

export type FitPartId = 'skills' | 'setup' | 'location' | 'experience'

export interface FitPart {
  id: FitPartId
  label: string
  /** Points earned and points possible; the possible points of all parts add up to 100. */
  earned: number
  max: number
  /** Why, in a sentence the applicant or employer can read. */
  reason: string
  /** What the applicant could do to raise this part, when there is something. */
  tip?: string
}

export interface JobFit {
  score: number
  parts: FitPart[]
  /** False when the employer limited the job to visual categories the applicant is not in. */
  eligible: boolean
  /** Why the score is lower than its parts add up to, when it was capped (see NO_MAIN_SKILL_CAP). */
  cap?: string
  summary: string
}

// Share of the score each part carries. A part that does not apply to a job (no
// skills listed, no work setup given) is left out and the rest are scaled up
// to 100, so a job is never marked down for something it did not ask for.
const WEIGHTS: Record<FitPartId, number> = { skills: 50, setup: 20, location: 15, experience: 15 }

// Being good at Typing does not make someone a web developer. When a job names
// skills beyond the common ones and none of those is on the profile, the score
// stays a Low fit however well the setup, place and experience suit: they do not
// matter if the person cannot do the work.
export const NO_MAIN_SKILL_CAP = 24

const isRemote = (job: Job) => /remote|work from home|wfh/i.test(`${job.jobType || ''} ${job.location || ''}`)

// Past jobs the applicant listed, as a stand-in for the level a job asks for
const NEEDED_JOBS: Record<string, number> = { 'Entry Level': 0, Intermediate: 1, 'Senior Level': 2 }

export function jobFit(job: Job, p: ApplicantProfile | null | undefined): JobFit {
  const profile = p || {}
  const raw: (Omit<FitPart, 'earned' | 'max'> & { share: number })[] = []

  // Skills: the share of the job's listed skills that the applicant has, with
  // common skills such as Typing counting a quarter as much (see skillWeight). A
  // skill the applicant passed a Blind Jobs skills check for counts in full: it is
  // proved, not only listed, so for that job it weighs as much as any other skill.
  const wanted = jobSkillList(job)
  const tested = passedSkills(profile.testedSkills)
  const mine = [...(profile.skills || []).filter(Boolean), ...tested]
  if (wanted.length) {
    const hits = wanted.filter(s => skillMatches(s, mine))
    const lacking = wanted.filter(s => !hits.includes(s))
    const proved = hits.filter(s => skillMatches(s, tested))
    const weightOf = (s: string) => (proved.includes(s) ? 1 : skillWeight(s))
    const weigh = (list: string[]) => list.reduce((sum, s) => sum + weightOf(s), 0)
    raw.push({
      id: 'skills', label: 'Skills', share: weigh(hits) / weigh(wanted),
      reason: (hits.length
        ? `${hits.length} of ${wanted.length} required skills match: ${hits.join(', ')}.`
        : `None of the ${wanted.length} required skills are on the profile yet.`)
        + (proved.length ? ` Tested on Blind Jobs: ${proved.join(', ')}.` : ''),
      tip: lacking.length ? `Not on the profile: ${lacking.join(', ')}.` : undefined,
    })
  }

  // Work setup: the job's setup is one the applicant said they want
  const setups = profile.workSetup || []
  if (job.jobType) {
    const ok = setups.includes(job.jobType)
    raw.push({
      id: 'setup', label: 'Work setup', share: ok ? 1 : 0,
      reason: !setups.length ? `The job is ${job.jobType}; no preferred work setup is on the profile.`
        : ok ? `The job is ${job.jobType}, a preferred setup.`
        : `The job is ${job.jobType}; the profile prefers ${setups.join(', ')}.`,
      tip: !setups.length ? 'Add a preferred work setup to the profile.' : undefined,
    })
  }

  // Location: a remote job suits anywhere; otherwise the same city or province
  if (isRemote(job)) {
    raw.push({ id: 'location', label: 'Location', share: 1, reason: 'The job can be done from home, so location does not matter.' })
  } else if (job.location?.trim()) {
    const near = sameArea(job.location, profile.location || '')
    raw.push({
      id: 'location', label: 'Location', share: near ? 1 : 0,
      reason: !profile.location?.trim() ? `The job is in ${job.location}; no location is on the profile.`
        : near ? `The job is in ${job.location}, the same area as ${profile.location}.`
        : `The job is in ${job.location}; the profile says ${profile.location}.`,
      tip: !profile.location?.trim() ? 'Add a location to the profile.' : undefined,
    })
  }

  // Experience: past jobs listed, against the level the job asks for. A past job
  // related to this one counts in full, any other past job half.
  if (job.experienceLevel && job.experienceLevel in NEEDED_JOBS) {
    const need = NEEDED_JOBS[job.experienceLevel]
    const listed = (profile.experience || []).filter(x => x.title?.trim()).length
    const related = relatedExperience(job, profile)
    const have = related.length + (listed - related.length) / 2
    const relatedNote = related.length ? ` Related past work: ${related.join(', ')}.` : ''
    raw.push({
      id: 'experience', label: 'Experience', share: need === 0 ? 1 : Math.min(1, have / need),
      reason: (need === 0 ? 'An entry-level job: no past experience is required.'
        : `${/^[aeiou]/i.test(job.experienceLevel) ? 'An' : 'A'} ${job.experienceLevel.toLowerCase()} job; ${listed} past job${listed === 1 ? ' is' : 's are'} listed on the profile.`) + relatedNote,
      tip: need > have ? 'Add past work to the profile, if there is more.' : undefined,
    })
  }

  // The score is the sum of the parts as shown, so the reasons add up to it; the one
// exception is the cap below, and then `cap` says why.
  const maxes = shareOut(raw.map(part => WEIGHTS[part.id]), 100)
  const parts: FitPart[] = raw.map(({ share, ...part }, i) => ({ ...part, max: maxes[i], earned: Math.round(share * maxes[i]) }))
  const total = parts.reduce((sum, part) => sum + part.earned, 0)
  const mainSkills = wanted.filter(s => !isCommonSkill(s))
  const noMainSkill = mainSkills.length > 0 && !mainSkills.some(s => skillMatches(s, mine))
  const score = noMainSkill ? Math.min(total, NO_MAIN_SKILL_CAP) : total
  const cap = noMainSkill && total > NO_MAIN_SKILL_CAP
    ? `Kept at ${NO_MAIN_SKILL_CAP}, not ${total}: none of the job's main skills (${mainSkills.join(', ')}) are on the profile, so setup, location and experience cannot make it a better fit.`
    : undefined

  const cats = job.disabilityCategories || []
  const eligible = !cats.length || cats.some(c => c.toLowerCase() === (profile.disabilityType || '').toLowerCase())

  return { score, parts, eligible, cap, summary: fitSummary(score, parts, eligible) }
}

/** Splits `total` whole points in proportion to `weights`; leftover points go to the largest remainders. */
function shareOut(weights: number[], total: number): number[] {
  const sum = weights.reduce((a, b) => a + b, 0)
  if (!sum) return weights.map(() => 0)
  const exact = weights.map(w => (w / sum) * total)
  const out = exact.map(Math.floor)
  const byRemainder = exact.map((x, i) => ({ i, rest: x - out[i] })).sort((a, b) => b.rest - a.rest)
  const left = total - out.reduce((a, b) => a + b, 0)
  for (let k = 0; k < left; k++) out[byRemainder[k].i]++
  return out
}

export function fitLabel(score: number): string {
  if (score >= 75) return 'Strong fit'
  if (score >= 50) return 'Good fit'
  if (score >= 25) return 'Partial fit'
  return 'Low fit'
}

function fitSummary(score: number, parts: FitPart[], eligible: boolean): string {
  if (!eligible) return 'The employer has limited this job to other visual categories.'
  const best = [...parts].filter(part => part.earned > 0).sort((a, b) => b.earned - a.earned)[0]
  return `${fitLabel(score)}, ${score} out of 100.` +
    (best ? ` Strongest part: ${best.label.toLowerCase()}.` : '')
}

export interface JobSuggestion { job: Job; fit: JobFit; because: string }

/**
 * The jobs to suggest to an applicant, best fit first: the ones that match their
 * skills and past work closely enough (isGoodMatch: two skills, not only common
 * ones like Typing, or one skill and related work). Nothing is suggested until
 * the profile lists a skill. Jobs limited to another visual category are never suggested.
 */
export function suggestJobs(jobs: Job[], p: ApplicantProfile | null | undefined): JobSuggestion[] {
  if (!p || !(p.skills || []).some(Boolean)) return []
  const out: JobSuggestion[] = []
  for (const { job, fit } of rankJobs(jobs, p)) {
    if (!fit.eligible) continue
    const m = skillMatch(job, p)
    if (!isGoodMatch(job, m)) continue
    out.push({ job, fit, because: matchReason(m) })
  }
  return out
}

/**
 * Jobs in the order to show an applicant: the ones they may apply to first, by
 * score, with the newest first among equal scores.
 */
export function rankJobs(jobs: Job[], p: ApplicantProfile | null | undefined): { job: Job; fit: JobFit }[] {
  return jobs
    .map(job => ({ job, fit: jobFit(job, p) }))
    .sort((a, b) =>
      Number(b.fit.eligible) - Number(a.fit.eligible) ||
      b.fit.score - a.fit.score ||
      (b.job.createdAt || '').localeCompare(a.job.createdAt || ''))
}
