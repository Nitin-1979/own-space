import { useState } from 'react'

// Chip-style tag editor. Type and press Enter or comma to add; Backspace on an
// empty box removes the last tag. `suggestions` powers a datalist.
export function TagInput({
  value,
  onChange,
  suggestions = [],
}: {
  value: string[]
  onChange: (tags: string[]) => void
  suggestions?: string[]
}) {
  const [draft, setDraft] = useState('')

  function add(raw: string) {
    const t = raw.trim().toLowerCase()
    if (t && !value.includes(t)) onChange([...value, t])
    setDraft('')
  }
  function removeAt(i: number) {
    onChange(value.filter((_, idx) => idx !== i))
  }

  return (
    <div className="tag-input">
      {value.map((t, i) => (
        <span className="tag-chip" key={t}>
          {t}
          <button type="button" className="tag-x" onClick={() => removeAt(i)} aria-label={`remove ${t}`}>
            ×
          </button>
        </span>
      ))}
      <input
        list="tag-suggestions"
        value={draft}
        placeholder={value.length ? '' : 'add tags…'}
        onChange={(e) => {
          const v = e.target.value
          if (v.endsWith(',')) add(v.slice(0, -1))
          else setDraft(v)
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') {
            e.preventDefault()
            add(draft)
          } else if (e.key === 'Backspace' && !draft && value.length) {
            removeAt(value.length - 1)
          }
        }}
        onBlur={() => draft && add(draft)}
      />
      <datalist id="tag-suggestions">
        {suggestions.map((s) => (
          <option key={s} value={s} />
        ))}
      </datalist>
    </div>
  )
}
