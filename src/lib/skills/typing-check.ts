// The typing check: a skills check the applicant takes on Blind Jobs, whose result
// shows on their resume as "Tested" and counts more in the job-fit score.
//
// Fair to screen-reader users: the sentence can be listened to as often as wanted
// before and while typing, and only the typing is timed, from the first key to the
// last, so listening never counts against anyone. Speed is net words a minute (five
// characters a word, lowered by mistakes), as typing tests usually give it.
import type { Lang } from '@/lib/i18n'
import type { TestedSkill } from '@/types'

export const TYPING_SKILL = 'Typing'

// What passes: the speed and accuracy usually asked for data entry and call-centre work
export const PASS_WPM = 20
export const PASS_ACCURACY = 0.9

const PASSAGES: Record<Lang, string[]> = {
  en: [
    'Thank you for calling. May I have your account number so I can check your order?',
    'Please send the signed contract to our office in Quezon City before Friday afternoon.',
    'The meeting has been moved to Tuesday at ten in the morning in the second floor room.',
    'Our team answers customer emails within one working day, from Monday to Saturday.',
    'Kindly update the price list and save a copy of the file in the shared folder.',
  ],
  fil: [
    'Salamat po sa pagtawag. Maaari ko bang makuha ang inyong account number para masuri ang order?',
    'Pakipadala po ang pinirmahang kontrata sa aming opisina sa Quezon City bago mag-Biyernes.',
    'Inilipat sa Martes ng alas-diyes ng umaga ang pulong sa silid sa ikalawang palapag.',
    'Sinasagot ng aming team ang mga email ng customer sa loob ng isang araw ng trabaho.',
  ],
}

/** A sentence to type, different from the last one when there is a choice. */
export function pickPassage(lang: Lang, last = ''): string {
  const list = PASSAGES[lang].filter(p => p !== last)
  return list[Math.floor(Math.random() * list.length)]
}

// Fewest single-character edits from one text to the other
function editDistance(a: string, b: string): number {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1))
    prev = cur
  }
  return prev[b.length]
}

// Spaces at the ends and doubled spaces are not mistakes
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()

/** The result of one try: `ms` is from the first key pressed to the last. */
export function scoreTyping(target: string, typed: string, ms: number, at = new Date().toISOString()): TestedSkill {
  const want = tidy(target), got = tidy(typed)
  const accuracy = want.length ? Math.max(0, 1 - editDistance(want, got) / want.length) : 0
  const minutes = Math.max(ms, 1000) / 60_000
  const wpm = Math.round((got.length / 5 / minutes) * accuracy)
  return { skill: TYPING_SKILL, wpm, accuracy: Math.round(accuracy * 100) / 100, passed: wpm >= PASS_WPM && accuracy >= PASS_ACCURACY, at }
}

/** Better of two results: a pass beats a fail, then the faster one. */
export function betterResult(a: TestedSkill | undefined, b: TestedSkill): TestedSkill {
  if (!a) return b
  if (a.passed !== b.passed) return a.passed ? a : b
  return b.wpm > a.wpm ? b : a
}

/** The numbers for t('{wpm} words a minute, {pct}% accurate', resultVars(r)). */
export const resultVars = (r: TestedSkill) => ({ wpm: r.wpm, pct: Math.round(r.accuracy * 100) })

/** The skills this profile has passed a check for. */
export const passedSkills = (tested: TestedSkill[] | undefined) => (tested || []).filter(r => r.passed).map(r => r.skill)
