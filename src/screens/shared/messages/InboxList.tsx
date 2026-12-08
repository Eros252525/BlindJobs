import type { ReactNode } from 'react'
import { t } from '@/lib/i18n'
import { fullDateTime, stageColor } from '@/lib/format'
import type { InboxThread, MyApplication } from '@/types'
import { ApplicationRow } from './ApplicationRow'

/** A line of the inbox: a conversation, or an application that has no conversation yet. */
export type InboxRow = { kind: 'thread'; thread: InboxThread; applied?: MyApplication } | { kind: 'application'; app: MyApplication }

export const rowDate = (r: InboxRow) => (r.kind === 'thread' ? r.thread.lastAt : r.app.appliedAt)

/**
 * The rows of one folder, newest first. A conversation row has a tick box to
 * select, a pin, who it is with and how many messages, the job it is about, and
 * when it last changed; one for a job the applicant applied for also shows the
 * application's stage and a button to the job.
 */
export function InboxList({ rows, otherName, selected, onToggleSelect, onTogglePin, onOpen, onOpenJob, empty }: {
  rows: InboxRow[]
  otherName: (item: InboxThread) => string
  selected: Set<string>
  onToggleSelect: (id: string) => void
  onTogglePin: (item: InboxThread) => void
  onOpen: (item: InboxThread) => void
  onOpenJob?: (jobId: string) => void
  empty: ReactNode
}) {
  if (!rows.length) return <>{empty}</>

  return (
    <ul aria-label={t('Conversations and applications')} className="divide-y divide-gray-200">
      {rows.map(r => {
        if (r.kind === 'application') {
          return onOpenJob ? <ApplicationRow key={`app-${r.app.job.id}`} app={r.app} onOpenJob={onOpenJob} /> : null
        }
        const item = r.thread
        const name = otherName(item)
        const unread = item.unread > 0
        const spoken = [
          `${name}, ${t(item.count === 1 ? '{n} message' : '{n} messages', { n: item.count })}${unread ? `, ${t('{n} unread', { n: item.unread })}` : ''}`,
          item.jobTitle, r.applied ? t('You applied, status {stage}', { stage: t(r.applied.stage) }) : '',
          fullDateTime(item.lastAt), item.pinned ? t('Pinned') : '',
        ].filter(Boolean).join('. ')
        return (
          <li key={item.id} className={`flex items-center gap-3 px-4 sm:px-6 py-3 ${unread ? 'bg-blue-50' : 'bg-white'} hover:bg-gray-50`}>
            <input type="checkbox" checked={selected.has(item.id)} onChange={() => onToggleSelect(item.id)}
              aria-label={t('Select the conversation with {name}', { name })} className="w-5 h-5 shrink-0 accent-[#1a4fa0]" />
            <button type="button" onClick={() => onTogglePin(item)} aria-pressed={item.pinned}
              aria-label={t(item.pinned ? 'Unpin the conversation with {name}' : 'Pin the conversation with {name}', { name })}
              className={`min-h-11 px-3 shrink-0 rounded-md border text-sm font-semibold hover:bg-gray-100 ${item.pinned ? 'border-[#1a4fa0] text-[#1a4fa0]' : 'border-gray-500 text-gray-800'}`}>
              {/* the word changes, not only the colour */}
              {item.pinned ? t('Unpin') : t('Pin')}
            </button>

            {/* the row's main action: open the conversation */}
            <button type="button" onClick={() => onOpen(item)} data-speak={spoken} aria-label={spoken}
              className="flex-1 min-w-0 flex items-center gap-3 text-left min-h-12 rounded-md">
              <span className="flex-1 min-w-0">
                <span className={`block text-base text-gray-900 truncate ${unread ? 'font-bold' : 'font-medium'}`}>
                  {name} <span className="font-normal text-gray-700">({item.count})</span>
                </span>
                <span className={`block text-sm truncate ${unread ? 'font-semibold text-gray-900' : 'text-gray-700'}`}>{item.jobTitle}</span>
                {item.lastText && (
                  <span className="block text-xs text-gray-600 truncate">{item.lastFromMe ? `${t('You')}: ` : ''}{item.lastText}</span>
                )}
              </span>
              <span className="shrink-0 flex flex-col items-end gap-1">
                <span className="text-xs text-gray-600 whitespace-nowrap">{fullDateTime(item.lastAt)}</span>
                {unread && <span className="text-xs font-bold bg-[#1a4fa0] text-white rounded-full px-2 py-0.5">{item.unread} new</span>}
                {r.applied && <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${stageColor(r.applied.stage)}`}>{t('Applied')} · {t(r.applied.stage)}</span>}
              </span>
            </button>
            {r.applied && onOpenJob && (
              <button type="button" onClick={() => onOpenJob(r.applied!.job.id)} aria-label={t('View the job: {job}', { job: item.jobTitle })}
                className="hidden sm:inline-flex items-center min-h-9 px-3 rounded-md border border-[#1a7a3c] text-sm font-semibold text-[#1a7a3c] hover:bg-green-50 shrink-0">
                {t('View job')}
              </button>
            )}
          </li>
        )
      })}
    </ul>
  )
}
