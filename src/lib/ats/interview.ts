// Interview times: how they are written, the choices offered, and the calendar file
// an applicant can add to their phone or computer calendar.
import { locale } from '@/lib/i18n'
import type { Interview, InterviewMode } from '@/types'

export const INTERVIEW_MODES: InterviewMode[] = ['Phone call', 'Video call', 'On-site']
export const INTERVIEW_LENGTHS = [15, 30, 45, 60, 90]

/** "Monday, December 1, 2026, 10:00 AM to 10:30 AM": the weekday too, so nobody has to work it out. */
export function interviewWhen(at: string, minutes: number): string {
  const start = new Date(at)
  if (Number.isNaN(start.getTime())) return ''
  const end = new Date(start.getTime() + minutes * 60_000)
  const day = start.toLocaleDateString(locale(), { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' })
  const time = (d: Date) => d.toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' })
  return `${day}, ${time(start)} – ${time(end)}`
}

/** True when `where` is a web address, shown as a link. */
export const isLink = (where: string) => /^https?:\/\/\S+$/i.test(where.trim())

// Calendar times are written in UTC, so the calendar shows them in the reader's own time zone
const icsTime = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '')
const icsText = (s: string) => s.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/[,;]/g, m => `\\${m}`)

/** An .ics file (iCalendar, RFC 5545) for the interview, which phones and calendar apps open. */
export function interviewCalendarFile(iv: Interview, jobTitle: string, company: string): string {
  const start = new Date(iv.at)
  const end = new Date(start.getTime() + iv.minutes * 60_000)
  const description = [`${iv.mode}${iv.where ? `: ${iv.where}` : ''}`, iv.details].filter(Boolean).join('\n')
  return [
    'BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Blind Jobs//Interview//EN', 'BEGIN:VEVENT',
    `UID:${iv.id}@blind-jobs`, `DTSTAMP:${icsTime(new Date())}`, `DTSTART:${icsTime(start)}`, `DTEND:${icsTime(end)}`,
    `SUMMARY:${icsText(`Interview: ${jobTitle} at ${company}`)}`,
    `DESCRIPTION:${icsText(description)}`,
    ...(iv.mode === 'On-site' && iv.where ? [`LOCATION:${icsText(iv.where)}`] : []),
    // a reminder an hour before
    'BEGIN:VALARM', 'TRIGGER:-PT1H', 'ACTION:DISPLAY', 'DESCRIPTION:Interview in one hour', 'END:VALARM',
    'END:VEVENT', 'END:VCALENDAR',
  ].join('\r\n')
}

/** Starts a download of `text` as a file named `name`. */
export function downloadFile(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }))
  const a = Object.assign(document.createElement('a'), { href: url, download: name })
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
