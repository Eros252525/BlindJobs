import { useEffect, useRef, useState, type ChangeEvent } from 'react'
import { t } from '@/lib/i18n'
import { fullDateTime } from '@/lib/format'
import { api, MESSAGE_FILE_TYPES, MessageFileError, messagePreview, type PreparedFile } from '@/lib/api'
import { openDataUrl } from '@/lib/image'
import { setOpenConversation } from '@/lib/open-conversation'
import { toast } from '@/lib/toast'
import { useStepFocus } from '@/hooks/useStepFocus'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { BTN_SECONDARY } from '@/components/ui/PageCard'
import { Spinner } from '@/components/ui/Spinner'
import type { InboxThread, Message, MyApplication, User } from '@/types'

const isPhoto = (type: string) => type.startsWith('image/')
const sizeText = (bytes: number) => bytes >= 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`
const kindText = (type: string) => isPhoto(type) ? t('photo') : type === 'application/pdf' ? 'PDF' : type === 'text/plain' ? t('text file') : 'Word'

/** The photo or document sent with a message: a photo is shown, and either can be opened or saved. */
function MessageAttachment({ convId, m, mine }: { convId: string; m: Message; mine: boolean }) {
  const file = m.file!
  const photo = isPhoto(file.type)
  const [src, setSrc] = useState<string | null>(null)
  const [gone, setGone] = useState(false)
  useEffect(() => {
    if (!photo) return
    let live = true
    api.getMessageFile(convId, m.id).then(url => { if (live) { setSrc(url); setGone(!url) } }).catch(() => {})
    return () => { live = false }
  }, [convId, m.id, photo])

  const from = mine ? t('you') : m.senderName
  const alt = file.description || t('Photo from {name}, no description given: {file}', { name: from, file: file.name })
  const open = async () => {
    try {
      const url = await api.getMessageFile(convId, m.id)
      if (!url) throw new Error(t('This file is no longer available.'))
      openDataUrl(url)
    } catch (e: any) { toast(e.message, 'error') }
  }
  const save = () => api.downloadMessageFile(convId, m).catch((e: any) => toast(t(e.message), 'error'))
  const btn = `min-h-11 px-3 rounded-md border text-sm font-semibold ${mine ? 'border-white text-white hover:bg-[#155f30]' : 'border-[#1a4fa0] text-[#1a4fa0] hover:bg-blue-50'}`

  return (
    <div className="mt-2 space-y-2">
      {photo && src && <img src={src} alt={alt} className="max-h-60 max-w-full rounded-md border border-gray-300 bg-white object-contain" />}
      {photo && !src && !gone && <Spinner label={t('Loading the photo')} />}
      {photo && file.description && <p className="text-sm"><span className="font-semibold">{t('Photo description:')}</span> {file.description}</p>}
      <p className="text-sm font-semibold break-all">{file.name} <span className="font-normal">({kindText(file.type)}, {sizeText(file.size)})</span></p>
      {gone ? <p className="text-sm">{t('This file is no longer available.')}</p> : (
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={open} className={btn} aria-label={t('Open {file}', { file: file.name })}>{t('Open')}</button>
          <button type="button" onClick={save} className={btn} aria-label={t('Download {file}', { file: file.name })}>{t('Download')}</button>
        </div>
      )}
    </div>
  )
}

/** One conversation: its messages (checked for new ones every 5 seconds) and a box to reply. */
export function ThreadView({ user, thread, otherName, backLabel, onBack, applied, onOpenJob, onDeleteConversation }: {
  user: User
  thread: InboxThread
  otherName: string
  backLabel: string
  onBack: () => void
  /** Set when the applicant applied for this conversation's job. */
  applied?: MyApplication
  onOpenJob?: (jobId: string) => void
  /** Removes the conversation from this user's inbox. */
  onDeleteConversation: () => void
}) {
  const [messages, setMessages] = useState<Message[]>([])
  const [text, setText] = useState('')
  const [sending, setSending] = useState(false)
  // a photo or document to send with the next message
  const [attached, setAttached] = useState<PreparedFile | null>(null)
  const [description, setDescription] = useState('')
  const [preparing, setPreparing] = useState(false)
  const [fileError, setFileError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const attachRef = useRef<HTMLButtonElement>(null)
  // the message whose Delete was pressed, waiting for Yes or Cancel
  const [confirming, setConfirming] = useState<string | null>(null)
  const [confirmThread, setConfirmThread] = useState(false)
  const bottomRef = useRef<HTMLDivElement>(null)
  const headingRef = useStepFocus<HTMLHeadingElement>(thread.id, t('Conversation with {name} about {job}. {n} messages.', { name: otherName, job: thread.jobTitle, n: thread.count }))

  useEffect(() => {
    setOpenConversation(thread.id)
    // Mark read on opening and again whenever a poll brings something new, so a
    // message read here is not still counted as unread on the bell.
    let seen = -1
    const load = () => api.getMessagesFor(user.id, thread.id).then((ms: Message[]) => {
      setMessages(ms)
      if (ms.length === seen) return
      seen = ms.length
      api.markConversationRead(user.id, thread.id).catch(() => {})
    }).catch(() => {})
    load()
    const item = setInterval(load, 5000)
    return () => { clearInterval(item); setOpenConversation(null) }
  }, [thread.id, user.id])

  useEffect(() => { bottomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' }) }, [messages])

  const chooseFile = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setFileError(''); setPreparing(true); setAttached(null); setDescription('')
    try { setAttached(await api.prepareMessageFile(file)) }
    catch (err: any) { setFileError(err instanceof MessageFileError ? t(err.message) : err.message) }
    finally { setPreparing(false) }
  }
  // Back to the attach button once it is enabled again (it is disabled while the file is prepared)
  const wasPreparing = useRef(false)
  useEffect(() => {
    if (wasPreparing.current && !preparing) attachRef.current?.focus()
    wasPreparing.current = preparing
  }, [preparing])

  const removeFile = () => {
    setAttached(null); setDescription(''); setFileError('')
    attachRef.current?.focus()
  }

  const send = async () => {
    if ((!text.trim() && !attached) || sending || preparing) return
    setSending(true)
    try {
      const msg = await api.sendMessage(thread.id, user.id, user.name, text.trim(), attached ? { file: attached, description } : undefined)
      setMessages(m => [...m, msg])
      setText(''); setAttached(null); setDescription('')
      document.getElementById('msg-reply')?.focus()
    } catch (e: any) { toast(t('Message not sent: {reason}', { reason: e.message }), 'error') }
    finally { setSending(false) }
  }

  // Your own message: gone for everyone, leaving "This message was deleted". Theirs: gone from your view only.
  const deleteMessage = async (m: Message) => {
    try {
      if (m.senderId === user.id) {
        await api.deleteMessageForEveryone(thread.id, m.id, user.id)
        setMessages(ms => ms.map(x => (x.id === m.id ? { ...x, text: '', deleted: true } : x)))
      } else {
        await api.deleteMessagesForMe(user.id, thread.id, [m.id])
        setMessages(ms => ms.filter(x => x.id !== m.id))
      }
      setConfirming(null)
      toast('Message deleted.', 'info')
      requestAnimationFrame(() => document.getElementById('msg-reply')?.focus())
    } catch (e: any) { toast(e.message, 'error') }
  }

  return (
    <div className="flex flex-col flex-1 min-h-[28rem]">
      <div className="px-4 sm:px-6 py-4 border-b border-gray-200 flex flex-wrap items-center gap-3">
        <button type="button" onClick={onBack} className={BTN_SECONDARY}>{backLabel}</button>
        <div className="min-w-0 flex-1">
          <h2 ref={headingRef} tabIndex={-1} className="text-lg font-bold text-gray-900 focus:outline-none">{otherName}</h2>
          <p className="text-sm text-gray-700">{thread.jobTitle}{applied ? ` · ${t('You applied, status {stage}', { stage: t(applied.stage) })}` : ''}</p>
        </div>
        <button type="button" onClick={() => setConfirmThread(true)} aria-expanded={confirmThread}
          className="min-h-11 px-4 rounded-md border border-red-700 text-sm font-semibold text-red-700 hover:bg-red-50">
          {t('Delete conversation')}
        </button>
        {applied && onOpenJob && (
          <button type="button" onClick={() => onOpenJob(applied.job.id)}
            className="min-h-11 px-4 rounded-md border border-[#1a7a3c] text-sm font-semibold text-[#1a7a3c] hover:bg-green-50">
            {t('View the job you applied for')}
          </button>
        )}
      </div>

      {confirmThread && (
        <div role="alert" className="mx-4 sm:mx-6 mt-4 rounded-lg border-2 border-red-400 p-4">
          <p className="text-sm font-semibold text-gray-900">{t('Delete this conversation from your inbox?')}</p>
          <p className="text-sm text-gray-700 mt-1">{otherName} keeps their copy. If they write again, the conversation comes back.</p>
          <div className="mt-3 flex flex-wrap gap-3">
            <button type="button" onClick={onDeleteConversation} className="min-h-11 px-5 bg-red-700 hover:bg-red-800 text-white font-semibold rounded-md text-sm">{t('Yes, delete it')}</button>
            <button type="button" onClick={() => setConfirmThread(false)} className={BTN_SECONDARY}>{t('Cancel')}</button>
          </div>
        </div>
      )}

      {/* role=log announces newly arrived messages (checked every 5 seconds) */}
      <div role="log" aria-label={t('Messages with {name}', { name: otherName })} className="flex-1 px-4 sm:px-6 py-5 space-y-3 bg-[#f8f9fb]">
        {messages.length === 0 && <p className="text-center text-sm text-gray-600 mt-8">{t('No messages yet. Say hello!')}</p>}
        {messages.map(m => {
          const mine = m.senderId === user.id
          return (
            <div key={m.id} className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
              <div className="max-w-[75%] flex flex-col">
                <div className={`px-4 py-2.5 rounded-xl text-sm ${m.deleted ? 'bg-white border border-dashed border-gray-400 text-gray-700' : mine ? 'bg-[#1a7a3c] text-white' : 'bg-white border border-gray-200 text-gray-800'}`}>
                  {m.deleted
                    ? <p><span className="sr-only">{mine ? 'You' : m.senderName}: </span>{t('This message was deleted')}</p>
                    : <>
                        {(m.text || !m.file) && <p className="whitespace-pre-line"><span className="sr-only">{mine ? 'You' : m.senderName} said: </span>{m.text}</p>}
                        {m.file && !m.text && <p className="sr-only">{mine ? t('You sent a file') : t('{name} sent a file', { name: m.senderName })}</p>}
                        {m.file && <MessageAttachment convId={thread.id} m={m} mine={mine} />}
                      </>}
                  <p className={`text-[10px] mt-1 ${mine && !m.deleted ? 'text-green-100' : 'text-gray-600'}`}>
                    {fullDateTime(m.sentAt)}
                  </p>
                </div>
                {!m.deleted && (confirming === m.id ? (
                  <div role="alert" className={`mt-1 flex flex-wrap items-center gap-2 ${mine ? 'self-end' : 'self-start'}`}>
                    <span className="text-xs font-semibold text-gray-900">{mine ? 'Delete for everyone?' : 'Delete from your view?'}</span>
                    <button type="button" onClick={() => deleteMessage(m)} className="min-h-8 px-3 rounded-md bg-red-700 hover:bg-red-800 text-white text-xs font-semibold">{t('Delete')}</button>
                    <button type="button" onClick={() => setConfirming(null)} className="min-h-8 px-3 rounded-md border border-gray-500 bg-white text-xs font-semibold text-gray-800">{t('Cancel')}</button>
                  </div>
                ) : (
                  <button type="button" onClick={() => setConfirming(m.id)}
                    aria-label={mine ? t('Delete your message: {text}', { text: messagePreview(m).slice(0, 60) }) : t("Delete {name}'s message: {text}", { name: m.senderName, text: messagePreview(m).slice(0, 60) })}
                    className={`mt-0.5 min-h-6 px-1 text-xs text-gray-600 underline hover:text-red-700 ${mine ? 'self-end' : 'self-start'}`}>
                    {t('Delete')}
                  </button>
                ))}
              </div>
            </div>
          )
        })}
        <div ref={bottomRef} />
      </div>

      <div className="border-t border-gray-200 bg-white px-4 sm:px-6 py-3 space-y-3">
        {attached && (
          <div className="rounded-lg border border-gray-400 p-3 space-y-2">
            <p className="text-sm text-gray-900">
              <span className="font-semibold">{t('Sending with your message:')}</span> <span className="break-all">{attached.name}</span> ({kindText(attached.type)}, {sizeText(attached.size)})
            </p>
            {isPhoto(attached.type) && (
              <>
                <img src={attached.dataUrl} alt={t('The photo you are sending')} className="max-h-40 max-w-full rounded-md border border-gray-300 object-contain" />
                <div>
                  <label htmlFor="msg-photo-desc" className="field-label">{t('Describe the photo (optional)')}</label>
                  <p id="msg-photo-desc-help" className="text-sm text-gray-800 mb-1">{t('Say what it shows, for example "My NC II certificate". Screen readers read this to people who cannot see the photo.')}</p>
                  <input id="msg-photo-desc" className="input w-full" type="text" maxLength={500} value={description}
                    aria-describedby="msg-photo-desc-help" onChange={(e) => setDescription(e.target.value)} />
                </div>
              </>
            )}
            <button type="button" onClick={removeFile} className="min-h-11 px-4 rounded-md border border-red-700 text-sm font-semibold text-red-700 hover:bg-red-50">
              {t('Remove {file}', { file: attached.name })}
            </button>
          </div>
        )}
        <div role="status" className="text-sm text-gray-900 empty:hidden">
          {preparing ? <span className="flex items-center gap-2"><Spinner /> {t('Preparing the file…')}</span>
            : attached ? t('{file} is ready to send with your message.', { file: attached.name }) : ''}
        </div>
        <ErrorMsg id="msg-file-error" msg={fileError} />
        <div className="flex flex-wrap items-center gap-3">
          <input ref={fileRef} type="file" accept={MESSAGE_FILE_TYPES} onChange={chooseFile} tabIndex={-1} aria-hidden="true" className="hidden" />
          <button ref={attachRef} type="button" onClick={() => fileRef.current?.click()} disabled={sending || preparing}
            aria-describedby={['msg-attach-help', fileError ? 'msg-file-error' : ''].filter(Boolean).join(' ')}
            className={`${BTN_SECONDARY} disabled:opacity-50`}>
            {attached ? t('Choose another file') : t('Attach file')}
          </button>
          <span id="msg-attach-help" className="sr-only">{t('A photo, or a PDF, Word or text file up to 2 MB. It is also attached to the email {name} gets.', { name: otherName })}</span>
          <label htmlFor="msg-reply" className="sr-only">Message to {otherName}</label>
          <input id="msg-reply" className="input flex-1 min-w-[12rem]" type="text" placeholder={t('Type a message…')} value={text}
            onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); send() } }} />
          <button type="button" onClick={send} disabled={sending || preparing || (!text.trim() && !attached)}
            className="min-h-11 bg-[#1a7a3c] hover:bg-[#155f30] text-white rounded-md px-5 text-sm font-semibold transition-colors disabled:opacity-50">
            {sending ? <Spinner label={t('Sending')} /> : 'Send'}
          </button>
        </div>
      </div>
    </div>
  )
}
