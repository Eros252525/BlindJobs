// The email box for registering: the whole address is typed, as on any other site,
// any domain, and the form checks it with emailProblem (lib/validation.ts).
export function EmailInput({ id, value, onChange, describedBy, invalid = false }: {
  id: string; value: string; onChange: (v: string) => void; describedBy?: string; invalid?: boolean
}) {
  return (
    <input id={id} className="input" type="email" inputMode="email" autoComplete="email"
      autoCapitalize="none" spellCheck={false} required placeholder="name@example.com"
      value={value} onChange={(e) => onChange(e.target.value)}
      aria-invalid={invalid} aria-describedby={describedBy} />
  )
}
