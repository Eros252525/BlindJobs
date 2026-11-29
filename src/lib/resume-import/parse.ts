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

// Headings set with wide letter spacing come out of some PDFs as "S K I L L S"
const unspace = (s: string) => (/^(\S ){2,}\S$/.test(s.trim()) ? s.replace(/ /g, '') : s)

const headingOf = (line: string): Section | null => {
  const s = unspace(line.trim()).toLowerCase().replace(/[:•\-–—|*#_]+/g, ' ').replace(/\s+/g, ' ').trim()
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

  // Skills: the items listed under Skills first, as the applicant named them, then
  // every known skill named anywhere else in the resume
  const known = [...new Set([...SKILL_CHOICES, ...SKILL_VOCABULARY])]
  const knownByLower = new Map(known.map(s => [s.toLowerCase(), s]))
  const skills = new Map<string, string>()
  const addSkill = (raw: string) => {
    const s = tidySkill(raw)
    const key = s.toLowerCase()
    if (s.length < 2 || s.length > 40 || s.split(' ').length > 5 || /\d{4}/.test(s) || skills.has(key)) return
    skills.set(key, knownByLower.get(key) ?? s.replace(/^./, c => c.toUpperCase()))
  }
  for (const item of skillItems(sections.skills)) skillsIn(item).forEach(addSkill)
  for (const s of known) if (has(all, s) && !skills.has(s.toLowerCase())) skills.set(s.toLowerCase(), s)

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

// A sub-heading inside Skills ("PROFESSIONAL", "Technical skills:"), not a skill
const SUBHEADING = /^(professional|technical|soft|hard|personal|interpersonal|computer|core|other|key)( skills)?:?$/i
const openParens = (s: string) => (s.match(/\(/g) || []).length - (s.match(/\)/g) || []).length

/**
 * The Skills section as one entry per listed item. In a PDF a bullet that wraps onto a
 * second line comes out as two lines ("Web Development (HTML," then "CSS, Basic
 * JavaScript)"), so a line is joined to the one before when that one has bullets
 * and this one does not, or when the one before is plainly unfinished: it ends with
 * a comma, "&", "and", "/" or a dash, or leaves a bracket open.
 */
function skillItems(lines: string[]): string[] {
  const bulleted = lines.some(l => BULLET.test(l) && /^[\s•●▪◦○■□►▶✓✔*·]/.test(l))
  // Without bullet characters (drawn list markers), one word after a line that filled
  // the column is the end of that line: "UI/UX and Web Design" then "Fundamentals"
  const widest = Math.max(0, ...lines.map(l => l.trim().length))
  let prevRaw = ''
  const items: string[] = []
  for (const raw of lines) {
    const wrapped = !bulleted && prevRaw.length >= widest * 0.7 && prevRaw.split(/\s+/).length >= 3 && /^\S+$/.test(raw.trim())
    prevRaw = raw.trim()
    if (wrapped && items.length) { items[items.length - 1] += ` ${clean(raw)}`; continue }
    const line = unspace(raw.trim())
    if (!line || SUBHEADING.test(clean(line)) || (/^[A-Z\s]{4,30}$/.test(line) && line.split(/\s+/).length <= 2 && !knownSkillWord(line))) continue
    const startsBullet = /^[\s•●▪◦○■□►▶✓✔*·-]/.test(line)
    const prev = items[items.length - 1]
    const unfinished = prev !== undefined && (/[,&/(\-–]$|\b(and|or|at)$/i.test(prev.trim()) || openParens(prev) > 0)
    if (prev !== undefined && ((bulleted && !startsBullet) || unfinished || /^[a-z(]/.test(line))) items[items.length - 1] = `${prev} ${clean(line)}`
    else items.push(clean(line))
  }
  return items
}
const knownSkillWord = (s: string) => SKILL_VOCABULARY.some(v => v.toLowerCase() === s.trim().toLowerCase())

/**
 * The skills in one listed item: split at commas, semicolons and bars outside
 * brackets; "Web Development (HTML, CSS, Basic JavaScript)" gives Web Development,
 * HTML, CSS and Basic JavaScript; a long item joined by "&" or "and" ("Microsoft
 * Office & Technical Documentation") is two skills. A slash stays: "UI/UX" is one.
 */
function skillsIn(item: string): string[] {
  const parts: string[] = []
  let depth = 0, cur = ''
  for (const ch of item) {
    if (ch === '(') depth++
    if (ch === ')') depth = Math.max(0, depth - 1)
    if (depth === 0 && /[,;|•●▪]/.test(ch)) { parts.push(cur); cur = '' } else cur += ch
  }
  parts.push(cur)
  const out: string[] = []
  for (const part of parts.map(p => p.trim()).filter(Boolean)) {
    const m = part.match(/^(.*?)\((.*)\)\s*$/)
    const main = m ? m[1].trim() : part.replace(/[()]/g, '').trim()
    const inside = m ? m[2].split(/[,;]/).map(s => s.trim()).filter(Boolean) : []
    const words = main.split(/\s+/).length
    const halves = words >= 4 ? main.split(/\s+(?:&|and)\s+/i) : [main]
    out.push(...halves, ...inside)
  }
  return out
}

/** A listed skill without bullets, stray brackets or a level word: "Basic JavaScript" is JavaScript. */
function tidySkill(s: string): string {
  return clean(s)
    .replace(/[()]/g, '')
    .replace(/^(basic|advanced|intermediate|beginner|proficient in|proficiency in|knowledge of|skilled in|familiar with|fundamentals of)\s+/i, '')
    .replace(/[.,:;&\-–\s]+$/, '')
    .trim()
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
