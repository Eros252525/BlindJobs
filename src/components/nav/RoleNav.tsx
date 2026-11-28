import type { Screen, User } from '@/types'
import { AppNav } from './AppNav'
import { ADMIN_LINKS, APPLICANT_LINKS, APPLICANT_MENU, EMPLOYER_LINKS, EMPLOYER_MENU } from './nav-links'

export function ApplicantNav({ active, user, onNavigate, onOpenJob }: {
  active: Screen; user: User; onNavigate: (s: Screen) => void; onOpenJob: (jobId: string) => void
}) {
  return <AppNav active={active} user={user} onNavigate={onNavigate} onOpenJob={onOpenJob} home="dashboard" msgScreen="messages"
    links={APPLICANT_LINKS} menuItems={APPLICANT_MENU} />
}

export function EmployerNav({ active, user, onNavigate, onOpenJob }: {
  active: Screen; user: User; onNavigate: (s: Screen) => void; onOpenJob: (jobId: string) => void
}) {
  return <AppNav active={active} user={user} onNavigate={onNavigate} onOpenJob={onOpenJob} home="emp-dashboard" msgScreen="emp-messages"
    links={EMPLOYER_LINKS} menuItems={EMPLOYER_MENU} />
}

export function AdminNav({ active, user, onNavigate }: { active: Screen; user: User; onNavigate: (s: Screen) => void }) {
  return <AppNav active={active} user={user} onNavigate={onNavigate} home="admin-verify" msgScreen="admin-verify"
    links={ADMIN_LINKS} menuItems={ADMIN_LINKS} bell={false} />
}
