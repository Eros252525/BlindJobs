// Verification: proof that an applicant is a person with a visual disability. It is
// optional. The applicant uploads a photo of their PWD ID; the Blind Jobs admin looks
// at it and approves or rejects it (screens/admin/AdminVerifyScreen.tsx). Nobody needs
// to contact the government. The photo is seen only by the admin and is deleted as
// soon as it has been approved or rejected (gateway.ts). Applying does not wait for it:
// employers see "PWD ID verified" on an applicant who has it, never the photo.
//
// Requests sent before December 9, 2026 carry a typed PWD ID number instead of a photo;
// they are still shown to the admin as they were.
//
// Employers are not verified (business verification was removed on December 8, 2026).
// Requests employers sent before then are still stored, but no screen reads them.
//
// Stored per applicant, each row written by one side only:
//   verify_photo:<userId>     the photo, as a data URL (the applicant writes it; deleted once reviewed)
//   verify_request:<userId>   the request: when it was sent, and the photo's name and size
//   verify_review:<userId>    the admin's decision on it (the admin writes it)
// A review counts only for the request it was made on (same `submittedAt`), so sending
// a new photo after a rejection makes it "waiting" again by itself.
import type { Role } from '@/types'

export type VerifyStatus = 'none' | 'pending' | 'approved' | 'rejected'

export interface IdPhotoInfo { name: string; type: string; size: number }

export interface ApplicantProof {
  kind: 'applicant'
  /** The photo sent (the image itself is in verify_photo:<userId> until it is reviewed). */
  photo?: IdPhotoInfo
  /** Requests from before December 9, 2026: the typed PWD ID number and its details. */
  pwdId?: string; issuedBy?: string; expires?: string
}

export interface VerifyRequest { userId: string; role: Role; name: string; proof: ApplicantProof; submittedAt: string }
export interface VerifyReview { userId: string; submittedAt: string; decision: 'approved' | 'rejected'; reason: string; reviewedAt: string }
export interface Verification { status: VerifyStatus; request: VerifyRequest | null; review: VerifyReview | null }

/** Where a request stands: its review counts only if it was made on this request. */
export function verificationOf(request: VerifyRequest | null, review: VerifyReview | null): Verification {
  if (!request) return { status: 'none', request: null, review: null }
  const current = review && review.submittedAt === request.submittedAt ? review : null
  return { status: current ? current.decision : 'pending', request, review: current }
}

// ── an optional second check ──────────────────────────────────────────────────
// The number on the photo can also be looked up here. The DOH site refuses automated
// visits, so the admin opens it by hand.
export const PWD_REGISTRY = { name: 'the DOH PWD Registry', url: 'https://pwd.doh.gov.ph/tbl_pwd_id_verificationlist.php' } as const

export const STATUS_LABEL: Record<VerifyStatus, string> = {
  none: 'Not verified',
  pending: 'Waiting for review',
  approved: 'Verified',
  rejected: 'Not approved',
}
