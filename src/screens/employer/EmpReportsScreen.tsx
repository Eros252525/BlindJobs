import { useEffect, useState } from 'react'
import { api } from '@/lib/api'
import { applicantsCsv, hiringReports, type JobReport } from '@/lib/ats/reports'
import { downloadFile } from '@/lib/ats/interview'
import { KANBAN_COLS } from '@/constants'
import { useUpdateTick } from '@/hooks/useUpdateTick'
import { Spinner } from '@/components/ui/Spinner'
import type { Applicant, Job, User } from '@/types'

const pct = (n: number, of: number) => (of ? `${Math.round((n / of) * 100)}%` : '–')
const days = (n: number | null) => (n === null ? '–' : `${n} ${n === 1 ? 'day' : 'days'}`)

/**
 * Hiring reports: for all the employer's jobs and for each one, how many applied,
 * where they are now, the average fit, interviews set, hires and days to hire;
 * and every application as a spreadsheet. Disability type is never part of it.
 */
export function EmpReportsScreen({ user, onOpenJob }: { user: User; onOpenJob: (jobId: string) => void }) {
  const [jobs, setJobs] = useState<Job[]>([])
  const [applicants, setApplicants] = useState<Applicant[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const reload = useUpdateTick()

  useEffect(() => {
    Promise.all([api.getEmployerJobs(user.id), api.getEmployerApplicants(user.id)])
      .then(([js, as]) => { setJobs(js.filter((j: Job) => !j.deleted)); setApplicants(as); setError('') })
      .catch((e: any) => setError(`Couldn't load the reports: ${e.message}. Reload the page to try again.`))
      .finally(() => setLoading(false))
  }, [user.id, reload])

  const { perJob, overall } = hiringReports(jobs, applicants)
  const download = () => downloadFile(`blind-jobs-applicants-${new Date().toISOString().slice(0, 10)}.csv`, applicantsCsv(applicants), 'text/csv;charset=utf-8')

  const tiles: { label: string; value: string; sub: string }[] = [
    { label: 'Applications', value: String(overall.total), sub: `to ${jobs.length} ${jobs.length === 1 ? 'job' : 'jobs'}` },
    { label: 'Interviews set', value: String(overall.interviews), sub: `${pct(overall.interviews, overall.total)} of applications` },
    { label: 'Hired', value: String(overall.hired), sub: `${pct(overall.hired, overall.total)} of applications` },
    { label: 'Average time to hire', value: days(overall.averageDaysToHire), sub: 'from applying to hired' },
    { label: 'Average job fit', value: overall.averageFit === null ? '–' : `${overall.averageFit}/100`, sub: 'of everyone who applied' },
  ]

  return (
    <div className="flex-1 p-4 sm:p-6 pb-24 sm:pb-24 overflow-y-auto">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5 text-white">
        <div>
          <h1 className="text-2xl font-bold">Hiring reports</h1>
          <p className="text-sm mt-0.5">How your jobs are doing, from applications to hires.</p>
        </div>
        <button type="button" onClick={download} disabled={loading || !applicants.length}
          className="min-h-11 px-4 rounded-md bg-white text-[#1a4fa0] text-sm font-semibold hover:bg-blue-50 disabled:opacity-60">
          <span aria-hidden="true">⬇️</span> Download all applications (spreadsheet)
        </button>
      </div>

      <div role="status" className={loading || error ? 'mb-3 bg-white rounded-xl px-4 py-3 text-sm text-gray-900 flex items-center gap-2' : 'sr-only'}>
        {loading ? <><Spinner /> Loading reports…</> : error}
      </div>

      {!loading && !error && (
        <div className="space-y-5">
          <section aria-labelledby="rep-summary">
            <h2 id="rep-summary" className="sr-only">All jobs</h2>
            <ul className="grid grid-cols-1 min-[420px]:grid-cols-2 lg:grid-cols-5 gap-3">
              {tiles.map(t => (
                <li key={t.label} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4">
                  <span className="block text-xs font-semibold uppercase tracking-wide text-gray-700">{t.label}</span>
                  <span className="block text-2xl font-bold text-gray-900">{t.value}</span>
                  <span className="block text-xs text-gray-700">{t.sub}</span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="rep-stages" className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-5">
            <h2 id="rep-stages" className="font-bold text-gray-900">Where all applications are now</h2>
            <ul className="mt-3 space-y-2">
              {KANBAN_COLS.map(s => (
                <li key={s} className="text-sm">
                  <span className="flex justify-between gap-2"><span className="font-semibold text-gray-900">{s}</span><span className="text-gray-800">{overall.byStage[s]} ({pct(overall.byStage[s], overall.total)})</span></span>
                  {/* a picture of the same number; the text above says it */}
                  <span aria-hidden="true" className="mt-1 block h-2.5 rounded-full bg-gray-100 overflow-hidden">
                    <span className="block h-full rounded-full bg-[#1a4fa0]" style={{ width: pct(overall.byStage[s], overall.total).replace('–', '0%') }} />
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section aria-labelledby="rep-jobs" className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-5">
            <h2 id="rep-jobs" className="font-bold text-gray-900">Each job</h2>
            {perJob.length === 0 ? <p className="mt-2 text-sm text-gray-800">You have not posted a job yet.</p> : (
              // scrolls sideways on a phone; focusable so the keyboard can scroll it too
              <div className="mt-3 overflow-x-auto" tabIndex={0} role="region" aria-labelledby="rep-jobs">
                <table className="w-full text-sm text-left border-collapse">
                  <caption className="sr-only">Applications, stages, fit, interviews, hires and time to hire for each job</caption>
                  <thead>
                    <tr className="border-b-2 border-[#1a4fa0]">
                      <th scope="col" className="py-2 pr-3 font-semibold text-gray-900">Job</th>
                      <th scope="col" className="py-2 px-2 font-semibold text-gray-900">Applied</th>
                      {KANBAN_COLS.map(s => <th key={s} scope="col" className="py-2 px-2 font-semibold text-gray-900">{s}</th>)}
                      <th scope="col" className="py-2 px-2 font-semibold text-gray-900">Average fit</th>
                      <th scope="col" className="py-2 px-2 font-semibold text-gray-900">Interviews</th>
                      <th scope="col" className="py-2 pl-2 font-semibold text-gray-900">Time to hire</th>
                    </tr>
                  </thead>
                  <tbody>
                    {perJob.map((r: JobReport) => (
                      <tr key={r.jobId} className="border-b border-gray-200">
                        <th scope="row" className="py-2 pr-3 font-normal">
                          <button type="button" onClick={() => onOpenJob(r.jobId)} className="min-h-11 text-left font-semibold text-[#1a4fa0] underline">
                            {r.title}<span className="sr-only">, open its applicants</span>
                          </button>
                        </th>
                        <td className="py-2 px-2 text-gray-900">{r.total}</td>
                        {KANBAN_COLS.map(s => <td key={s} className="py-2 px-2 text-gray-900">{r.byStage[s]}</td>)}
                        <td className="py-2 px-2 text-gray-900">{r.averageFit === null ? '–' : `${r.averageFit}/100`}</td>
                        <td className="py-2 px-2 text-gray-900">{r.interviews}</td>
                        <td className="py-2 pl-2 text-gray-900">{days(r.averageDaysToHire)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <p className="mt-3 text-sm text-gray-700">
              Time to hire counts hires whose date was recorded (from November 2026 on). Applicants' type of visual disability is not part of any figure or of the download (Republic Act No. 7277).
            </p>
          </section>
        </div>
      )}
    </div>
  )
}
