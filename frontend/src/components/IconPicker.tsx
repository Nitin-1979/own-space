import { useEffect, useRef, useState } from 'react'
import { Icon } from './Icon'

// Search + pick a symbol using the free Iconify API (no key required).
// You can also type an emoji directly into the box.
export function IconPicker({
  value,
  onChange,
}: {
  value: string | null
  onChange: (icon: string | null) => void
}) {
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<string[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => {
    if (!query.trim()) {
      setResults([])
      return
    }
    setLoading(true)
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(async () => {
      try {
        const res = await fetch(
          `https://api.iconify.design/search?query=${encodeURIComponent(query)}&limit=60`,
        )
        const body = await res.json()
        setResults(body.icons ?? [])
      } catch {
        setResults([])
      } finally {
        setLoading(false)
      }
    }, 300)
    return () => window.clearTimeout(timer.current)
  }, [query])

  return (
    <div className="icon-picker">
      <div className="icon-picker-current">
        <button
          type="button"
          className="icon-preview"
          onClick={() => setOpen((o) => !o)}
          title="Choose a symbol"
        >
          <Icon name={value} size={26} />
        </button>
        <input
          placeholder="type an emoji, or search icons…"
          value={query}
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            const v = e.target.value
            setQuery(v)
            // A single emoji / short non-search string can be used directly.
            if (v && [...v].length <= 2 && !/[a-z]{3,}/i.test(v)) onChange(v)
          }}
        />
        {value && (
          <button type="button" className="link" onClick={() => onChange(null)}>
            clear
          </button>
        )}
      </div>

      {open && (query.trim() || results.length > 0) && (
        <div className="icon-grid">
          {loading && <span className="muted">searching…</span>}
          {!loading && results.length === 0 && query.trim() && (
            <span className="muted">no icons — or just type an emoji</span>
          )}
          {results.map((id) => (
            <button
              type="button"
              key={id}
              className={`icon-cell ${value === id ? 'sel' : ''}`}
              title={id}
              onClick={() => {
                onChange(id)
                setOpen(false)
              }}
            >
              <Icon name={id} size={22} />
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
