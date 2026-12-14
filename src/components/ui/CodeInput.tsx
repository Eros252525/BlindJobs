import { useState } from 'react'

const LENGTH = 6

// A 6-digit code from an email, drawn as one box per digit. Underneath is one ordinary
// input, so a screen reader hears a single "code" field, Backspace works as usual, and
// a pasted code or the phone's "fill in the code" suggestion fills every box at once.
// The boxes are only a picture of it (aria-hidden): the input lies over them, its text
// invisible, and its focus ring goes round the whole row. The box the next digit goes
// into is marked while the field has focus. Styles: .code-input in components.css.
export function CodeInput({ id, value, onChange, invalid = false, describedBy }: {
  id: string; value: string; onChange: (code: string) => void
  invalid?: boolean; describedBy?: string
}) {
  const [focused, setFocused] = useState(false)
  const next = Math.min(value.length, LENGTH - 1)
  // Digits are always added at the end, as the boxes show, wherever the click landed
  const toEnd = (el: HTMLInputElement) => el.setSelectionRange(el.value.length, el.value.length)

  return (
    <div className="code-input">
      <div className="code-boxes" aria-hidden="true">
        {Array.from({ length: LENGTH }, (_, i) => (
          <span key={i} className={`input code-box${focused && i === next ? ' is-next' : ''}${invalid ? ' is-invalid' : ''}`}>
            {value[i] ?? ''}
          </span>
        ))}
      </div>
      <input id={id} className="code-field" type="text" inputMode="numeric" autoComplete="one-time-code" required
        value={value} spellCheck={false}
        // a pasted "123 456" keeps all six digits: spaces and dashes go before it is cut to length
        onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, LENGTH))}
        onFocus={(e) => { setFocused(true); toEnd(e.currentTarget) }}
        onBlur={() => setFocused(false)}
        onClick={(e) => toEnd(e.currentTarget)}
        aria-invalid={invalid} aria-describedby={describedBy} />
    </div>
  )
}
