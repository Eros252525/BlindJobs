// PWD ID verification requests sent before December 9, 2026, and the admin's decisions on
// them (rules in lib/verification.ts). No new requests are made: applicants now add a
// photo of their PWD ID to their profile for employers to see (resume.ts).
import { verificationOf, type Verification, type VerifyRequest, type VerifyReview } from '@/lib/verification'
import type { Role, User } from '@/types'
import { kvGet, kvListKeyed, kvSet } from './client'
import { pushNotification } from './notifications'

/** Where this person's verification stands. */
export async function getVerification(userId: string): Promise<Verification> {
  const [request, review] = await Promise.all([kvGet(`verify_request:${userId}`), kvGet(`verify_review:${userId}`)])
  return verificationOf(request, review)
}

/** A photo sent for checking, as a data URL, or null once reviewed (and deleted). For the admin. */
export async function getPwdPhoto(userId: string): Promise<string | null> {
  const row = await kvGet(`verify_photo:${userId}`)
  return typeof row?.dataUrl === 'string' && row.dataUrl.startsWith('data:image/') ? row.dataUrl : null
}

/** Every applicant's request, newest first, with where each stands. For the admin. */
export async function getVerificationQueue(): Promise<Verification[]> {
  const [requests, reviews] = await Promise.all([kvListKeyed('verify_request:'), kvListKeyed('verify_review:')])
  return [...requests.entries()]
    // Employers' requests from before business verification was removed are skipped
    .filter(([, req]) => req?.role === 'applicant' && req.proof?.kind === 'applicant')
    .map(([id, req]) => verificationOf(req, reviews.get(id) ?? null))
    .sort((a, b) => (b.request!.submittedAt).localeCompare(a.request!.submittedAt))
}

/** The admin approves or rejects a request; the person is told in their notifications. */
export async function reviewVerification(admin: User, request: VerifyRequest, decision: VerifyReview['decision'], reason: string) {
  if (admin.role !== 'admin') throw new Error('Only the Blind Jobs admin can do this.')
  if (decision === 'rejected' && !reason.trim()) throw new Error('Say why, so the person knows what to fix.')
  const current = await kvGet(`verify_request:${request.userId}`)
  // They sent new details while this was open: review those instead
  if (!current || current.submittedAt !== request.submittedAt) throw new Error('This person has sent new details since. Reload the list.')
  const review: VerifyReview = { userId: request.userId, submittedAt: request.submittedAt, decision, reason: reason.trim(), reviewedAt: new Date().toISOString() }
  await kvSet(`verify_review:${request.userId}`, review)
  const text = decision === 'approved'
    ? 'Your PWD ID is verified. Employers now see "PWD ID verified" when you apply.'
    : `Your PWD ID could not be verified: ${review.reason} You can send a new photo on your profile.`
  await pushNotification(request.userId, { type: 'verification', jobId: '', text }).catch(e => console.error('Verification notice not sent:', e))
  return verificationOf(current, review)
}

/** The ids of everyone verified, of one kind. One read of each list, for job listings and applicant boards. */
export async function verifiedIds(role: Role): Promise<Set<string>> {
  const [requests, reviews] = await Promise.all([kvListKeyed('verify_request:'), kvListKeyed('verify_review:')])
  const ids = new Set<string>()
  requests.forEach((req, id) => { if (req?.role === role && verificationOf(req, reviews.get(id) ?? null).status === 'approved') ids.add(id) })
  return ids
}
