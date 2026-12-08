import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { t, useLang } from '@/lib/i18n'
import { PHOTO_TYPES, PhotoError, shrinkPhoto, type ShrunkPhoto } from '@/lib/image'
import { toast } from '@/lib/toast'
import type { Verification, VerifyStatus } from '@/lib/verification'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { BTN_SECONDARY } from '@/components/ui/PageCard'
import { Spinner } from '@/components/ui/Spinner'
import type { User } from '@/types'

const ERROR_ID = 'pwd-error'
const BOX = 'mb-4 rounded-xl border-2 p-4 sm:p-5'

/**
 * The applicant's PWD ID verification, on the Profile page: upload a photo of the PWD ID,
 * see whether the admin has checked it, and send another if it was not approved.
 * Optional: applying never waits for it, but employers see "PWD ID verified". Only the
 * admin sees the photo, and it is deleted once checked (lib/verification.ts).
 */
export function PwdIdVerification({ user, name, openAsk = 0, onStatus }: {
  user: User; name: string
  /** Goes up each time "Upload PWD ID" (beside the resume buttons) is pressed: opens the form. */
  openAsk?: number
  onStatus?: (status: VerifyStatus) => void
}) {
  useLang()
  const [v, setV] = useState<Verification | null>(null)
  const [loadError, setLoadError] = useState('')
  const [open, setOpen] = useState(false)
  const [photo, setPhoto] = useState<ShrunkPhoto | null>(null)
  const [preparing, setPreparing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const statusRef = useRef<HTMLParagraphElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    api.getVerification(user.id).then(res => {
      setV(res)
      if (res.status === 'rejected') setOpen(true)
    }).catch((e: any) => setLoadError(e.message))
  }, [user.id])

  useEffect(() => { if (v) onStatus?.(v.status) }, [v?.status]) // eslint-disable-line react-hooks/exhaustive-deps

  // "Upload PWD ID" pressed: open the form and put focus on the photo picker.
  // Waits for the status to load if it has not yet.
  const handledAsk = useRef(0)
  const [focusPicker, setFocusPicker] = useState(0)
  useEffect(() => {
    if (!openAsk || openAsk === handledAsk.current || !v || v.status === 'approved') return
    handledAsk.current = openAsk
    setOpen(true); setFocusPicker(n => n + 1)
  }, [openAsk, v])
  // After the form has rendered
  useEffect(() => {
    if (!focusPicker || !fileRef.current) return
    fileRef.current.scrollIntoView({ block: 'center', behavior: 'smooth' })
    fileRef.current.focus({ preventScroll: true })
  }, [focusPicker])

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
      const next = await api.submitPwdPhoto(user, name, photo)
      setV(next); setOpen(false); setPhoto(null)
      toast(t('Your PWD ID was sent for checking. We will tell you in your notifications.'), 'success')
      requestAnimationFrame(() => statusRef.current?.focus())
    } catch (err: any) { setError(err.message) }
    finally { setBusy(false) }
  }

  const close = () => { setOpen(false); setPhoto(null); setError('') }

  if (loadError) return <p className={`${BOX} border-red-700 bg-red-50 text-sm text-red-900`}>{t('Could not load your PWD ID verification: {reason}', { reason: loadError })}</p>
  if (!v) return null

  const tone = v.status === 'approved' ? 'border-green-700 bg-green-50' : v.status === 'rejected' ? 'border-red-700 bg-red-50' : v.status === 'pending' ? 'border-[#a16207] bg-yellow-50' : 'border-[#1a4fa0] bg-blue-50'
  const status = {
    none: t('Optional. Upload a photo of your PWD ID and Blind Jobs checks it. Employers then see "PWD ID verified" when you apply.'),
    pending: t('Your PWD ID was sent on {date} and is waiting to be checked. We will tell you in your notifications.', { date: v.request ? formatDate(v.request.submittedAt) : '' }),
    approved: t('Your PWD ID is verified. Employers see "PWD ID verified" when you apply.'),
    rejected: t('Your PWD ID could not be verified: {reason} Send a new photo below.', { reason: v.review?.reason || '' }),
  }[v.status]

  return (
    <section aria-labelledby="pwd-title" className={`${BOX} ${tone}`}>
      <h2 id="pwd-title" className="font-bold text-gray-900">
        {v.status === 'approved' ? <><span aria-hidden="true">✓ </span>{t('PWD ID verified')}</> : t('PWD ID verification')}
      </h2>
      <p ref={statusRef} tabIndex={-1} className="mt-1 text-sm text-gray-900 focus:outline-none">{status}</p>

      {!open && (v.status === 'none' || v.status === 'pending') && (
        <button type="button" className={`${v.status === 'none' ? 'btn-primary min-h-11 px-5' : BTN_SECONDARY} mt-3`}
          onClick={() => { setOpen(true); requestAnimationFrame(() => fileRef.current?.focus()) }}>
          {v.status === 'none' ? t('Verify my PWD ID') : t('Send a different photo')}
        </button>
      )}

      {open && v.status !== 'approved' && (
        <form className="mt-4 space-y-4" onSubmit={submit} noValidate>
          <div>
            <label htmlFor="pwd-photo" className="field-label">{t('Photo of your PWD ID')} <span className="font-normal text-gray-700">({t('required')})</span></label>
            <p id="pwd-photo-help" className="text-sm text-gray-800 mb-2">
              {t('A clear photo of the front of your PWD ID: the whole card, in good light, with your name and photo readable. If you cannot see the screen, ask someone you trust to take it for you. JPG, PNG or WebP.')}
            </p>
            <input ref={fileRef} id="pwd-photo" type="file" accept={PHOTO_TYPES} onChange={choose} disabled={busy}
              className="block w-full text-sm text-gray-900 file:mr-3 file:min-h-11 file:px-4 file:rounded-md file:border-0 file:bg-[#1a4fa0] file:text-white file:font-semibold file:cursor-pointer"
              aria-invalid={!!error} aria-describedby={['pwd-photo-help', error ? ERROR_ID : ''].filter(Boolean).join(' ')} />
          </div>

          <div role="status" className="text-sm text-gray-900">
            {preparing ? <span className="flex items-center gap-2"><Spinner /> {t('Preparing the photo…')}</span>
              : photo ? t('Photo ready: {name}. Check it below, then choose Send for checking.', { name: photo.name }) : ''}
          </div>
          {photo && (
            <img src={photo.dataUrl} alt={t('The photo of your PWD ID you chose')}
              className="max-h-72 max-w-full rounded-lg border border-gray-400 bg-white object-contain" />
          )}

          <p className="text-sm text-gray-800">{t('Only the Blind Jobs admin sees this photo, to check it, and it is deleted as soon as it has been checked. Employers never see it, only "PWD ID verified".')}</p>
          <ErrorMsg id={ERROR_ID} msg={error} />
          <div className="flex flex-wrap gap-3">
            <button type="submit" disabled={busy || preparing} aria-busy={busy} className="btn-primary min-h-11 px-5 flex items-center gap-2 disabled:opacity-70">
              {busy ? <Spinner label={t('Sending')} /> : t('Send for checking')}
            </button>
            {v.status !== 'rejected' && <button type="button" className={BTN_SECONDARY} onClick={close}>{t('Cancel')}</button>}
          </div>
        </form>
      )}
    </section>
  )
}
