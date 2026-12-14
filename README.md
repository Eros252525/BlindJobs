# VI Jobs

A job portal for partially, legally and totally blind job seekers in the Philippines,
and the employers who hire them. Built to WCAG 2.2 AA with a screen reader, keyboard
and low vision in mind from the start.

The name was Blind Jobs until December 10, 2026, when the thesis panel asked for
"VI Jobs" (VI: visually impaired). Only what people see, hear or receive by email was
renamed. The internal names stay, because renaming them would break things: the server
function `blindjobs-email`, the saved-settings keys `blindjobs.*` (renaming would reset
everyone's language and reader choice), and the sending Gmail address. The built-in
reader says the name as "V.I. Jobs", so no voice reads "VI" as the number six.

The site's address moves from `blind-jobs.vercel.app` to `vi-jobs.vercel.app`. That is
set in Vercel, not in this code (the app builds every link from the address it is opened
at). Moving it takes four steps outside the repo: in Vercel, rename the project and add
`vi-jobs.vercel.app` under Domains, sending the old address there with a redirect; add the
new address under Authorized JavaScript origins of the Google OAuth client, or the Google
button stops working; and set the email function's `SITE_URL` secret to the new address.

## Run it

```bash
npm install
npm run dev        # http://localhost:8443
npm run build      # production build into dist/
```

## Where things are

```
blindss/
├── index.html                  Page shell React mounts into
├── site.json                   Page description, social title, and whether search engines may index
├── public/                     Static files served as-is
│   ├── images/logo.jpg
│   ├── icons/                  App icons (192, 512)
│   └── manifest.webmanifest
├── src/
│   ├── main.tsx                Entry point; switches optional themes on, catches screen crashes
│   ├── App.tsx                 Which screen shows, who is signed in, navigation, the address bar
│   ├── types.ts                Shared data shapes (User, Job, ApplicantProfile, …)
│   ├── constants.ts            Screen lists, page titles, kanban columns
│   │
│   ├── screens/                One file per page
│   │   ├── auth/               Language choice, welcome guide, Sign in, Forgot password,
│   │   │   │                   Register (applicant, employer)
│   │   │   └── register/       Applicant registration, one file per step (account, work profile,
│   │   │                       finish), plus the step list and the frame around them
│   │   ├── applicant/          Dashboard (Home, with the applicant's interviews), Profile (resume), Jobs
│   │   │   └── profile/        The read-only resume, the Gmail confirmation box, the PWD ID
│   │   │                       verification box, the typing check, and "Fill in from your resume
│   │   │                       file" (the edit form is ProfileScreen.tsx)
│   │   ├── employer/           Dashboard, Post a Job, Applicants board, Reports
│   │   │   └── applicants/     The applicant dialog's parts (job fit, accommodations, interview,
│   │   │                       rating and notes, history), saved messages, updating several at once
│   │   ├── admin/              The admin's Verification requests page
│   │   └── shared/             Messages (both roles): inbox with Messages, Unread, Pinned and Sent folders
│   │       └── messages/       Folder list, conversation list, one conversation
│   │
│   ├── components/             Pieces used by several screens
│   │   ├── a11y/               Language, Display and Screen Reader buttons, Display settings dialog, braille
│   │   ├── auth/               Signed-out page frame, screen-reader/braille panel, email code form
│   │   ├── legal/              Privacy Notice / Terms dialog, consent boxes at registration
│   │   ├── nav/                Top navbar, notification bell, account menu
│   │   ├── toast/              Pop-up messages ("Resume saved")
│   │   └── ui/                 Form field, password and Gmail boxes, error message, dialog, spinner,
│   │                           page card, progress bars, skill picker, profile photo, and the
│   │                           "Something went wrong" screen shown if a page crashes
│   │
│   ├── lib/                    Logic with no UI
│   │   ├── a11y/
│   │   │   ├── display-settings.ts   Text size, font, colours, spacing (saved per device)
│   │   │   ├── screen-reader.ts      Built-in reader (F2 toggles it)
│   │   │   ├── arrow-navigation.ts   Arrow keys move item to item; the reader says each one
│   │   │   └── braille.ts            Braille dot patterns for letters
│   │   ├── api/                Everything that talks to Supabase; screens import '@/lib/api'
│   │   │   ├── client.ts             The connection, the key → JSON helpers, the storage layout
│   │   │   ├── auth.ts               Register and sign in
│   │   │   ├── email.ts              Email codes (register, confirm a Gmail), password reset, sign-in alerts
│   │   │   ├── profile.ts            Applicant profile
│   │   │   ├── health.ts             Deletes health survey answers left by earlier versions
│   │   │   ├── jobs.ts               Job posts
│   │   │   ├── applications.ts       Applying, and application stages
│   │   │   ├── notifications.ts      The bell
│   │   │   ├── messages.ts           Inbox, conversations, pinning and deleting
│   │   │   ├── ats.ts                Interviews and answers, employers' ratings and notes, saved messages
│   │   │   └── index.ts              The `api` object the screens use
│   │   ├── jobs/
│   │   │   ├── matching.ts           When a job matches an applicant (skills, past work, location, visual category)
│   │   │   ├── job-post.ts           What a job post needs before it is published (description, location vs work mode)
│   │   │   ├── job-fit.ts            The 0–100 job-fit score, its reasons, suggestions and ranking
│   │   │   ├── skills.ts             Skills to search while typing, and recommended skills from job posts
│   │   │   └── work-categories.ts    Kinds of work a job can be tagged with
│   │   ├── ats/
│   │   │   ├── interview.ts          Interview times, the choices offered, the calendar (.ics) file
│   │   │   ├── templates.ts          Starter saved messages, filling in {name} {job} {company}
│   │   │   └── reports.ts            Hiring report figures and the applicants spreadsheet (CSV)
│   │   ├── job-search.ts       Job search in plain English or Filipino: filters + BM25 ranking
│   │   ├── documents/
│   │   │   ├── legal.ts              Privacy Notice and Terms text, their versions, and consent
│   │   │   └── accessibility-statement.ts  The Accessibility page: WCAG 2.2 criteria, W3C's words, how we meet each
│   │   ├── i18n/
│   │   │   ├── index.ts              English and Filipino: t('…'), the chosen language, useLang()
│   │   │   └── fil.ts                The Filipino for every English text in the app
│   │   ├── session.ts          Signed-in user and open screen, kept for the tab so a reload returns there
│   │   ├── routes.ts           Each screen's address (/login, /jobs, /profile, …) and who may open it
│   │   ├── resume.ts           Resume choices (education levels, assistive tech, …)
│   │   ├── photo.ts            Shrinks a chosen profile photo to a small square JPEG
│   │   ├── phone.ts            Philippine mobile numbers: checking, cleaning up typing, +63 format
│   │   ├── username.ts         Applicant username rules
│   │   ├── open-conversation.ts  Which conversation is on screen, so the bell does not count or announce it
│   │   ├── validation.ts       Required-field checks for forms, the 50-character name limit
│   │   ├── format.ts           Names, dates (one style: "September 18, 2026"), salaries ("₱17,000–21,000"), stage colours
│   │   └── toast.ts            Show a toast from anywhere
│   │
│   ├── hooks/                  React hooks (screen-change and step-change announcements, closing menus, reload on a notification)
│   │
│   └── styles/                 CSS, loaded in order by index.css
│       ├── tokens.css          Brand colours and motion
│       ├── base.css            Focus ring, skip link
│       ├── components.css      .input, .btn-primary, .field-label
│       ├── nav.css             Navbar
│       ├── auth.css            Signed-out screens + the blue braille backdrop
│       ├── a11y-toggle.css     Bottom-right buttons: language, Display, Screen Reader (tighter on
│       │                       phones and at large text sizes)
│       ├── toast.css           Pop-up messages
│       ├── readability.css     Minimum text sizes and contrast for low vision
│       └── themes.css          Display settings: fonts, dark/high-contrast themes, spacing
│
├── scripts/i18n-keys.py        Lists English text that has no Filipino translation yet
├── supabase/functions/
│   ├── blindjobs-email/        The server: sign-in and sessions (accounts.ts), every read and
│   │                           write, checked (gateway.ts), email codes, password reset, alerts
│   └── server/                 Edge function (backend, in progress)
└── utils/supabase/info.tsx     Supabase project ID (auto-generated, do not edit)
```

## Finding your way

| I want to change… | Look in |
|---|---|
| A page's content or layout | `src/screens/<role>/<Name>Screen.tsx` |
| The top menu | `src/components/nav/` (links are in `nav-links.ts`) |
| What the built-in reader says, or its shortcut | `src/lib/a11y/screen-reader.ts` |
| Resume fields or their choices | `src/lib/resume.ts`, `src/types.ts`, `ProfileScreen.tsx` |
| Colours | `src/styles/tokens.css` |
| Text size / contrast floor | `src/styles/readability.css` |
| Display settings options (fonts, themes, sizes) | `src/lib/a11y/display-settings.ts` |
| How a theme colours the app | `src/styles/themes.css` |
| Saving or loading data | `src/lib/api/` (one file per kind of data) |
| The Privacy Notice or Terms wording | `src/lib/documents/legal.ts` (raise the version when you do) |
| The Accessibility page | `src/lib/documents/accessibility-statement.ts` (W3C's quoted words are never reworded) |
| Who gets told about a new job | `src/lib/jobs/matching.ts` |
| How the job-fit score is worked out, or its weights | `src/lib/jobs/job-fit.ts` |
| Words the job search understands (synonyms, Filipino, places) | `src/lib/job-search.ts` |
| Add a kind of work | `src/lib/jobs/work-categories.ts` |
| Interviews, ratings and notes, saved messages | `src/lib/api/ats.ts`, `src/screens/employer/applicants/` |
| Hiring report figures | `src/lib/ats/reports.ts` |
| Reading an uploaded resume file | `src/lib/resume-import/` (`read-file.ts` gets the text, `parse.ts` picks out the fields) |
| The typing check, or what it takes to pass | `src/lib/skills/typing-check.ts` |
| The printable resume | `src/lib/resume-print.ts` |
| Verifying applicants and employers | `src/lib/verification.ts`, `src/lib/api/verification.ts`, `src/screens/admin/` |
| A Filipino translation | `src/lib/i18n/fil.ts` (then run `python scripts/i18n-keys.py src src/lib/i18n/fil.ts`) |
| A page's address (`/jobs`, …) | `src/lib/routes.ts` |
| A step of applicant registration | `src/screens/auth/register/` (order and names in `steps.ts`) |

## From registration to a job

Applicant registration is one guided flow of three steps. The account is created at the
last one, so nothing is stored about someone who stops part-way.

1. **Account and consent.** First, middle and last name (up to 50 characters each),
   Philippine mobile number, Gmail address, password (at least 8 characters);
   Privacy Notice and Terms, versions recorded on the account. The Gmail is the account:
   one account per Gmail, and the applicant signs in with it. It is checked for being free
   and confirmed with an emailed 6-digit code before step 2, so a password forgotten before
   the first sign-in can still be reset. The mobile number is asked now because applying needs it.
2. **Skills and work preferences.** Disability type, skills, last job, location, work setup,
   assistive technology, accommodations.
3. **Create the account.** A summary, then everything is saved and the applicant is taken to
   Sign in, with their Gmail filled in, to sign in with the password they chose.

After that:

- **Job fit.** Skills 50, work setup 20, location 15, experience 15. Parts a job does not use
  are dropped and the rest scaled to 100. Common skills (Typing, Communication, …; the list
  is `COMMON_SKILLS` in `src/lib/jobs/matching.ts`) count a quarter as much as other skills.
  A past job related to this one counts in full towards experience, any other past job half.
  If a job names skills beyond the common ones and none of them is on the profile, the score
  is kept at 24 at most (a Low fit): typing well does not make someone a web developer, and
  setup, location and experience cannot make up for that (`NO_MAIN_SKILL_CAP`).
  Jobs are listed best fit first. Applicants do not see the score (only the order, and an
  "Open to …" note naming the visual categories when a job is limited to others); employers
  see it with its reasons when reviewing an applicant.
- **Job suggestions come from the skills and past work on the profile.** A job is suggested
  (and a new one announced in the bell) when two of its skills match, at least one of them
  not a common skill, or one such skill and related past work (`isGoodMatch` in
  `src/lib/jobs/matching.ts`). Best fit first, on the Jobs page and the dashboard. With no
  skills on the profile, nothing is suggested.
- **Recommended skills** come from what job posts ask for most, but massage and music skills
  are never recommended (a stereotype about blind workers). Anyone can still search for and
  add them.
- **Applying needs the required profile fields** (first and last name, mobile number,
  disability type, a skill), because the employer is sent the profile. The dashboard names
  any that are missing, with a button straight to each one.
- **Job posts must be complete and consistent** (`src/lib/jobs/job-post.ts`): a description,
  and a location that agrees with the work mode (a city for On-site or Hybrid). Posting and
  editing are both refused otherwise. Older posts that break these rules are hidden from
  applicants ("Being updated") and marked "Fix" on the employer dashboard. A live job is
  paused while the employer edits it; saving or cancelling puts its status back.
- **Employer review.** The same score and reasons, and the accommodations the applicant asked
  for, with a message to start that conversation.
- **The health survey (RAND-36) was removed on 2026-10-24.** Its purpose was to show
  employers whether an applicant is healthy enough to work, which the Magna Carta for Persons
  with Disability (RA 7277, Sec. 32) treats as discrimination, and health answers should not
  be collected without a lawful need. Answers saved by earlier versions
  (`health_assessment:<userId>`) are deleted when the applicant next opens the dashboard
  (`deleteOldHealthAnswers` in `src/lib/api/health.ts`). To ask employers' real question,
  "can this person work on-site, and what do they need?", ask the applicant job-related
  questions instead (work setup and accommodations are already on the profile).

The skills check (a 10-question test per kind of work) was removed on 2026-10-20. Its code
is kept in `_removed/skills-check/`, with a README on how it was wired in.

Rules that keep this fair, and must survive any change:

- The type of visual disability never enters the job-fit score.
- A score is never shown without its reasons, and it never blocks an application: a person
  at the employer decides.
- Nothing is timed, so nobody is marked down for listening instead of reading.

## Security: the server checks every read and write

The browser never touches the database. The table (`kv_store_6ad6397b`) gives the public
key no rights at all; everything goes through the Edge Function `blindjobs-email`, which
uses the service key and checks each request:

- **Signing in** (`accounts.ts`) happens on the server. It answers a random session token,
  kept for the browser tab (`src/lib/api/client.ts`); only its SHA-256 is stored
  (`session:<hash>`), for 7 days. Signing out deletes it; a password reset deletes all of the
  account's sessions. After 8 wrong passwords in a row an account waits 15 minutes.
- **Passwords** are stored as PBKDF2-SHA-256 with a random salt. Older SHA-256 hashes (and
  three passwords from before hashing) are replaced at the account's next sign-in.
- **Every read and write** (`gateway.ts`) is checked against who is signed in. In short:
  jobs are public; an applicant sees and changes their own data; an employer sees the
  applicants who applied to their own jobs, and changes only their own jobs and those
  applications; conversations and messages are seen by their two people; only the admin
  approves PWD IDs; account rows, codes and sessions are never sent to the browser. The
  header of `gateway.ts` lists every rule.
- **Job alerts**: an employer's browser gets only skills, past job titles and location of
  the applicants a new job could be announced to, never names or contact details.
- The app sends its reads and writes in batches (one request for everything a screen asks
  for at once), and the server loads each batch's rows in one or two queries.
- Code emails: at most 10 an hour from one IP address (`send_limit:<ip>`).

The table was locked on December 8, 2026 with this SQL (Supabase dashboard → SQL Editor);
run it again if the table is ever re-created:

```sql
alter table public.kv_store_6ad6397b enable row level security;
revoke all on table public.kv_store_6ad6397b from anon, authenticated;
```

To check: `node` a fetch of `…/rest/v1/kv_store_6ad6397b?select=key&limit=1` with the public
key must answer an error or an empty list.

Known limits, for a thesis project: the typing-check result is scored in the applicant's
browser, so a determined applicant could save a better score; the admin's account is a row
made by hand.

## Email: sign-up codes and sign-in alerts

Applicants and employers both register with an **email address of any domain** (Gmail,
Yahoo, Outlook, a work address; `emailProblem` in `src/lib/validation.ts` checks its shape,
and `emailAddress` in the email function checks it again), the account's sign-in. To prove it is real, registration
emails it a 6-digit code that must be typed back before the account is created
(`EmailCodeForm`; for applicants in step 1, before the rest of the questions). So every new
account can reset a forgotten password from the start, even before its first sign-in.
Applicants who registered before November 29, 2026 sign in with a **username**
(`src/lib/username.ts`); they may add a Gmail on the Profile page, which is used for
password resets only after they type back the code emailed to it (`EmailConfirm`). Home
and Profile remind them until then. Every
sign-in to an account that has an email (an employer's Gmail, or an applicant's once
confirmed) sends it a short alert. A welcome email ("your account is ready", with what
to sign in with) goes once per account: when the account is made, or, for an older
username account, when it first confirms a Gmail.

A failed sign-in always says "Email, username or password is incorrect.", so the page
never tells anyone whether an account exists.

Both are sent by the Edge Function `supabase/functions/blindjobs-email/`, through a
Gmail account made for VI Jobs. The same function is the whole server (see Security),
so nothing works until it is deployed.

One-time setup (about 15 minutes):

1. Make a Gmail account for VI Jobs (e.g. `blindjobs.noreply@gmail.com`). In its
   Google Account, turn on **2-Step Verification**, then open
   https://myaccount.google.com/apppasswords and create an app password named
   "VI Jobs". Copy the 16 letters.
2. Install the Supabase CLI: `npm install -g supabase`, then `supabase login`.
3. In this folder:
   ```
   supabase link --project-ref twetarrmrxfdrparsxiz
   supabase secrets set GMAIL_USER=blindjobs.noreply@gmail.com GMAIL_APP_PASSWORD="abcd efgh ijkl mnop" CODE_SECRET="<any long random text>"
   supabase functions deploy blindjobs-email
   ```
4. Register a test account: the code should arrive within a minute (check Spam).

Limits: Gmail sends about 500 emails a day from one account. A code works for 10 minutes
and 5 tries; a new one can be asked for once a minute. A sign-in alert goes out at most
once a minute per account. Keys used: `email_code:<email>` (the code as an HMAC, never the
code itself), `email_verified:<email>` (deleted once the account is made),
`login_alert:<userId>`, `welcome_sent:<userId>`, `message_emails:<userId>`. Optionally set
`SITE_URL` (the Vercel address) as a secret too, so the welcome and message emails link to the app.

**Messages also go to Gmail** (December 11, 2026). When a message is saved, the server
emails it to the other person in the conversation: "New message from {name} on VI Jobs",
with the job title, the text and a link to their Messages page. It goes to an employer's
Gmail, or an applicant's once confirmed with a code; an applicant with no confirmed Gmail
sees it only in the app. The sender's name comes from the server, not the browser. Edits
and "delete for everyone" send nothing (the earlier email stays in Gmail, as the Privacy
Notice says). The email is sent after the app gets its answer, so sending never waits for
Gmail, and a failed email is only logged. At most 30 message emails per person per hour,
so one busy conversation cannot use up the Gmail's daily limit. A reply to the email reaches
the VI Jobs Gmail, not the sender, and the email says so.

**Photos and files in messages** (December 11, 2026). "Attach file" beside the message box
takes a photo (JPG, PNG or WebP, made smaller like the PWD ID photo) or a PDF, Word (.docx)
or text file up to 2 MB. A photo gets an optional description, used as its alt text, so a
blind person hears what it shows. The file is stored apart, `message_file:<convId>:<msgId>`,
saved just before its message; only the two people in the conversation can read it, it is
never replaced, and only its sender can remove it (delete for everyone removes it). The
server accepts only those five types. In the conversation a photo is shown; both kinds have
Open and Download buttons. The email to the other person carries the file as an attachment,
with the photo's description in the text.

## Sign in with Google

Under the Sign in form, Google's own button (`src/components/auth/GoogleSignInButton.tsx`)
signs in to the account that uses the Gmail the person picks, applicant or employer.
Google proves the address; the email function's `google-sign-in` action checks Google's
token (that it is real, meant for VI Jobs, and the address confirmed) and finds the
account: one registered with that Gmail, or an applicant who added it to their profile
(which then counts as confirmed). One Tap, the prompt that pops up by itself, is off,
because it would interrupt a screen reader.

**No account yet:** the function marks the Gmail proved (`email_verified:<email>`, as a
typed-back code does) and answers `{ newAccount: { email, firstName, lastName } }`. The
person goes on to registration for the account type chosen on Sign in, with Google's name
and Gmail filled in, and no username, password or emailed code to make. Consent and the
profile are still asked, as the Data Privacy Act needs. `register({ google: true })` makes
the account with that Gmail as what they sign in with and `password: null`, so a password
never signs in to it; it is signed in to at once. A password can be added later with
Forgot password, which emails the code to that address. Any Google account can make an
account this way, including one with a work or school address. After changing this, redeploy the function
(`supabase functions deploy blindjobs-email`).

Setup: in Google Cloud, APIs & Services → Credentials, make an OAuth client ID of type
"Web application" with the site's addresses (e.g. `https://vi-jobs.vercel.app`,
`http://localhost:8443`) under Authorized JavaScript origins. Put its Client ID in
`src/lib/google.ts` and set it as the `GOOGLE_CLIENT_ID` secret of the email function.
While `src/lib/google.ts` has none, the button is not shown.

## Applicant tracking (employer Applicants page and Reports)

The Applicants page is a full applicant tracking system:

- **Board:** the five stages as columns; search by name, skill or place; filter by job and
  by fit level; order each column by fit, newest, the employer's rating or soonest interview.
  There is no filter by type of visual disability, on purpose (RA 7277).
- **Applicant dialog:** profile, job fit with reasons, accommodations, then **Interview**
  (set, change or cancel: date, time, length, phone, video or on-site, link or address,
  details), **Your rating and notes** (1–5 and private notes), and **History** (each stage
  with its date, the interview and the applicant's answer).
- **Setting an interview** moves the application to Interviewing and sends the applicant
  one notice and one message with the details. On Home the applicant sees it with
  **Confirm**, **Ask for another time** (with a note) and **Add to my calendar** (an .ics
  file with a reminder an hour before). Their answer reaches the employer the same way.
- **Several at once:** tick applicants on the board, then **Update selected…** moves them
  to a stage, sends each a message, or both. Each is told as when moved one by one.
- **Saved messages:** starters for review, offer, not selected and more information,
  which the employer can change. `{name}`, `{job}` and `{company}` are filled in.
- **Reports** (`/employer/reports`): applications, interviews, hires, average time to
  hire and average fit, overall and per job, and every application as a spreadsheet.
  Disability type is left out of every figure and of the spreadsheet.

Each row is written by one side only: `interview:` and `ats_review:` by the employer,
`interview_reply:` by the applicant (it counts only while it names the current interview),
`ats_templates:` by the employer. Stage history is kept on the application from
November 2026; older applications show only their date applied and current stage.

## Resume: upload, proof, typing check, printing

- **Upload.** On the Profile form, "Fill in from your resume file" takes a PDF, Word (.docx)
  or text file up to 5 MB. It is read on the applicant's device: PDF.js for PDFs (loaded
  only then), and the browser's own unzip for .docx. `parse.ts` finds sections by their
  headings (English and Filipino) and known words (the skill vocabulary, assistive
  technology, languages), then lists every skill, past job, school, training, summary and
  mobile number it found with a tick box. Ticked items go into the form; nothing is saved
  until Save resume. Scanned pictures have no text and are reported as such.
- **Attaching.** Optionally the file is kept (`resume_file:<id>`, up to 2 MB; its name and
  size are `resumeFile` on the profile). Employers the applicant applied to can download it.
- **Proof.** "Verified by VI Jobs" on the resume, in the employer's applicant window and
  on the printout lists only what VI Jobs vouches for: passed skills checks, jobs hired
  for through VI Jobs (an employer moved the application to Hired; `getHires`), and
  "PWD ID verified" for applicants the admin checked before December 9, 2026. The applicant
  can hide any of those jobs (`hiddenHires`). A PWD ID photo the applicant added is not
  listed here, since nobody checks it.
- **Typing check.** One sentence, shown and spoken aloud on request; only the typing is
  timed (first key to last), pasting is off. Passing takes 20 net words a minute at 90%
  accuracy. The best result is kept on the profile (`testedSkills`); a passed skill is added
  to the skills and counts in full in the job-fit score instead of a quarter.
- **Printing.** "Download or print" opens a plain page (`resume-print.ts`) with real headings,
  to print or save as PDF; employers have the same from the applicant window.

## PWD ID photo (applicants)

Data in `src/lib/api/resume.ts` (next to the resume file); dialog in
`src/screens/applicant/profile/PwdIdDialog.tsx`.

- **Applicants** may add a photo of their PWD ID with "Upload PWD ID", beside the resume
  buttons on the Profile page. It opens a dialog in the middle of the screen. Home reminds
  them until they add one. It is optional: sign-in, registration and applying never ask for it.
- **Nobody checks it.** There is no admin to review PWD IDs (checking stopped on December 9,
  2026), so the photo works like the resume file: the employers the applicant applies to
  see "View the applicant's PWD ID photo" in the applicant window. The applicant can view or
  remove it under "My PWD ID" on their resume.
- The photo is shrunk in the browser to a JPEG of at most about 1.4 MB (`src/lib/image.ts`).
  The image is `pwd_id_file:<id>`; its name, size and date are `pwdIdFile` on the profile.
  The server (`gateway.ts`) lets only the applicant write it (images only) and lets the
  applicant and the employers they applied to read it, the same as `resume_file:`.

### Before December 9, 2026: verification by the admin

Applicants then typed their PWD ID number for the admin to check against the DOH PWD
Registry. Those requests (`verify_request:<id>`, decisions in `verify_review:<id>`) are still
listed on the admin page (`/admin`, `src/lib/verification.ts`), and an applicant who was
approved still shows "PWD ID verified". No new requests are made.
Admin accounts are `user:<id>` rows with `role: 'admin'`, made by hand, never by registering.
Employers are not verified (business verification was removed on December 8, 2026).

## Forgot password

"Forgot your password?" sits under the Password box on Sign in (`/forgot-password`).
It is one page that asks only for a Gmail: a 6-digit code is emailed to it, and the code
and a new password are typed in the boxes that then appear below. No account type or
username is asked; the function finds the account from the Gmail (`send-reset` without
`role`):

- an account that signs in with it (employers, applicants made with Google or from before
  usernames), or else
- an older username account that added it on its profile, once confirmed with a code. A
  username account without a confirmed Gmail asks VI Jobs for help.

`reset-password` answers the account's type and what it signs in with (username or
email), which Sign in then fills in. The page answers the same whether or not the Gmail
matched, so it never reveals whether an account exists. The code works for 10 minutes and
5 tries; one a minute. Key used: `reset_code:<userId>` (an HMAC, never the code).

Both actions are in the same Edge Function (`send-reset`, `reset-password`). Codes by text
message were taken off the page on 2026-10-28. The function can still send them through
[Semaphore](https://semaphore.co) when the `SEMAPHORE_API_KEY` secret is set, so they can
come back by putting the choice back in `ForgotPasswordScreen.tsx`.

## Languages

English and Filipino. A new device starts on a screen that asks which, in both languages;
after that the 🌐 button at the bottom right of every page switches (saved on the device,
and `<html lang>` follows, so screen readers change voice). The built-in reader speaks with
a Filipino voice when the device has one.

Code is written in English with each piece of text wrapped in `t('…')` (`src/lib/i18n/`);
`fil.ts` holds the Filipino for each English string. Text without an entry shows in
English. To list text that still needs translating:
`python scripts/i18n-keys.py src src/lib/i18n/fil.ts`.

Not translated, on purpose: the Privacy Notice and
Terms (legal text needs a lawyer's translation), the employer screens, and what people type
(job posts, messages, skills). Saved values such as disability types are stored in English
and only shown translated. The Filipino was written by Claude and should be checked by a
native speaker, ideally one who uses a screen reader, before launch.

## Keyboard

| Key | Does |
|---|---|
| Arrow keys | Move to the nearest item up, down, left or right; the reader says it. Up from the page reaches the menu bar; in a dialog they stay inside it. In a text field they move the caret until its edge; in a dropdown Up/Down change the choice (`src/lib/a11y/arrow-navigation.ts`) |
| Tab / Shift+Tab | Next / previous item |
| Enter | Press the focused button |
| Esc | Close a menu or pop-up |
| F2 | Turn the built-in screen reader on or off (on turning on, it reads the page) |
| 1 / 2 | Right after the reader has read the page: 1 reads it again, 2 mutes the reader |

The built-in reader starts on and reads the whole page when the app opens. Muting it
(2 or F2) is remembered, so a reload stays quiet until F2 turns it back on.

Audio in every function (thesis panel, December 10, 2026), the same for applicants,
employers and the admin. The reader says:

- the item that gets focus (Tab, arrow keys or a click), with its state: checked,
  selected, open;
- the title of a dialog as focus enters it;
- "Activating: …" as a button is pressed with Enter or Space, before its result;
- every message the page shows in a live region (`role="status"`, `role="alert"`,
  `aria-live`): errors at once, other notes (saved, jobs found, page 2 of 3) after
  the current sentence;
- a check box ticked, a dropdown changed with the mouse, a file chosen, a toggle
  button pressed;
- the name of each new screen.

So a new message needs only a live region to be heard; it should not also call
`sr.announce` unless it must cut in (the reader skips a line it said a moment ago).

## Accessibility rules for changes

- Every input has a visible `<label>`; required/optional is written in words.
- No icons: every button and link says what it does in words (icons, emoji and the
  initials circles were removed on December 9, 2026, after the thesis panel asked what
  they added). A button's `aria-label`, if it has one, starts with its visible words.
- Status changes (saved, applied, errors) are announced through a `role="status"`
  or `role="alert"` region, or a toast.
- No text below 14px; secondary text no lighter than gray-700.
- Check a changed screen with axe DevTools (WCAG 2.2 AA) and with the keyboard alone.
- Check it under each Display setting too: Dark, both High contrast themes, and
  200% text. New colour classes need a mapping in `themes.css`, and sizes should
  be in rem (not px) so they grow with the chosen text size.
