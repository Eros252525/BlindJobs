// Arrow-key navigation: the arrow keys move focus to the nearest item in that direction,
// and the built-in reader (screen-reader.ts) says what it is, through its focus handler.
// Up from the page reaches the menu bar; inside an open dialog the arrows stay in it.
// Tab and Shift+Tab work as usual alongside it.
//
// Arrows keep their own job where they have one: moving the caret in a text field (they
// leave it only at the edge), changing a dropdown's choice, choosing a radio button, and
// lists that handle their own arrows (they mark the key as handled first).
//
// Taken out on October 20, 2026 and brought back on December 9, 2026 at the team's
// request: with the reader on, people move through the page item by item with it.
import { useEffect } from 'react'
import { speak } from './screen-reader'

// Works for both normal and fixed/sticky elements
function isVisible(el: HTMLElement): boolean {
  const r = el.getBoundingClientRect()
  if (r.width === 0 || r.height === 0) return false
  const style = getComputedStyle(el)
  if (style.visibility === 'hidden' || style.display === 'none' || style.opacity === '0') return false
  return true
}

const FOCUSABLE_SEL =
  'a[href]:not([tabindex="-1"]),' +
  'button:not([disabled]):not([tabindex="-1"]),' +
  'input:not([disabled]):not([tabindex="-1"]):not([type="hidden"]),' +
  'select:not([disabled]):not([tabindex="-1"]),' +
  'textarea:not([disabled]):not([tabindex="-1"]),' +
  'summary:not([tabindex="-1"]),' +
  '[tabindex]:not([tabindex="-1"]):not([disabled])'

// While a modal is open, arrows stay inside it instead of wandering behind it
function navScope(): ParentNode {
  const modals = document.querySelectorAll<HTMLElement>('[aria-modal="true"]')
  return modals.length ? modals[modals.length - 1] : document
}

// The accessibility bar (screen reader / language / display) has its own shortcut
// (F2), so arrow navigation skips it; Tab and the mouse still reach it.
function isA11yBarEl(el: HTMLElement): boolean {
  return !!el.closest('[data-a11y-bar]')
}

// Every visible focusable element, in DOM (reading) order
function getAllFocusable(): HTMLElement[] {
  return Array.from(navScope().querySelectorAll<HTMLElement>(FOCUSABLE_SEL))
    .filter(el => isVisible(el) && !isA11yBarEl(el))
}

function moveTo(el: HTMLElement | null) {
  if (!el) return
  // The reader's focus handler speaks the item (and a radio group's question)
  el.focus({ preventScroll: true })
  // 'nearest' is a no-op when already fully visible, and also reveals elements
  // clipped inside inner scroll areas (lists, panels). The sticky navbar is
  // accounted for by `scroll-padding-top` on <html>.
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'nearest' })
}

type Dir = 'up' | 'down' | 'left' | 'right'

// Whether an arrow key should leave a text field rather than move its caret:
// only once the caret is already at the edge in that direction.
function caretAtEdge(el: HTMLInputElement | HTMLTextAreaElement, dir: Dir): boolean {
  if (el.readOnly) return true
  let start: number | null, end: number | null
  try { start = el.selectionStart; end = el.selectionEnd } catch { return true }
  // Types like email/number expose no caret position — treat as always at the edge
  if (start == null || end == null) return true
  if (start !== end) return false
  const v = el.value
  if (dir === 'left') return start === 0
  if (dir === 'right') return start === v.length
  if (dir === 'up') return !v.slice(0, start).includes('\n')
  return !v.slice(start).includes('\n')
}

// Spatial scoring: strict "beam" prioritization.
// Elements almost perfectly aligned on the primary axis beat distant but
// slightly-off-axis elements. Uses a "sector" check: reject anything whose
// perpendicular offset is more than 3× the primary-axis distance — keeps
// navigation feeling like moving in a straight line.
function spatialFind(active: HTMLElement, dir: Dir, candidates: HTMLElement[], strict = true): HTMLElement | null {
  const ar = active.getBoundingClientRect()
  const ax = ar.left + ar.width / 2
  const ay = ar.top + ar.height / 2
  let best: { el: HTMLElement; score: number } | null = null

  for (const el of candidates) {
    if (el === active) continue
    const r = el.getBoundingClientRect()
    const dx = r.left + r.width / 2 - ax
    const dy = r.top + r.height / 2 - ay
    const inDir = (dir === 'up' && dy < -2) || (dir === 'down' && dy > 2) || (dir === 'left' && dx < -2) || (dir === 'right' && dx > 2)
    if (!inDir) continue
    const primary = (dir === 'up' || dir === 'down') ? Math.abs(dy) : Math.abs(dx)
    const perp = (dir === 'up' || dir === 'down') ? Math.abs(dx) : Math.abs(dy)
    // Sector gate: discard elements that are mostly sideways
    if (strict && perp > primary * 3) continue
    // Score: primary distance + heavy penalty for perpendicular drift
    const score = primary + perp * 5
    if (!best || score < best.score) best = { el, score }
  }
  return best?.el ?? null
}

// Never a dead end: straight-line match first, then anything in that direction,
// then the next/previous element in reading order (wrapping around). Walking
// reading order alone visits every element, so everything stays reachable.
function findNext(active: HTMLElement, dir: Dir, all: HTMLElement[]): HTMLElement | null {
  const hit = spatialFind(active, dir, all) ?? spatialFind(active, dir, all, false)
  if (hit) return hit
  if (!all.length) return null
  const i = all.indexOf(active)
  const forward = dir === 'down' || dir === 'right'
  if (i === -1) return forward ? all[0] : all[all.length - 1]
  return all[(i + (forward ? 1 : -1) + all.length) % all.length]
}

// ── key-repeat throttle ───────────────────────────────────────────────────────

let lastNavAt = 0
const NAV_THROTTLE_MS = 120 // min ms between arrow-key moves

const DIRS: Record<string, Dir> = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' }

// ── hook ─────────────────────────────────────────────────────────────────────

export function useArrowNavigation() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const dir = DIRS[e.key]
      if (!dir || e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
      const active = document.activeElement as HTMLElement | null
      if (!active) return
      const tag = active.tagName
      const inputType = (active as HTMLInputElement).type?.toLowerCase()

      // Radio buttons: the browser moves through the group itself (focus follows, so
      // the reader speaks the new choice)
      if (tag === 'INPUT' && inputType === 'radio') return
      // A range slider moves with the arrows
      if (tag === 'INPUT' && inputType === 'range') return

      // Dropdown: Up/Down change the choice, and it is spoken; at the first/last
      // choice they leave the dropdown instead. Left/Right move between items.
      if (tag === 'SELECT' && (dir === 'up' || dir === 'down')) {
        const sel = active as HTMLSelectElement
        const atEdge = dir === 'up' ? sel.selectedIndex <= 0 : sel.selectedIndex >= sel.options.length - 1
        if (!atEdge) {
          setTimeout(() => speak(sel.options[sel.selectedIndex]?.text || ''), 50)
          return
        }
      }

      // Text fields: arrows move the caret until it reaches the edge, then the next
      // press leaves the field
      const textInput = tag === 'INPUT' && !['button', 'submit', 'reset', 'checkbox', 'file', 'image', 'color'].includes(inputType)
      if (tag === 'TEXTAREA' || (textInput && (dir === 'left' || dir === 'right'))) {
        if (!caretAtEdge(active as HTMLInputElement | HTMLTextAreaElement, dir)) return
      }

      // Throttle key-repeat
      const now = Date.now()
      if (now - lastNavAt < NAV_THROTTLE_MS) { e.preventDefault(); return }
      lastNavAt = now

      const all = getAllFocusable()

      // Body / invisible / outside an open modal — jump to the first item of the page
      const scope = navScope()
      if (active === document.body || !isVisible(active) || (scope !== document && !(scope as HTMLElement).contains(active))) {
        e.preventDefault()
        moveTo(all.find(el => !el.closest('[data-nav-zone="navbar"]')) || all[0] || null)
        return
      }

      e.preventDefault()

      // Menu bar: a fixed, predictable path instead of spatial guessing.
      // Left/Right step through the bar in reading order (logo, links, bell, account),
      // Up from the page lands on the current page's link, Down returns to the page.
      const navbar = document.querySelector<HTMLElement>('[data-nav-zone="navbar"]')
      if (navbar && scope === document) {
        const inBar = (el: HTMLElement) => navbar.contains(el)
        const barItems = all.filter(inBar)
        if (inBar(active)) {
          if (dir === 'left' || dir === 'right') {
            const i = barItems.indexOf(active)
            // at either end, stay put and repeat where we are
            const next = barItems[i + (dir === 'right' ? 1 : -1)] ?? active
            if (next === active) speak(active.getAttribute('aria-label') || active.textContent?.trim() || '')
            else moveTo(next)
            return
          }
          if (dir === 'down') {
            const content = all.filter(el => !inBar(el))
            moveTo(spatialFind(active, 'down', content) ?? spatialFind(active, 'down', content, false) ?? content[0] ?? null)
            return
          }
          // Up: the bar is the top of the page, so stay and repeat where we are
          speak(active.getAttribute('aria-label') || active.textContent?.trim() || '')
          return
        } else if (dir === 'up') {
          const target = findNext(active, dir, all)
          if (target && inBar(target)) {
            // on phones the links are behind the menu button, so fall back to the spatial pick
            moveTo(barItems.find(el => el.getAttribute('aria-current') === 'page') ?? target)
            return
          }
          moveTo(target)
          return
        }
      }

      moveTo(findNext(active, dir, all))
    }

    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])
}
