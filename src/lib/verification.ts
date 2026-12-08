// Verification: proof that an applicant is a person with a visual disability. It is
// optional. The applicant sends their PWD ID number, the city or municipality that
// issued it, and its expiry date; the Blind Jobs admin looks the number up in the DOH
// Philippine Registry for Persons with Disabilities and approves or rejects it
// (screens/admin/AdminVerifyScreen.tsx). No photo of the ID is stored. Applying does
// not wait for it: employers see "PWD ID verified" on an applicant who has it.
//
// Employers are not verified (business verification was removed on December 8, 2026).
// Requests employers sent before then are still stored, but no screen reads them.
//
// Stored as two rows per applicant, each written by one side only:
//   verify_request:<userId>   what the person sent (they write it)
//   verify_review:<userId>    the admin's decision on it (the admin writes it)
// A review counts only for the request it was made on (same `submittedAt`), so sending
// new details after a rejection makes it "waiting" again by itself.
import type { Role } from '@/types'

export type VerifyStatus = 'none' | 'pending' | 'approved' | 'rejected'

export interface ApplicantProof { kind: 'applicant'; pwdId: string; issuedBy: string; expires: string }

export interface VerifyRequest { userId: string; role: Role; name: string; proof: ApplicantProof; submittedAt: string }
export interface VerifyReview { userId: string; submittedAt: string; decision: 'approved' | 'rejected'; reason: string; reviewedAt: string }
export interface Verification { status: VerifyStatus; request: VerifyRequest | null; review: VerifyReview | null }

/** Where a request stands: its review counts only if it was made on this request. */
export function verificationOf(request: VerifyRequest | null, review: VerifyReview | null): Verification {
  if (!request) return { status: 'none', request: null, review: null }
  const current = review && review.submittedAt === request.submittedAt ? review : null
  return { status: current ? current.decision : 'pending', request, review: current }
}

// ── where the admin checks ────────────────────────────────────────────────────
// The DOH site refuses automated visits, so the admin opens it by hand.
export const PWD_REGISTRY = { name: 'the DOH PWD Registry', url: 'https://pwd.doh.gov.ph/tbl_pwd_id_verificationlist.php' } as const

// ── checks on what is typed (English; the applicant form passes them through t()) ──

const digits = (s: string) => (s || '').replace(/\D/g, '')

/** A PWD ID number as printed: digits, with dashes or spaces between groups. */
export function pwdIdProblem(input: string): string | null {
  const v = (input || '').trim()
  if (/[^\d\s-]/.test(v)) return 'A PWD ID number has only numbers and dashes. Type it as printed on your PWD ID.'
  const n = digits(v).length
  if (n < 8 || n > 25) return 'That PWD ID number looks too short or too long. Type every number printed on your PWD ID.'
  return null
}

/** The PWD ID number as stored: groups kept, single dashes between them. */
export const cleanPwdId = (input: string) => (input || '').trim().split(/[\s-]+/).filter(Boolean).join('-')

/** An expiry date (yyyy-mm-dd) that has already passed; an empty date is fine (some IDs have none). */
export function expiredProblem(date: string): string | null {
  if (!date) return null
  return date < new Date().toISOString().slice(0, 10) ? 'This PWD ID has expired. Renew it at your city or municipality first, then send the new one.' : null
}

export const STATUS_LABEL: Record<VerifyStatus, string> = {
  none: 'Not verified',
  pending: 'Waiting for review',
  approved: 'Verified',
  rejected: 'Not approved',
}
