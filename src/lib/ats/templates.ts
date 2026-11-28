// Saved messages for the Applicants page. An employer starts with these and can
// change, add or delete them; {name}, {job} and {company} are filled in when used.
import type { MessageTemplate } from '@/types'

export const STARTER_TEMPLATES: MessageTemplate[] = [
  { id: 'starter-reviewed', name: 'We are reviewing your application',
    text: 'Hello {name}, thank you for applying for {job}. We are reviewing your application and will update you soon.' },
  { id: 'starter-hire', name: 'Job offer',
    text: 'Hello {name}, we are happy to offer you the {job} position at {company}. We will message you about your start date and anything you need to do the job well.' },
  { id: 'starter-reject', name: 'Not selected',
    text: 'Hello {name}, thank you for your interest in {job} at {company}. We have decided to continue with other applicants this time. We wish you the best in your job search.' },
  { id: 'starter-info', name: 'Ask for more information',
    text: 'Hello {name}, thank you for applying for {job}. Could you tell us more about your experience with the skills this job asks for?' },
]

/** The template's text with the applicant's first name, the job and the company filled in. */
export function fillTemplate(text: string, values: { name: string; job: string; company: string }): string {
  return text
    .replace(/\{name\}/g, values.name || 'there')
    .replace(/\{job\}/g, values.job)
    .replace(/\{company\}/g, values.company)
}
