export type Role = 'applicant' | 'employer'

// A signed-in account: an applicant, an employer, or the VI Jobs admin who checks
// verification requests (see lib/verification.ts). Admins never register.
export type AccountRole = Role | 'admin'

export type Screen =
  | 'intro' | 'login' | 'register-applicant' | 'register-employer' | 'forgot-password'
  | 'dashboard' | 'profile' | 'jobs' | 'messages'
  | 'emp-dashboard' | 'emp-post-job' | 'emp-applicants' | 'emp-reports' | 'emp-messages'
  | 'admin-verify'

// `email` is what the user signs in with: an email address, or an applicant's username
export interface User { id: string; role: AccountRole; email: string; name: string }

// Who Google's button proved, when no account uses their Gmail yet: registration
// starts with these filled in, and `role` is the account type chosen on Sign in
export interface GoogleSignUp { email: string; firstName: string; lastName: string; role: Role }

export interface Job { id: string; employerId: string; companyName: string; jobTitle: string; skills: string; location: string; salary: string; jobType: string; experienceLevel: string; description: string; createdAt: string; status?: string; vacancies?: string; disabilityCategories?: string[]; listed?: boolean; deleted?: boolean
  // The kind of work, a WorkCategoryId
  workCategory?: string }

export interface WorkExperience { title: string; company: string; period: string }

// Stored as applicant_profile:<userId>. Everything after `skills` is optional and
// may be missing on profiles saved before those fields existed.
export interface ApplicantProfile {
  userId?: string; email?: string
  // True once the applicant typed back the code emailed to `email` (see EmailConfirm)
  emailVerified?: boolean
  // What applicants sign in with; they register without an email (older accounts have one)
  username?: string
  firstName?: string; middleName?: string; lastName?: string; suffix?: string
  mobile?: string; gender?: string; disabilityType?: string; skills?: string[]
  // A small square JPEG as a data URL (see lib/photo.ts); null or missing = no photo
  photoUrl?: string | null
  location?: string
  about?: string
  educationLevel?: string; school?: string; trainings?: string
  experience?: WorkExperience[]
  assistiveTech?: string[]; workSetup?: string[]; languages?: string[]
  // What the applicant asks an employer to arrange (choices in resume.ts)
  accommodations?: string[]
  updatedAt?: string
  // Skills checks taken on VI Jobs, best result per skill (see lib/skills/typing-check.ts)
  testedSkills?: TestedSkill[]
  // Jobs hired for through VI Jobs that the applicant chose to leave off their resume
  hiddenHires?: string[]
  // The applicant's own resume file, if they attached one; the file itself is resume_file:<userId>
  resumeFile?: ResumeFileInfo | null
  // A photo of the applicant's PWD ID, if they added one; the image is pwd_id_file:<userId>.
  // Shown to the employers they apply to, like the resume file. Nobody checks it.
  pwdIdFile?: ResumeFileInfo | null
}

export interface Applicant {
  applicantId: string; jobId: string; jobTitle: string; stage: string; appliedAt: string; profile: ApplicantProfile | null; job?: Job | null
  /** The admin checked this applicant's PWD ID before checking stopped on December 9, 2026 (lib/verification.ts). */
  pwdVerified?: boolean
  /** Each stage the application entered, oldest first. Missing on applications saved before it was kept. */
  history?: StageEvent[]
  /** The interview the employer set, the applicant's answer to it, and the employer's private notes. */
  interview?: Interview | null
  reply?: InterviewReply | null
  review?: ApplicantReview | null
}

// ── Applicant tracking (see lib/api/ats.ts) ──────────────────────────────────

export interface StageEvent { stage: string; at: string }

export type InterviewMode = 'Phone call' | 'Video call' | 'On-site'

/** interview:<jobId>:<applicantId>, written only by the employer. A new one gets a new id. */
export interface Interview {
  id: string; jobId: string; applicantId: string; employerId: string
  /** When it starts, as an ISO time. */
  at: string
  minutes: number
  mode: InterviewMode
  /** The phone number, video link or address. */
  where: string
  /** Anything else: who to ask for, what to bring, accommodations arranged. */
  details: string
  createdAt: string
}

/** interview_reply:<jobId>:<applicantId>, written only by the applicant; counts only while `interviewId` is the current interview. */
export interface InterviewReply { interviewId: string; answer: 'confirmed' | 'another-time'; note: string; at: string }

/** ats_review:<jobId>:<applicantId>: the employer's private rating (1–5) and notes. The applicant never sees them in the app. */
export interface ApplicantReview { rating: number | null; notes: ReviewNote[] }
export interface ReviewNote { id: string; text: string; at: string }

/** A message an employer saves to reuse; {name}, {job} and {company} are filled in when used. */
export interface MessageTemplate { id: string; name: string; text: string }

/** An interview as the applicant sees it on Home. */
export interface MyInterview { job: Job; interview: Interview; reply: InterviewReply | null }

export interface Conversation { id: string; applicantId: string; employerId: string; applicantName: string; employerName: string; jobTitle: string; jobId?: string; createdAt?: string }

// A job the applicant has applied for, with where the application stands
export interface MyApplication { job: Job; stage: string; appliedAt: string }

// One row of the Messages inbox: a conversation with what the list shows about it,
// worked out for the user looking at it (their unread count, their pins).
export interface InboxThread extends Conversation {
  count: number
  lastAt: string
  lastText: string
  lastFromMe: boolean
  unread: number
  sentByMe: boolean
  pinned: boolean
}

// One row each, notification:<userId>:<time>:<id>. `read` is not stored; the API
// works it out from notifications_seen:<userId> on load.
// 'stage' = an employer moved the user's application; 'job' = a new job that matches
// them; 'application' = someone applied to the employer's job; 'interview' = an
// interview was set, changed or cancelled (to the applicant), or answered (to the employer).
export type NotificationType = 'stage' | 'job' | 'application' | 'interview' | 'verification'
export interface AppNotification { id: string; type: NotificationType; jobId: string; stage?: string; text: string; createdAt: string; read: boolean }

// `deleted`: the sender removed it for everyone; the text is gone and only the fact remains
export interface Message { id: string; senderId: string; senderName: string; text: string; sentAt: string; deleted?: boolean; file?: MessageFileInfo | null }

/** A photo or document sent with a message; the file itself is kept apart, message_file:<convId>:<messageId>. */
export interface MessageFileInfo { name: string; type: string; size: number; /** what a photo shows, for those who cannot see it */ description?: string }

export interface UnreadMessage extends Message { convId: string; jobTitle: string }

/** A skills check result: the best try at one skill. Only `passed` ones show on the resume. */
export interface TestedSkill { skill: string; wpm: number; accuracy: number; passed: boolean; at: string }

/** A job the applicant was hired for through VI Jobs: the employer moved the application to Hired. */
export interface Hire { jobId: string; jobTitle: string; company: string; hiredAt: string }

/** What VI Jobs itself vouches for on a resume. */
export interface ResumeProof { pwdVerified: boolean; hires: Hire[] }

/** About an attached resume file (the file is stored apart, as it is large). */
export interface ResumeFileInfo { name: string; type: string; size: number; uploadedAt: string }
