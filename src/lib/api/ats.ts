// Applicant tracking beyond the stage of an application: interviews and the
// applicant's answer to them, the employer's private rating and notes, and the
// employer's saved messages. Each row is written by one side only (see client.ts).
import { interviewWhen } from '@/lib/ats/interview'
import type { ApplicantReview, Interview, InterviewMode, InterviewReply, MessageTemplate, MyInterview, User } from '@/types'
import { kvDelete, kvGet, kvSet } from './client'
import { createConversation, getConversations, sendMessage } from './messages'
import { pushNotification } from './notifications'
import { getAppliedJobs, updateStage } from './applications'

// The application's conversation, started if there is none yet, so what happens to
// an interview is also written in Messages, where both sides can look back at it
async function messageAboutApplication(jobId: string, applicantId: string, from: { id: string; name: string }, text: string) {
  const job = await kvGet(`job:${jobId}`)
  const convs = await getConversations(from.id)
  let conv = convs.find((c: any) => c.jobId === jobId && c.applicantId === applicantId)
  if (!conv) {
    const p = await kvGet(`applicant_profile:${applicantId}`)
    conv = await createConversation({
      applicantId, employerId: job?.employerId, jobId,
      applicantName: (p ? `${p.firstName || ''} ${p.lastName || ''}`.trim() : '') || 'Applicant',
      employerName: job?.companyName || 'Employer', jobTitle: job?.jobTitle || '',
    })
  }
  await sendMessage(conv.id, from.id, from.name, text)
}

// Like the notifications, the message is a courtesy: the interview itself is already saved
const tell = (what: Promise<unknown>, label: string) => what.catch(e => console.error(`${label} saved, but the message or notice was not:`, e))

const describe = (iv: Pick<Interview, 'at' | 'minutes' | 'mode' | 'where' | 'details'>) =>
  [`When: ${interviewWhen(iv.at, iv.minutes)}`, `How: ${iv.mode}${iv.where ? `, ${iv.where}` : ''}`, iv.details ? `Details: ${iv.details}` : '']
    .filter(Boolean).join('\n')

export interface InterviewPlan { at: string; minutes: number; mode: InterviewMode; where: string; details: string }

/**
 * Sets or changes the interview for an application. The application moves to
 * Interviewing, and the applicant gets one notice and one message with the time,
 * place and details, and is asked to confirm it.
 */
export async function scheduleInterview(employer: User, jobId: string, applicantId: string, plan: InterviewPlan): Promise<Interview> {
  const before: Interview | null = await kvGet(`interview:${jobId}:${applicantId}`)
  const interview: Interview = { id: crypto.randomUUID(), jobId, applicantId, employerId: employer.id, ...plan, createdAt: new Date().toISOString() }
  await kvSet(`interview:${jobId}:${applicantId}`, interview)
  await updateStage(jobId, applicantId, 'Interviewing', false)
  const job = await kvGet(`job:${jobId}`)
  const jobName = job ? `${job.jobTitle} at ${job.companyName}` : 'your application'
  const verb = before ? 'changed' : 'set'
  await tell(Promise.all([
    pushNotification(applicantId, { type: 'interview', jobId, stage: 'Interviewing',
      text: `Interview ${verb} for ${jobName}: ${interviewWhen(plan.at, plan.minutes)}, ${plan.mode}. Please confirm it on your Home page.` }),
    messageAboutApplication(jobId, applicantId, employer,
      `${before ? 'We changed your interview' : 'We would like to interview you'} for ${job?.jobTitle || 'this job'}.\n${describe(plan)}\nPlease confirm on your Home page, or ask for another time there. If you need anything for the interview, tell us here.`),
  ]), 'Interview')
  return interview
}

/** Cancels the interview. The stage is left as it is, and the applicant is told. */
export async function cancelInterview(employer: User, jobId: string, applicantId: string, reason: string) {
  await kvDelete(`interview:${jobId}:${applicantId}`)
  const job = await kvGet(`job:${jobId}`)
  await tell(Promise.all([
    pushNotification(applicantId, { type: 'interview', jobId, text: `Your interview for ${job ? `${job.jobTitle} at ${job.companyName}` : 'a job'} was cancelled.` }),
    messageAboutApplication(jobId, applicantId, employer, `We cancelled your interview for ${job?.jobTitle || 'this job'}.${reason.trim() ? `\n${reason.trim()}` : ''}`),
  ]), 'Cancellation')
}

/** The applicant confirms the interview, or asks for another time with a note. The employer is told. */
export async function replyToInterview(applicant: User, interview: Interview, answer: InterviewReply['answer'], note: string): Promise<InterviewReply> {
  const reply: InterviewReply = { interviewId: interview.id, answer, note: note.trim(), at: new Date().toISOString() }
  await kvSet(`interview_reply:${interview.jobId}:${applicant.id}`, reply)
  const job = await kvGet(`job:${interview.jobId}`)
  const when = interviewWhen(interview.at, interview.minutes)
  await tell(Promise.all([
    pushNotification(interview.employerId, { type: 'interview', jobId: interview.jobId,
      text: answer === 'confirmed'
        ? `${applicant.name} confirmed the interview for ${job?.jobTitle || 'your job'} on ${when}.`
        : `${applicant.name} asked for another time for the interview for ${job?.jobTitle || 'your job'}.` }),
    messageAboutApplication(interview.jobId, applicant.id, applicant,
      answer === 'confirmed'
        ? `I confirm the interview on ${when}. Thank you.${reply.note ? `\n${reply.note}` : ''}`
        : `Could we find another time for the interview on ${when}?${reply.note ? `\n${reply.note}` : ''}`),
  ]), 'Reply')
  return reply
}

/**
 * The applicant's interviews, soonest first: for applications still in Interviewing,
 * with their own answer when it is to the current interview.
 */
export async function getMyInterviews(applicantId: string): Promise<MyInterview[]> {
  const ids = await getAppliedJobs(applicantId)
  const rows = await Promise.all(ids.map(async jobId => {
    const [job, interview, reply, app] = await Promise.all([
      kvGet(`job:${jobId}`), kvGet(`interview:${jobId}:${applicantId}`), kvGet(`interview_reply:${jobId}:${applicantId}`), kvGet(`application:${jobId}:${applicantId}`),
    ])
    if (!job || job.deleted || !interview || (app && app.stage !== 'Interviewing')) return null
    return { job, interview, reply: reply?.interviewId === interview.id ? reply : null }
  }))
  return rows.filter((r): r is MyInterview => !!r).sort((a, b) => a.interview.at.localeCompare(b.interview.at))
}

// ── the employer's private rating and notes ──────────────────────────────────

export async function saveReview(jobId: string, applicantId: string, review: ApplicantReview) {
  await kvSet(`ats_review:${jobId}:${applicantId}`, review)
}

// ── saved messages ───────────────────────────────────────────────────────────

/** The employer's saved messages; null until they first save one (the screen then offers the starters). */
export async function getTemplates(employerId: string): Promise<MessageTemplate[] | null> {
  const row = await kvGet(`ats_templates:${employerId}`)
  return Array.isArray(row?.templates) ? row.templates : null
}

export async function saveTemplates(employerId: string, templates: MessageTemplate[]) {
  await kvSet(`ats_templates:${employerId}`, { templates })
}

/** Sends a message in the application's conversation, from the employer; for messages sent to several applicants at once. */
export const messageApplicant = (employer: User, jobId: string, applicantId: string, text: string) =>
  messageAboutApplication(jobId, applicantId, employer, text)
