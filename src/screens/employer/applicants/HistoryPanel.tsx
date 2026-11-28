import { fullDateTime } from '@/lib/format'
import { interviewWhen } from '@/lib/ats/interview'
import type { Applicant } from '@/types'

/**
 * What happened to this application, oldest first: when it came in, each stage it
 * moved to, and the interview and the applicant's answer. Applications saved before
 * the history was kept show only the date applied and the stage they are in now.
 */
export function HistoryPanel({ applicant }: { applicant: Applicant }) {
  const events: { at: string; text: string }[] = []
  const history = applicant.history ?? [{ stage: 'New', at: applicant.appliedAt }]
  for (const h of history) events.push({ at: h.at, text: h.stage === 'New' ? 'Applied' : `Moved to ${h.stage}` })
  const iv = applicant.interview
  if (iv) {
    events.push({ at: iv.createdAt, text: `Interview set for ${interviewWhen(iv.at, iv.minutes)} (${iv.mode})` })
    const reply = applicant.reply?.interviewId === iv.id ? applicant.reply : null
    if (reply) events.push({ at: reply.at, text: reply.answer === 'confirmed' ? 'Applicant confirmed the interview' : 'Applicant asked for another time' })
  }
  events.sort((a, b) => (a.at || '').localeCompare(b.at || ''))
  const unrecorded = !applicant.history && applicant.stage !== 'New'

  return (
    <section aria-labelledby="ats-history" className="rounded-lg border border-gray-200 px-4 py-3">
      <h3 id="ats-history" className="text-sm font-bold text-[#1a4fa0]">History</h3>
      <ol className="mt-2 space-y-1.5">
        {events.map((e, i) => (
          <li key={i} className="text-sm text-gray-800 flex flex-wrap gap-x-2">
            <span className="font-semibold text-gray-900">{fullDateTime(e.at) || 'Date not recorded'}:</span> <span>{e.text}</span>
          </li>
        ))}
        {unrecorded && <li className="text-sm text-gray-800">Now in {applicant.stage}. The date it moved was not recorded (before history was kept).</li>}
      </ol>
    </section>
  )
}
