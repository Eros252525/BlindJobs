// Conversations and messages: the inbox, reading, pinning and deleting.
import type { InboxThread, Message, MessageFileInfo } from '@/types'
import { PhotoError, shrinkPhoto } from '@/lib/image'
import { MAX_ATTACH_BYTES } from '@/lib/resume-import/read-file'
import { kvDelete, kvGet, kvList, kvSet } from './client'

// ── Files sent with messages ──────────────────────────────────────────────────
// A photo (made smaller first, like the PWD ID photo) or a PDF, Word or text document
// up to 2 MB. The server accepts only these (gateway.ts) and attaches the file to the
// email the other person gets.

const DOC_TYPES: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  txt: 'text/plain',
}
export const MESSAGE_FILE_TYPES = `image/jpeg,image/png,image/webp,.pdf,.docx,.txt,${Object.values(DOC_TYPES).join(',')}`

/** A file chosen to send, ready to save. */
export interface PreparedFile { name: string; type: string; size: number; dataUrl: string }

/** Thrown with words to show the person. */
export class MessageFileError extends Error {}

const readDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader()
  r.onload = () => resolve(String(r.result))
  r.onerror = () => reject(new MessageFileError('The file could not be read. Choose it again.'))
  r.readAsDataURL(file)
})

/** Checks the chosen file and makes it ready to send. Throws a MessageFileError in words to show. */
export async function prepareMessageFile(file: File): Promise<PreparedFile> {
  if (/^image\/(jpeg|png|webp)$/.test(file.type)) {
    try {
      const photo = await shrinkPhoto(file)
      return { name: photo.name, type: photo.type, size: photo.size, dataUrl: photo.dataUrl }
    } catch (e) { throw e instanceof PhotoError ? new MessageFileError(e.message) : e }
  }
  // Some computers give Word files no type, so the name's ending decides
  const type = DOC_TYPES[file.name.split('.').pop()?.toLowerCase() || '']
  if (!type) throw new MessageFileError('You can send a photo (JPG, PNG or WebP) or a PDF, Word (.docx) or text file.')
  if (file.size > MAX_ATTACH_BYTES) throw new MessageFileError('Files up to 2 MB can be sent. Save a smaller copy, for example as PDF without pictures.')
  const dataUrl = (await readDataUrl(file)).replace(/^data:[^;,]*;base64,/, `data:${type};base64,`)
  return { name: file.name, type, size: file.size, dataUrl }
}

const fileCache = new Map<string, Promise<string | null>>()

/** The file sent with a message, as a data URL, for the two people in the conversation; null if it is gone. */
export function getMessageFile(convId: string, messageId: string): Promise<string | null> {
  const key = `message_file:${convId}:${messageId}`
  if (!fileCache.has(key)) {
    // Only a file stored as a data URL: never load an address someone wrote into the row
    const load = kvGet(key).then(row => (typeof row?.dataUrl === 'string' && row.dataUrl.startsWith('data:') ? row.dataUrl : null))
    load.catch(() => fileCache.delete(key))
    fileCache.set(key, load)
  }
  return fileCache.get(key)!
}

/** Saves a message's file to this device, under its own name. */
export async function downloadMessageFile(convId: string, m: Message) {
  const dataUrl = await getMessageFile(convId, m.id)
  if (!dataUrl) throw new Error('This file is no longer available.')
  const url = URL.createObjectURL(await (await fetch(dataUrl)).blob())
  const a = Object.assign(document.createElement('a'), { href: url, download: m.file?.name || 'file' })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

/** How the inbox and the bell describe a message: its text, or the file sent with it. */
export const messagePreview = (m: Pick<Message, 'text' | 'deleted' | 'file'>) =>
  m.deleted ? 'This message was deleted' : m.text || (m.file ? `${m.file.type.startsWith('image/') ? 'Photo' : 'File'}: ${m.file.name}` : '')

// ── Messages ──────────────────────────────────────────────────────────────────

export async function getConversations(userId: string) {
  const [rows, legacy] = await Promise.all([kvList(`conversation_member:${userId}:`), kvGet(`conversations:user:${userId}`)])
  const ids = [...new Set<string>([...(legacy?.ids || []), ...rows.map(r => r.convId)])]
  const convs = await Promise.all(ids.map(id => kvGet(`conversation:${id}`)))
  return convs.filter(Boolean).sort((a, b) => (a.createdAt || '').localeCompare(b.createdAt || ''))
}

export async function createConversation(body: Record<string, any>) {
  const { applicantId, employerId, applicantName, employerName, jobTitle, jobId } = body
  const id = crypto.randomUUID()
  const conv = { id, applicantId, employerId, applicantName, employerName, jobTitle, jobId, createdAt: new Date().toISOString() }
  await kvSet(`conversation:${id}`, conv)
  await Promise.all([applicantId, employerId].map(userId => kvSet(`conversation_member:${userId}:${id}`, { convId: id })))
  return conv
}

export async function getMessages(convId: string) {
  const [rows, legacy] = await Promise.all([kvList(`message:${convId}:`), kvGet(`messages:${convId}`)])
  return [...(legacy?.messages || []), ...rows].sort((a, b) => (a.sentAt || '').localeCompare(b.sentAt || ''))
}

/** The messages one user sees: without the ones they deleted for themselves. */
export async function getMessagesFor(userId: string, convId: string) {
  const [msgs, hidden] = await Promise.all([getMessages(convId), kvGet(`hidden_messages:${userId}:${convId}`)])
  const gone = new Set<string>(Array.isArray(hidden?.ids) ? hidden.ids : [])
  return msgs.filter((m: any) => !gone.has(m.id))
}

/** The sender removes their own message for everyone: its text is erased and it reads "This message was deleted". */
export async function deleteMessageForEveryone(convId: string, messageId: string, userId: string) {
  const key = `message:${convId}:${messageId}`
  const msg = await kvGet(key)
  if (!msg) throw new Error('That message cannot be deleted for everyone. Delete it for yourself instead.')
  if (msg.senderId !== userId) throw new Error('Only the person who wrote a message can delete it for everyone.')
  if (msg.file) await kvDelete(`message_file:${convId}:${messageId}`).catch(() => {})
  fileCache.delete(`message_file:${convId}:${messageId}`)
  await kvSet(key, { ...msg, text: '', deleted: true, file: null })
}

/** Hides messages from this user's view only; the other person still sees them. */
export async function deleteMessagesForMe(userId: string, convId: string, messageIds: string[]) {
  const key = `hidden_messages:${userId}:${convId}`
  const hidden = await kvGet(key)
  await kvSet(key, { ids: [...new Set([...(Array.isArray(hidden?.ids) ? hidden.ids : []), ...messageIds])] })
}

/**
 * Removes conversations from this user's inbox. The other person keeps theirs,
 * and a conversation comes back if a new message arrives after it was deleted.
 */
export async function deleteConversationsForMe(userId: string, convIds: string[]) {
  const key = `deleted_conversations:${userId}`
  const row = await kvGet(key)
  const at = { ...(row?.at || {}) }
  const now = new Date().toISOString()
  convIds.forEach(id => { at[id] = now })
  await kvSet(key, { at })
  await Promise.all(convIds.map(id => markConversationRead(userId, id)))
}

/** Sends a message, with a photo or document if one is given (the file is saved first). */
export async function sendMessage(convId: string, senderId: string, senderName: string, text: string, attach?: { file: PreparedFile; description?: string }) {
  const id = crypto.randomUUID()
  let file: MessageFileInfo | null = null
  if (attach) {
    const { name, type, size, dataUrl } = attach.file
    await kvSet(`message_file:${convId}:${id}`, { name, type, size, dataUrl })
    fileCache.set(`message_file:${convId}:${id}`, Promise.resolve(dataUrl))
    file = { name, type, size, ...(attach.description?.trim() ? { description: attach.description.trim().slice(0, 500) } : {}) }
  }
  const msg: Message = { id, senderId, senderName, text, sentAt: new Date().toISOString(), ...(file ? { file } : {}) }
  await kvSet(`message:${convId}:${id}`, msg)
  return msg
}

/** Messages from the other person that arrived after the user last opened that conversation. */
export async function getUnreadMessages(userId: string) {
  const convs = await getConversations(userId)
  const perConv = await Promise.all(convs.map(async c => {
    const [msgs, lastSeen] = await Promise.all([getMessages(c.id), kvGet(`last_seen:${userId}:${c.id}`)])
    return msgs
      .filter(m => m.senderId !== userId && new Date(m.sentAt).getTime() > (lastSeen || 0))
      .map(m => ({ ...m, convId: c.id, jobTitle: c.jobTitle }))
  }))
  return perConv.flat()
}

/**
 * The user's conversations as the inbox lists them, newest activity first: the
 * number of messages, the last one, how many are unread, whether the user has
 * written in it (the Sent folder) and whether they pinned it.
 */
export async function getInbox(userId: string): Promise<InboxThread[]> {
  const [convs, pins, removed] = await Promise.all([
    getConversations(userId), kvGet(`pinned_conversations:${userId}`), kvGet(`deleted_conversations:${userId}`),
  ])
  const pinned = new Set<string>(Array.isArray(pins?.ids) ? pins.ids : [])
  const deletedAt: Record<string, string> = removed?.at || {}
  const threads = await Promise.all(convs.map(async (c: any) => {
    const [msgs, lastSeen] = await Promise.all([getMessagesFor(userId, c.id), kvGet(`last_seen:${userId}:${c.id}`)])
    const last = msgs[msgs.length - 1]
    return {
      ...c,
      count: msgs.length,
      lastAt: last?.sentAt || c.createdAt || '',
      lastText: last ? messagePreview(last) : '',
      lastFromMe: last?.senderId === userId,
      unread: msgs.filter((m: any) => m.senderId !== userId && new Date(m.sentAt).getTime() > (lastSeen || 0)).length,
      sentByMe: msgs.some((m: any) => m.senderId === userId),
      pinned: pinned.has(c.id),
    } as InboxThread
  }))
  // a deleted conversation stays gone until something new is said in it
  return threads
    .filter(t => !isDeleted(t, deletedAt))
    .sort((a, b) => b.lastAt.localeCompare(a.lastAt))
}

const isDeleted = (t: { id: string; lastAt: string }, deletedAt: Record<string, string>) =>
  !!deletedAt[t.id] && t.lastAt <= deletedAt[t.id]

/**
 * Jobs whose conversation this user deleted (and that nobody has written in
 * since). The inbox uses it so the application for that job does not reappear as
 * a "You applied for…" row the moment its conversation is deleted.
 */
export async function getDeletedConversationJobIds(userId: string): Promise<string[]> {
  const [convs, removed] = await Promise.all([getConversations(userId), kvGet(`deleted_conversations:${userId}`)])
  const deletedAt: Record<string, string> = removed?.at || {}
  const ids = Object.keys(deletedAt)
  if (!ids.length) return []
  const out: string[] = []
  await Promise.all(convs.filter((c: any) => deletedAt[c.id] && c.jobId).map(async (c: any) => {
    const msgs = await getMessagesFor(userId, c.id)
    const lastAt = msgs[msgs.length - 1]?.sentAt || c.createdAt || ''
    if (isDeleted({ id: c.id, lastAt }, deletedAt)) out.push(c.jobId)
  }))
  return out
}

/** Pins or unpins conversations for this user only. A row only its owner writes. */
export async function setConversationsPinned(userId: string, convIds: string[], pin: boolean) {
  const pins = await kvGet(`pinned_conversations:${userId}`)
  const ids = new Set<string>(Array.isArray(pins?.ids) ? pins.ids : [])
  convIds.forEach(id => (pin ? ids.add(id) : ids.delete(id)))
  await kvSet(`pinned_conversations:${userId}`, { ids: [...ids] })
}

/** Every conversation the user is in counts as read up to now. */
export async function markAllConversationsRead(userId: string) {
  const convs = await getConversations(userId)
  await Promise.all(convs.map(c => markConversationRead(userId, c.id)))
}

export async function markConversationRead(userId: string, convId: string) {
  await kvSet(`last_seen:${userId}:${convId}`, Date.now())
}
