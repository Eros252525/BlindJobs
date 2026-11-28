// Verification: proof that an applicant is a person with a visual disability, and that
// an employer is a real, registered business. Each person sends their details once;
// the Blind Jobs admin checks them by hand against the government's own records and
// approves or rejects them (screens/admin/AdminVerifyScreen.tsx).
//
// - Applicants give their PWD ID number, the city or municipality that issued it, and
//   its expiry date. The admin looks the number up in the DOH Philippine Registry for
//   Persons with Disabilities. No photo of the ID is stored. Applying does not wait
//   for it: employers see "PWD ID verified" on an applicant who has it.
// - Employers give their DTI or SEC registration number, TIN and business address. The
//   admin looks them up with DTI or SEC. Until approved, an employer cannot post, and
//   their jobs are hidden from applicants: no fake job posts reach blind job seekers.
//
// Stored as two rows per person, each written by one side only:
//   verify_request:<userId>   what the person sent (they write it)
//   verify_review:<userId>    the admin's decision on it (the admin writes it)
// A review counts only for the request it was made on (same `submittedAt`), so sending
// new details after a rejection makes it "waiting" again by itself.
import type { Role } from '@/types'

export type VerifyStatus = 'none' | 'pending' | 'approved' | 'rejected'

export interface ApplicantProof { kind: 'applicant'; pwdId: string; issuedBy: string; expires: string }

export type RegistrationType = 'DTI' | 'SEC' | 'Other'
export interface EmployerProof {
  kind: 'employer'
  regType: RegistrationType
  /** For 'Other': the office that registered the business, e.g. "Cooperative Development Authority". */
  regOffice: string
  regNumber: string; tin: string; address: string
}

export type Proof = ApplicantProof | EmployerProof

export interface VerifyRequest { userId: string; role: Role; name: string; proof: Proof; submittedAt: string }
export interface VerifyReview { userId: string; submittedAt: string; decision: 'approved' | 'rejected'; reason: string; reviewedAt: string }
export interface Verification { status: VerifyStatus; request: VerifyRequest | null; review: VerifyReview | null }

/** Where a request stands: its review counts only if it was made on this request. */
export function verificationOf(request: VerifyRequest | null, review: VerifyReview | null): Verification {
  if (!request) return { status: 'none', request: null, review: null }
  const current = review && review.submittedAt === request.submittedAt ? review : null
  return { status: current ? current.decision : 'pending', request, review: current }
}

// ── where the admin checks ────────────────────────────────────────────────────
// Government sites; DOH and SEC refuse automated visits, so they are opened by hand.
export const CHECK_SITES = {
  pwd: { name: 'the DOH PWD Registry', url: 'https://pwd.doh.gov.ph/tbl_pwd_id_verificationlist.php' },
  DTI: { name: 'DTI Business Name Search', url: 'https://bnrs.dti.gov.ph/search' },
  SEC: { name: 'Check with SEC', url: 'https://checkwithsec.sec.gov.ph/' },
} as const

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

/** A TIN: 9 digits, or 12 with the branch code. */
export function tinProblem(input: string): string | null {
  const v = (input || '').trim()
  if (/[^\d\s-]/.test(v) || ![9, 12].includes(digits(v).length)) return 'A TIN has 9 digits, or 12 with the branch code, for example 123-456-789-000.'
  return null
}

/** "123-456-789-000" */
export const formatTin = (input: string) => (digits(input).match(/\d{1,3}/g) || []).join('-')

export function regNumberProblem(input: string): string | null {
  const v = (input || '').trim()
  if (v.length < 4 || v.length > 40) return 'Type the registration number exactly as it is on your certificate.'
  return null
}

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
