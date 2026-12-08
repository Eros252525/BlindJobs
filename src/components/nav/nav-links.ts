import type { Screen } from '@/types'

// Words only: no icons anywhere in the menus (removed on December 9, 2026 after the
// thesis panel asked what they added)
export type NavLink = { label: string; target: Screen }

export const APPLICANT_LINKS: NavLink[] = [
  { label: 'Home', target: 'dashboard' },
  { label: 'Profile', target: 'profile' },
  { label: 'Jobs', target: 'jobs' },
  { label: 'Messages', target: 'messages' },
]

export const APPLICANT_MENU: NavLink[] = [
  { label: 'Dashboard', target: 'dashboard' },
  { label: 'My profile', target: 'profile' },
]

export const EMPLOYER_LINKS: NavLink[] = [
  { label: 'Dashboard', target: 'emp-dashboard' },
  { label: 'Post a Job', target: 'emp-post-job' },
  { label: 'Applicants', target: 'emp-applicants' },
  { label: 'Reports', target: 'emp-reports' },
  { label: 'Messages', target: 'emp-messages' },
]

export const ADMIN_LINKS: NavLink[] = [
  { label: 'Verification', target: 'admin-verify' },
]

export const EMPLOYER_MENU: NavLink[] = [
  { label: 'Dashboard', target: 'emp-dashboard' },
  { label: 'Post a Job', target: 'emp-post-job' },
]
