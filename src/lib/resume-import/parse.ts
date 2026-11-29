// Picks out what Blind Jobs can use from the text of a resume: skills, assistive
// technology, languages, education, school, past jobs, trainings, a summary, and a
// mobile number. Nothing is saved from here: the applicant sees every item, unticks
// what is wrong, and only then is it added to their profile form (ResumeImport.tsx).
//
// Resumes are free-form, so this works by headings ("Skills", "Work Experience",
// "Education"…, in English or Filipino) and by known words (the skill vocabulary, the
// assistive technology and languages the profile offers). What it cannot place is
// left out rather than guessed.
import { SKILL_VOCABULARY } from '@/lib/jobs/skills'
import { phMobile } from '@/lib/phone'
import { ASSISTIVE_TECH, EDUCATION_LEVELS, LANGUAGES, MAX_EXPERIENCE, SKILL_CHOICES } from '@/lib/resume'
import type { WorkExperience } from '@/types'

export interface ResumeFindings {
  skills: string[]
  assistiveTech: string[]
  languages: string[]
  educationLevel: string
  school: string
  experience: WorkExperience[]
  trainings: string[]
  about: string
  mobile: string
}

type Section = 'about' | 'skills' | 'experience' | 'education' | 'trainings' | 'languages' | 'other'

// A line that is only a heading, e.g. "WORK EXPERIENCE", "Skills:", "Mga Kasanayan"
const HEADINGS: [Section, RegExp][] = [
  ['about', /^(summary|professional summary|profile|about me|objective|career objective|personal statement|buod|layunin)$/],
  ['skills', /^(skills|key skills|technical skills|core competencies|competencies|skills and abilities|qualifications|kasanayan|mga kasanayan)$/],
  ['experience', /^(work experience|experience|employment|employment history|work history|professional experience|karanasan|karanasan sa trabaho)$/],
  ['education', /^(education|educational background|educational attainment|academic background|edukasyon|pinag-aralan)$/],
  ['trainings', /^(trainings?|trainings and seminars|seminars|seminars attended|certifications?|certificates|licenses|licenses and certifications|awards)$/],
  ['languages', /^(languages?|language skills|wika|mga wika)$/],
  ['other', /^(references|character references|personal (information|details|data)|contact( information| details)?|hobbies|interests|affiliations)$/],
]

const headingOf = (line: string): Section | null => {
  const s = line.toLowerCase().replace(/[:•\-–—|*#_]+/g, ' ').replace(/\s+/g, ' ').trim()
  if (!s || s.length > 40) return null
  return HEADINGS.find(([, re]) => re.test(s))?.[0] ?? null
}

const BULLET = /^[\s•●▪◦○■□►▶✓✔\-–—*·o]+\s*/
const clean = (s: string) => s.replace(BULLET, '').replace(/\s+/g, ' ').trim()
const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const has = (text: string, word: string) => new RegExp(`(^|[^a-z0-9])${escapeRe(word.toLowerCase())}([^a-z0-9]|$)`).test(text)

const AT_WORDS: [string, RegExp][] = [
  ['NVDA', /\bnvda\b/i],
  ['JAWS', /\bjaws\b/i],
  ['Windows Narrator', /\bnarrator\b/i],
  ['Screen magnifier', /magnif|zoomtext|zoom text/i],
  ['Braille display', /braille display|refreshable braille|braille note|braillenote/i],
  ['TalkBack (Android)', /\btalkback\b/i],
  ['VoiceOver (iPhone)', /\bvoice ?over\b/i],
  ['Large text / high contrast', /high contrast|large text|large print/i],
]

// Highest first
const EDUCATION_WORDS: [string, RegExp][] = [
  ['Postgraduate', /\b(master'?s?|mba|m\.?a\.?|m\.?s\.?|doctor(ate)?|ph\.?d|postgraduate|graduate school)\b/i],
  ['College graduate', /\b(bachelor'?s?|b\.?s\.?|b\.?a\.?|a\.?b\.?|bsba|bsit|bscs|bsed|beed|college graduate|graduated)\b/i],
  ['College (undergraduate)', /\b(undergraduate|college level|units earned|associate)\b/i],
  ['Vocational / TESDA', /\b(tesda|nc ?i{1,3}|national certificate|vocational|technical[- ]vocational)\b/i],
  ['Senior High School', /\b(senior high|shs|grade 12|stem|abm|humss|tvl strand)\b/i],
  ['Junior High School', /\b(junior high|high school|secondary)\b/i],
  ['Elementary', /\b(elementary|primary school|grade school)\b/i],
]

const SCHOOL = /\b(university|college|institute|school|academy|colegio|universidad|polytechnic|seminary|tesda)\b/i
const MONTH = '(jan(uary)?|feb(ruary)?|mar(ch)?|apr(il)?|may|june?|july?|aug(ust)?|sep(t(ember)?)?|oct(ober)?|nov(ember)?|dec(ember)?)\\.?'
// "2019 - 2021", "Jan 2020 – Present", "2018–kasalukuyan"
const RANGE = new RegExp(`(${MONTH}\\s*)?((19|20)\\d{2})\\s*(-|–|—|to|hanggang)\\s*(${MONTH}\\s*)?((19|20)\\d{2}|present|current|now|to date|kasalukuyan)`, 'i')

export function parseResume(text: string): ResumeFindings {
  const lines = text.split(/\r?\n/).map(l => l.replace(/\t+/g, ' ').trim()).filter(Boolean)
  const sections: Record<Section, string[]> = { about: [], skills: [], experience: [], education: [], trainings: [], languages: [], other: [] }
  let current: Section | null = null
  for (const line of lines) {
    const h = headingOf(line)
    if (h) { current = h; continue }
    // "Skills: Typing, Data Entry" on one line
    const inline = line.match(/^([A-Za-z ]{3,30}):\s*(.+)$/)
    const ih = inline && headingOf(inline[1])
    if (ih) { sections[ih].push(inline![2]); continue }
    if (current) sections[current].push(line)
  }
  const all = lines.join('\n').toLowerCase()

  // Skills: every known skill named anywhere, then short items listed under Skills
  const known = [...new Set([...SKILL_CHOICES, ...SKILL_VOCABULARY])]
  const skills = new Map<string, string>()
  for (const s of known) if (has(all, s)) skills.set(s.toLowerCase(), s)
  for (const line of sections.skills) {
    for (const part of line.split(/[,;|•●▪/]+/).map(clean)) {
      const words = part.split(' ').length
      if (part.length >= 2 && part.length <= 40 && words <= 4 && !/\d{4}/.test(part) && !skills.has(part.toLowerCase())) {
        skills.set(part.toLowerCase(), part.replace(/^./, c => c.toUpperCase()))
      }
    }
  }

  const assistiveTech = AT_WORDS.filter(([, re]) => re.test(all)).map(([name]) => name).filter(n => ASSISTIVE_TECH.includes(n))
  const languages = LANGUAGES.filter(l => has(all, l) || (l === 'Filipino' && has(all, 'tagalog')))

  const eduText = (sections.education.length ? sections.education : lines).join('\n')
  const educationLevel = EDUCATION_WORDS.find(([, re]) => re.test(eduText))?.[0] ?? ''
  const school = clean((sections.education.length ? sections.education : lines).find(l => SCHOOL.test(l) && l.length <= 120) || '').replace(RANGE, '').replace(/[,\s|–-]+$/, '').trim()

  // Past jobs: a line with a year range is one job; its title and company are on that
  // line ("Encoder, ABC Corp, 2019 – 2021") or on the line or two before it
  const experience: WorkExperience[] = []
  const exp = sections.experience
  for (let i = 0; i < exp.length && experience.length < MAX_EXPERIENCE; i++) {
    const m = exp[i].match(RANGE)
    if (!m) continue
    let rest = clean(exp[i].replace(RANGE, '')).replace(/[,|()\s–-]+$/, '').replace(/^[,|()\s–-]+/, '')
    if (!rest && i > 0) rest = clean(exp[i - 1])
    if (rest && rest.split(/\s+|,/).length <= 2 && i > 0 && !RANGE.test(exp[i - 1])) rest = `${clean(exp[i - 1])}, ${rest}`
    const [title, company] = splitTitleCompany(rest)
    if (!title) continue
    // years worked: the two years of the range, or up to this year for "present"
    const [from, to] = (m[0].match(/(19|20)\d{2}/g) || []).map(Number)
    const end = to ?? new Date().getFullYear()
    experience.push({ title, company, period: String(Math.max(0, end - from)) })
  }

  const trainings = sections.trainings.map(clean).filter(l => l.length >= 4 && l.length <= 150).slice(0, 10)
  const about = sections.about.map(clean).join(' ').slice(0, 600).trim()
  const mobile = (text.match(/(\+?63|0)\s?9\d{2}[\s-]?\d{3}[\s-]?\d{4}/) || [])[0]
  return {
    skills: [...skills.values()].slice(0, 25),
    assistiveTech, languages,
    educationLevel: EDUCATION_LEVELS.includes(educationLevel) ? educationLevel : '',
    school: school.length >= 4 ? school : '',
    experience, trainings, about,
    mobile: (mobile && phMobile(mobile)) || '',
  }
}

/** "Encoder at ABC Corp", "Encoder - ABC Corp", "Encoder, ABC Corp", "ABC Corp | Encoder" → [title, company]. */
function splitTitleCompany(s: string): [string, string] {
  const at = s.match(/^(.+?)\s+(?:at|sa|@)\s+(.+)$/i)
  if (at) return [at[1].trim(), at[2].trim()]
  const parts = s.split(/\s+[-–—|]\s+|,\s*/).map(x => x.trim()).filter(Boolean)
  if (parts.length >= 2) {
    // A company name usually carries one of these; put it second
    const isCompany = (x: string) => /\b(inc|corp|corporation|co\.|company|ltd|llc|services|solutions|center|centre|group|foundation|enterprises?|bpo|hospital|school|university)\b/i.test(x)
    return isCompany(parts[0]) && !isCompany(parts[1]) ? [parts[1], parts[0]] : [parts[0], parts[1]]
  }
  return [s.trim(), '']
}

/** How many items were found, for "We found 12 things". */
export const findingsCount = (f: ResumeFindings) =>
  f.skills.length + f.assistiveTech.length + f.languages.length + f.experience.length + f.trainings.length +
  (f.educationLevel ? 1 : 0) + (f.school ? 1 : 0) + (f.about ? 1 : 0) + (f.mobile ? 1 : 0)
