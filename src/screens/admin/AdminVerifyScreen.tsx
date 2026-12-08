import { useEffect, useRef, useState } from 'react'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { openDataUrl } from '@/lib/image'
import { toast } from '@/lib/toast'
import { PWD_REGISTRY, STATUS_LABEL, type Verification, type VerifyStatus } from '@/lib/verification'
import { ErrorMsg } from '@/components/ui/ErrorMsg'
import { BTN_SECONDARY } from '@/components/ui/PageCard'
import { Spinner } from '@/components/ui/Spinner'
import type { User } from '@/types'

type Filter = 'pending' | 'approved' | 'rejected' | 'all'
const FILTERS: [Filter, string][] = [['pending', 'Waiting'], ['approved', 'Verified'], ['rejected', 'Not approved'], ['all', 'All']]

const BADGE: Record<VerifyStatus, string> = {
  none: 'bg-gray-100 text-gray-900 border-gray-500',
  pending: 'bg-yellow-50 text-gray-900 border-[#a16207]',
  approved: 'bg-green-50 text-green-900 border-green-700',
  rejected: 'bg-red-50 text-red-900 border-red-700',
}

/**
 * The Blind Jobs admin's page: every PWD ID photo sent for verification. The admin
 * looks at the photo (the DOH PWD Registry is an optional extra check), then approves,
 * or rejects with a reason the applicant is told. The photo is deleted on review.
 */
export function AdminVerifyScreen({ user }: { user: User }) {
  const [items, setItems] = useState<Verification[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [filter, setFilter] = useState<Filter>('pending')
  const [tick, setTick] = useState(0)
  // Reviewed since the list loaded: kept in view whatever the filter, so the card (and
  // keyboard focus on it) does not vanish the moment it leaves "Waiting"
  const [justReviewed, setJustReviewed] = useState<Set<string>>(new Set())

  useEffect(() => {
    setLoading(true)
    api.getVerificationQueue()
      .then(list => { setItems(list); setJustReviewed(new Set()); setError('') })
      .catch((e: any) => setError(`Couldn't load the requests: ${e.message}`))
      .finally(() => setLoading(false))
  }, [tick])

  const count = (f: Filter) => (f === 'all' ? items.length : items.filter(v => v.status === f).length)
  const shown = filter === 'all' ? items : items.filter(v => v.status === filter || justReviewed.has(v.request!.userId))
  const replace = (next: Verification) => {
    setJustReviewed(ids => new Set(ids).add(next.request!.userId))
    setItems(list => list.map(v => (v.request!.userId === next.request!.userId ? next : v)))
  }

  return (
    <div className="flex-1 p-4 sm:p-6 pb-24 sm:pb-24">
      <div className="flex flex-wrap items-start justify-between gap-3 mb-5 text-white">
        <div>
          <h1 className="text-2xl font-bold">PWD ID verification requests</h1>
          <p className="text-sm mt-0.5 max-w-3xl">
            Look at each photo before you approve it: it is a PWD ID, the name on it matches, it has not expired, and it looks real. Looking the number up in the DOH PWD Registry is an optional extra check. The photo is deleted once you approve or reject.
          </p>
        </div>
        <button type="button" onClick={() => setTick(n => n + 1)} disabled={loading}
          className="min-h-11 px-4 rounded-md bg-white text-[#1a4fa0] text-sm font-semibold hover:bg-blue-50 disabled:opacity-60">
          Reload the list
        </button>
      </div>

      <div role="group" aria-label="Show" className="flex flex-wrap gap-2 mb-4">
        {FILTERS.map(([f, label]) => (
          <button key={f} type="button" aria-pressed={filter === f} onClick={() => { setFilter(f); setJustReviewed(new Set()) }}
            className={`min-h-11 px-4 rounded-full border-2 text-sm font-semibold ${filter === f ? 'bg-white text-[#1a4fa0] border-white' : 'bg-transparent text-white border-white/80 hover:bg-white/10'}`}>
            {label} ({count(f)})
          </button>
        ))}
      </div>

      <div role="status" className={loading || error ? 'mb-3 bg-white rounded-xl px-4 py-3 text-sm text-gray-900 flex items-center gap-2' : 'sr-only'}>
        {loading ? <><Spinner /> Loading requests…</> : error || `${shown.length} ${shown.length === 1 ? 'request' : 'requests'} shown.`}
      </div>

      {!loading && !error && (shown.length === 0
        ? <p className="bg-white rounded-xl px-4 py-6 text-center text-gray-800">Nothing here{filter === 'pending' ? ': every request has been reviewed.' : '.'}</p>
        : (
          <ul className="space-y-4">
            {shown.map(v => <RequestCard key={v.request!.userId + v.request!.submittedAt} item={v} admin={user} onReviewed={replace} />)}
          </ul>
        ))}
    </div>
  )
}

function RequestCard({ item, admin, onReviewed }: { item: Verification; admin: User; onReviewed: (v: Verification) => void }) {
  const req = item.request!
  const base = `vr-${req.userId}`
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const headingRef = useRef<HTMLHeadingElement>(null)

  const decide = async (decision: 'approved' | 'rejected') => {
    if (decision === 'rejected' && !reason.trim()) {
      setError('Say why, so the person knows what to fix.')
      document.getElementById(`${base}-reason`)?.focus()
      return
    }
    setBusy(true); setError('')
    try {
      const next = await api.reviewVerification(admin, req, decision, reason)
      setPhoto(null); setPhotoState('gone')
      toast(decision === 'approved' ? `${req.name} is verified. They were told.` : `${req.name} was not approved. They were told why.`, 'success')
      setRejecting(false)
      onReviewed(next)
      requestAnimationFrame(() => headingRef.current?.focus())
    } catch (e: any) { setError(e.message) }
    finally { setBusy(false) }
  }

  const p = req.proof
  // Requests from before December 9, 2026 carry a typed number instead of a photo
  const facts: [string, string][] = p.pwdId
    ? [['PWD ID number', p.pwdId], ['Issued by', p.issuedBy || 'Not given'], ['Valid until', p.expires ? formatDate(p.expires) : 'No expiry date given']]
    : []
  const [photo, setPhoto] = useState<string | null>(null)
  const [photoState, setPhotoState] = useState<'loading' | 'ready' | 'gone' | 'error'>(p.photo ? 'loading' : 'gone')
  useEffect(() => {
    if (!p.photo) return
    let live = true
    api.getPwdPhoto(req.userId)
      .then(url => { if (live) { setPhoto(url); setPhotoState(url ? 'ready' : 'gone') } })
      .catch(() => { if (live) setPhotoState('error') })
    return () => { live = false }
  }, [req.userId, req.submittedAt, p.photo])

  return (
    <li>
      <article aria-labelledby={`${base}-h`} className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 id={`${base}-h`} ref={headingRef} tabIndex={-1} className="text-lg font-bold text-gray-900 focus:outline-none">
              {req.name}
            </h2>
            <p className="text-sm text-gray-700">Sent {formatDate(req.submittedAt)}</p>
          </div>
          <span className={`inline-flex items-center min-h-8 px-3 rounded-full border text-sm font-semibold ${BADGE[item.status]}`}>{STATUS_LABEL[item.status]}</span>
        </div>

        {p.photo && (
          <div className="mt-3">
            {photoState === 'loading' && <p role="status" className="text-sm text-gray-900 flex items-center gap-2"><Spinner /> Loading the photo…</p>}
            {photoState === 'error' && <p className="text-sm text-red-800">Couldn't load the photo. Reload the list to try again.</p>}
            {photoState === 'gone' && <p className="text-sm text-gray-800">The photo was deleted when this request was reviewed.</p>}
            {photoState === 'ready' && photo && (
              <div className="flex flex-wrap items-end gap-3">
                <img src={photo} alt={`PWD ID photo sent by ${req.name}`}
                  className="max-h-80 max-w-full rounded-lg border border-gray-400 bg-white object-contain" />
                <button type="button" onClick={() => openDataUrl(photo)} className={BTN_SECONDARY}>
                  Open full size<span className="sr-only"> (opens in a new tab)</span>
                </button>
              </div>
            )}
          </div>
        )}

        {facts.length > 0 && (
          <dl className="mt-3 grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-2 text-sm">
            {facts.map(([k, val]) => (
              <div key={k}><dt className="text-gray-700">{k}</dt><dd className="font-semibold text-gray-900 break-words">{val}</dd></div>
            ))}
          </dl>
        )}

        {item.review && (
          <p className="mt-3 text-sm text-gray-900">
            {item.review.decision === 'approved' ? 'Approved' : 'Rejected'} on {formatDate(item.review.reviewedAt)}{item.review.reason ? `: ${item.review.reason}` : '.'}
          </p>
        )}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <a href={PWD_REGISTRY.url} target="_blank" rel="noopener noreferrer" className={`${BTN_SECONDARY} inline-flex items-center gap-1`}>
            Open {PWD_REGISTRY.name}<span className="sr-only"> (opens in a new tab)</span> <span aria-hidden="true">↗</span>
          </a>
          {item.status !== 'approved' && !rejecting && (
            <button type="button" onClick={() => decide('approved')} disabled={busy} aria-busy={busy}
              className="btn-primary min-h-11 px-5 flex items-center gap-2 disabled:opacity-70">
              {busy ? <Spinner label="Saving" /> : 'Approve'}
            </button>
          )}
          {item.status !== 'rejected' && !rejecting && (
            <button type="button" onClick={() => { setRejecting(true); requestAnimationFrame(() => document.getElementById(`${base}-reason`)?.focus()) }}
              className={BTN_SECONDARY}>
              {item.status === 'approved' ? 'Withdraw approval…' : 'Reject…'}
            </button>
          )}
        </div>

        {rejecting && (
          <form className="mt-4 space-y-3" noValidate onSubmit={(e) => { e.preventDefault(); decide('rejected') }}>
            <div>
              <label htmlFor={`${base}-reason`} className="field-label">Why (the person is told this)</label>
              <textarea id={`${base}-reason`} className="input min-h-24" maxLength={300} value={reason} onChange={(e) => setReason(e.target.value)}
                placeholder="e.g., The photo is blurry. Take it again in good light, with the whole ID showing."
                aria-invalid={!!error} aria-describedby={error ? `${base}-error` : undefined} />
            </div>
            <div className="flex flex-wrap gap-3">
              <button type="submit" disabled={busy} aria-busy={busy} className="min-h-11 px-5 rounded-md bg-red-700 text-white text-sm font-semibold hover:bg-red-800 disabled:opacity-70">
                {item.status === 'approved' ? 'Withdraw approval' : 'Reject'}
              </button>
              <button type="button" onClick={() => { setRejecting(false); setError('') }} className={BTN_SECONDARY}>Cancel</button>
            </div>
          </form>
        )}
        <ErrorMsg id={`${base}-error`} msg={error} />
      </article>
    </li>
  )
}
