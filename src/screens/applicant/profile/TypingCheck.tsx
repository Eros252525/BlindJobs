import { useRef, useState } from 'react'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { getLang, speechLang, t, useLang } from '@/lib/i18n'
import { PASS_ACCURACY, PASS_WPM, pickPassage, resultVars, scoreTyping, TYPING_SKILL } from '@/lib/skills/typing-check'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { BTN_SECONDARY } from '@/components/ui/PageCard'
import { Spinner } from '@/components/ui/Spinner'
import type { TestedSkill } from '@/types'

const ERROR_ID = 'tc-error'
const canSpeak = typeof window !== 'undefined' && 'speechSynthesis' in window

/**
 * The typing check on the Profile page: type one sentence; the result shows on the
 * resume as "Tested on Blind Jobs" once passed. Only the typing is timed (first key to
 * last key), so listening to the sentence first never counts against anyone.
 */
export function TypingCheck({ userId, tested, onSaved }: {
  userId: string
  tested: TestedSkill[] | undefined
  /** The result was saved: what the profile now holds. */
  onSaved: (saved: { testedSkills: TestedSkill[]; skills: string[] }) => void
}) {
  useLang()
  const best = (tested || []).find(r => r.skill === TYPING_SKILL)
  const [mode, setMode] = useState<'idle' | 'typing' | 'done'>('idle')
  const [passage, setPassage] = useState('')
  const [typed, setTyped] = useState('')
  const [result, setResult] = useState<TestedSkill | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const firstKey = useRef(0), lastKey = useRef(0)
  const resultRef = useRef<HTMLHeadingElement>(null)

  const start = () => {
    setPassage(p => pickPassage(getLang(), p)); setTyped(''); setResult(null); setError('')
    firstKey.current = 0; lastKey.current = 0
    setMode('typing')
    requestAnimationFrame(() => document.getElementById('tc-sentence')?.focus())
  }

  const speak = () => {
    if (!canSpeak) return
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(passage)
    u.lang = speechLang(); u.rate = 0.9
    window.speechSynthesis.speak(u)
  }

  const type = (v: string) => {
    const now = performance.now()
    if (!firstKey.current && v) firstKey.current = now
    lastKey.current = now
    setTyped(v); setError('')
  }

  const finish = async () => {
    if (!typed.trim() || !firstKey.current) { setError(t('Type the sentence in the box first.')); document.getElementById('tc-typed')?.focus(); return }
    const r = scoreTyping(passage, typed, lastKey.current - firstKey.current)
    setBusy(true)
    try {
      onSaved(await api.saveSkillCheck(userId, r))
      setResult(r); setMode('done')
      if (canSpeak) window.speechSynthesis.cancel()
      requestAnimationFrame(() => resultRef.current?.focus())
    } catch (e: any) { setError(t('Your result could not be saved: {reason}', { reason: e.message })) }
    finally { setBusy(false) }
  }

  const passed = best?.passed
  return (
    <section aria-labelledby="tc-title" className={`mb-4 rounded-xl border-2 p-4 sm:p-5 ${passed ? 'border-green-700 bg-green-50' : 'border-[#1a4fa0] bg-blue-50'}`}>
      <h2 id="tc-title" tabIndex={-1} className="font-bold text-gray-900 focus:outline-none">
        {passed ? <><span aria-hidden="true">✓ </span>{t('Typing tested')}</> : t('Typing check')}
      </h2>
      <p className="mt-1 text-sm text-gray-900">
        {passed
          ? t('Your best result, {result}, shows on your resume as tested on Blind Jobs ({date}). You can try again to beat it.', { result: t('{wpm} words a minute, {pct}% accurate', resultVars(best!)), date: formatDate(best!.at) })
          : best
            ? t('Your best try so far: {result}. To pass, you need {wpm} words a minute and {pct}% accuracy.', { result: t('{wpm} words a minute, {pct}% accurate', resultVars(best)), wpm: PASS_WPM, pct: PASS_ACCURACY * 100 })
            : t('Optional. Type one sentence to prove your typing. A pass ({wpm} words a minute, {pct}% accurate) shows on your resume and counts more in your job fit.', { wpm: PASS_WPM, pct: PASS_ACCURACY * 100 })}
      </p>

      {mode === 'idle' && (
        <button type="button" onClick={start} className={`${passed ? BTN_SECONDARY : 'btn-primary min-h-11 px-5'} mt-3`}>
          {best ? t('Take the typing check again') : t('Take the typing check')}
        </button>
      )}

      {mode === 'typing' && (
        <div className="mt-4 space-y-3">
          <p className="text-sm text-gray-800">
            {t('Listen to or read the sentence as often as you like. The clock starts at your first key and stops at your last, so listening does not count. Pasting is turned off.')}
          </p>
          <p id="tc-sentence-label" className="field-label">{t('Sentence to type')}</p>
          <p id="tc-sentence" tabIndex={-1} aria-labelledby="tc-sentence-label tc-sentence"
            className="rounded-lg border border-gray-500 bg-white p-3 text-lg text-gray-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#1a4fa0]" lang={getLang() === 'fil' ? 'fil' : 'en'}>
            {passage}
          </p>
          {canSpeak && <button type="button" onClick={speak} className={BTN_SECONDARY}><span aria-hidden="true">🔊 </span>{t('Read the sentence aloud')}</button>}
          <div>
            <label htmlFor="tc-typed" className="field-label">{t('Type the sentence here')}</label>
            <textarea id="tc-typed" className="input min-h-24 text-lg" value={typed} onChange={(e) => type(e.target.value)}
              onPaste={(e) => { e.preventDefault(); setError(t('Pasting is turned off for this check. Type the sentence yourself.')) }}
              spellCheck={false} autoComplete="off" autoCorrect="off" autoCapitalize="off"
              aria-invalid={!!error} aria-describedby={error ? ERROR_ID : undefined} />
          </div>
          <ErrorMsg id={ERROR_ID} msg={error} />
          <div className="flex flex-wrap gap-3">
            <button type="button" onClick={finish} disabled={busy} aria-busy={busy} className="btn-primary min-h-11 px-5 flex items-center gap-2 disabled:opacity-70">
              {busy ? <Spinner label={t('Saving')} /> : t('Finish')}
            </button>
            <button type="button" onClick={() => { setMode('idle'); if (canSpeak) window.speechSynthesis.cancel(); requestAnimationFrame(() => document.getElementById('tc-title')?.focus()) }} className={BTN_SECONDARY}>{t('Cancel')}</button>
          </div>
        </div>
      )}

      {mode === 'done' && result && (
        <div className="mt-4">
          <h3 ref={resultRef} tabIndex={-1} className="font-bold text-gray-900 focus:outline-none">
            {result.passed ? t('Passed: {result}.', { result: t('{wpm} words a minute, {pct}% accurate', resultVars(result)) }) : t('Not passed yet: {result}.', { result: t('{wpm} words a minute, {pct}% accurate', resultVars(result)) })}
          </h3>
          <p className="mt-1 text-sm text-gray-900">
            {result.passed
              ? t('It shows on your resume as tested on Blind Jobs.')
              : t('To pass, you need {wpm} words a minute and {pct}% accuracy. Try again with another sentence.', { wpm: PASS_WPM, pct: PASS_ACCURACY * 100 })}
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={start} className={result.passed ? BTN_SECONDARY : 'btn-primary min-h-11 px-5'}>{t('Try again')}</button>
            <button type="button" onClick={() => { setMode('idle'); requestAnimationFrame(() => document.getElementById('tc-title')?.focus()) }} className={BTN_SECONDARY}>{t('Done')}</button>
          </div>
        </div>
      )}
    </section>
  )
}
