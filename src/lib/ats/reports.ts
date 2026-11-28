// The numbers on the employer's Reports page, worked out from the applications the
// Applicants page already loads. The type of visual disability is left out of every
// figure and of the download, as it is out of the fit score (Republic Act No. 7277).
import { KANBAN_COLS } from '@/constants'
import { jobFit } from '@/lib/jobs/job-fit'
import type { Applicant, Job } from '@/types'

const DAY = 86_400_000

/** When the application entered `stage`, if that was recorded. */
export const enteredAt = (a: Applicant, stage: string) => [...(a.history || [])].reverse().find(h => h.stage === stage)?.at

/** Whole days from applying to being hired, or null. */
export function daysToHire(a: Applicant): number | null {
  const hired = a.stage === 'Hired' ? enteredAt(a, 'Hired') : undefined
  if (!hired || !a.appliedAt) return null
  return Math.max(0, Math.round((new Date(hired).getTime() - new Date(a.appliedAt).getTime()) / DAY))
}

export interface JobReport {
  job: Job | null; jobId: string; title: string
  total: number
  byStage: Record<string, number>
  averageFit: number | null
  interviews: number
  hired: number
  /** Average days from applying to being hired, for hires whose date was recorded. */
  averageDaysToHire: number | null
}

const average = (xs: number[]) => (xs.length ? Math.round(xs.reduce((a, b) => a + b, 0) / xs.length) : null)

function report(jobId: string, job: Job | null, title: string, apps: Applicant[]): JobReport {
  const byStage = Object.fromEntries(KANBAN_COLS.map(s => [s, apps.filter(a => a.stage === s).length]))
  const fits = apps.filter(a => a.job).map(a => jobFit(a.job!, a.profile).score)
  const days = apps.map(daysToHire).filter((d): d is number => d !== null)
  return {
    job, jobId, title, total: apps.length, byStage, averageFit: average(fits),
    interviews: apps.filter(a => a.interview).length, hired: byStage.Hired, averageDaysToHire: average(days),
  }
}

/** One report per job the employer posted (including jobs with no applicants yet), and one for all of them. */
export function hiringReports(jobs: Job[], applicants: Applicant[]): { perJob: JobReport[]; overall: JobReport } {
  const perJob = jobs.map(job => report(job.id, job, job.jobTitle, applicants.filter(a => a.jobId === job.id)))
  return { perJob, overall: report('all', null, 'All jobs', applicants) }
}

const csvCell = (v: unknown) => {
  const s = v === null || v === undefined ? '' : String(v)
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Every application, one row each, for a spreadsheet. */
export function applicantsCsv(applicants: Applicant[]): string {
  // in the employer's own time zone, as a spreadsheet reads it: "2026-12-01 10:00"
  const local = (iso?: string, withTime = false) => {
    const d = iso ? new Date(iso) : null
    if (!d || Number.isNaN(d.getTime())) return ''
    const p = (n: number) => String(n).padStart(2, '0')
    const date = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
    return withTime ? `${date} ${p(d.getHours())}:${p(d.getMinutes())}` : date
  }
  const day = (iso?: string) => local(iso)
  const head = ['Job', 'Applicant', 'Stage', 'Fit score', 'Applied', 'Interview', 'Interview answer', 'Hired on', 'Days to hire', 'Your rating']
  const rows = applicants.map(a => [
    a.jobTitle,
    `${a.profile?.firstName || ''} ${a.profile?.lastName || ''}`.trim() || 'Applicant',
    a.stage,
    a.job ? jobFit(a.job, a.profile).score : '',
    day(a.appliedAt),
    a.interview ? local(a.interview.at, true) : '',
    a.interview && a.reply?.interviewId === a.interview.id ? (a.reply.answer === 'confirmed' ? 'Confirmed' : 'Asked for another time') : a.interview ? 'No answer yet' : '',
    day(a.stage === 'Hired' ? enteredAt(a, 'Hired') : undefined),
    daysToHire(a),
    a.review?.rating ?? '',
  ])
  // the byte-order mark lets Excel read the ₱ and accented names correctly
  return '﻿' + [head, ...rows].map(r => r.map(csvCell).join(',')).join('\r\n')
}
