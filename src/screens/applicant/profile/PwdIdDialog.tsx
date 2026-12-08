import { useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { t, useLang } from '@/lib/i18n'
import { PHOTO_TYPES, PhotoError, shrinkPhoto, type ShrunkPhoto } from '@/lib/image'
import { toast } from '@/lib/toast'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { ModalDialog } from '@/components/ui/ModalDialog'
import { BTN_SECONDARY } from '@/components/ui/PageCard'
import { Spinner } from '@/components/ui/Spinner'
import type { ResumeFileInfo } from '@/types'

/** The "Upload PWD ID" button beside the resume buttons; focus goes back to it on close. */
export const PWD_BUTTON_ID = 'pf-pwd-upload'
const ERROR_ID = 'pwd-error'

/**
 * Upload a photo of the PWD ID, in a dialog in the middle of the screen. Optional. It is
 * kept on the profile like the resume file, and the employers the applicant applies to
 * can see it. Nobody at Blind Jobs checks it.
 */
export function PwdIdDialog({ userId, replacing, onSaved, onClose }: {
  userId: string
  /** A photo is already added: this one takes its place. */
  replacing: boolean
  onSaved: (info: ResumeFileInfo) => void
  onClose: () => void
}) {
  useLang()
  const [photo, setPhoto] = useState<ShrunkPhoto | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const choose = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError(''); setPreparing(true); setPhoto(null)
    try { setPhoto(await shrinkPhoto(file)) }
    catch (err: any) { setError(err instanceof PhotoError ? t(err.message) : err.message); fileRef.current?.focus() }
    finally { setPreparing(false) }
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (busy || preparing) return
    if (!photo) { setError(t('Choose a photo of your PWD ID first.')); fileRef.current?.focus(); return }
    setBusy(true); setError('')
    try {
      const info = await api.savePwdIdPhoto(userId, photo)
      toast(t('Your PWD ID photo was added. Employers you apply to can see it.'), 'success')
      onSaved(info)
    } catch (err: any) { setError(err.message); setBusy(false) }
  }

  return (
    <ModalDialog labelledBy="pwd-title" onClose={() => { if (!busy) onClose() }} returnFocusTo={`#${PWD_BUTTON_ID}`}>
      <form className="p-6 space-y-4" onSubmit={submit} noValidate>
        <div>
          <h2 id="pwd-title" className="text-xl font-bold text-gray-900">{t('Upload PWD ID')}</h2>
          <p className="mt-1 text-sm text-gray-800">
            {replacing ? t('The new photo takes the place of the one you added before.') : t('Optional. Employers you apply to see it with your resume.')}
          </p>
        </div>

        <div>
          <label htmlFor="pwd-photo" className="field-label">{t('Photo of your PWD ID')}</label>
          <p id="pwd-photo-help" className="text-sm text-gray-800 mb-2">
            {t('A clear photo of the front of your PWD ID: the whole card, in good light, with your name and photo readable. If you cannot see the screen, ask someone you trust to take it for you. JPG, PNG or WebP.')}
          </p>
          <input ref={fileRef} id="pwd-photo" type="file" accept={PHOTO_TYPES} onChange={choose} disabled={busy}
            className="block w-full text-sm text-gray-900 file:mr-3 file:min-h-11 file:px-4 file:rounded-md file:border-0 file:bg-[#1a4fa0] file:text-white file:font-semibold file:cursor-pointer"
            aria-invalid={!!error} aria-describedby={['pwd-photo-help', error ? ERROR_ID : ''].filter(Boolean).join(' ')} />
        </div>

        <div role="status" className="text-sm text-gray-900">
          {preparing ? <span className="flex items-center gap-2"><Spinner /> {t('Preparing the photo…')}</span>
            : photo ? t('Photo ready: {name}. Check it below, then choose Save.', { name: photo.name }) : ''}
        </div>
        {photo && (
          <img src={photo.dataUrl} alt={t('The photo of your PWD ID you chose')}
            className="max-h-64 max-w-full mx-auto rounded-lg border border-gray-400 bg-white object-contain" />
        )}

        <p className="text-sm text-gray-800">{t('Employers you apply to can see this photo, like your resume file. You can remove it at any time on this page.')}</p>
        <ErrorMsg id={ERROR_ID} msg={error} />
        <div className="flex flex-wrap justify-end gap-3">
          <button type="button" className={BTN_SECONDARY} onClick={onClose} disabled={busy}>{t('Cancel')}</button>
          <button type="submit" disabled={busy || preparing} aria-busy={busy} className="btn-primary min-h-11 px-5 flex items-center gap-2 disabled:opacity-70">
            {busy ? <Spinner label={t('Saving')} /> : t('Save')}
          </button>
        </div>
      </form>
    </ModalDialog>
  )
}
