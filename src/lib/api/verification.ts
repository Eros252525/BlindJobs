// Verification requests and the admin's decisions on them (rules in lib/verification.ts).
import { verificationOf, type Proof, type Verification, type VerifyRequest, type VerifyReview } from '@/lib/verification'
import type { Role, User } from '@/types'
import { kvGet, kvListKeyed, kvSet } from './client'
import { pushNotification } from './notifications'

/** Where this person's verification stands. */
export async function getVerification(userId: string): Promise<Verification> {
  const [request, review] = await Promise.all([kvGet(`verify_request:${userId}`), kvGet(`verify_review:${userId}`)])
  return verificationOf(request, review)
}

/**
 * Sends (or sends again, after a rejection) the person's details for the admin to
 * check. An approved verification is not replaced: changing approved details is done
 * by writing to Blind Jobs, so a verified employer's jobs never vanish by accident.
 */
export async function submitVerification(user: User, name: string, proof: Proof): Promise<Verification> {
  if (user.role === 'admin') throw new Error('Admins are not verified.')
  if (proof.kind !== user.role) throw new Error('These details are for another kind of account.')
  const now = await getVerification(user.id)
  if (now.status === 'approved') throw new Error('You are already verified.')
  const request: VerifyRequest = { userId: user.id, role: user.role as Role, name: name.trim() || user.name, proof, submittedAt: new Date().toISOString() }
  await kvSet(`verify_request:${user.id}`, request)
  return verificationOf(request, null)
}

/** Every request, newest first, with where each stands. For the admin. */
export async function getVerificationQueue(): Promise<Verification[]> {
  const [requests, reviews] = await Promise.all([kvListKeyed('verify_request:'), kvListKeyed('verify_review:')])
  return [...requests.entries()]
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
  const what = request.role === 'employer' ? 'business' : 'PWD ID'
  const text = decision === 'approved'
    ? (request.role === 'employer'
      ? 'Your business is verified. You can post jobs, and applicants can see them.'
      : 'Your PWD ID is verified. Employers now see "PWD ID verified" when you apply.')
    : `Your ${what} could not be verified: ${review.reason} You can correct it and send it again.`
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
