import { useEffect, useRef, useState } from 'react'

// A dropdown palette: pick one preset color. The selected color is returned as
// a hex string (or '' when cleared).
export const PALETTE = [
  // very light pastels (great as row backgrounds)
  '#ffd1d1', '#ffe0c2', '#fff3c4', '#e6f5c8', '#d8f5e2',
  '#cfeafd', '#d9def7', '#ecd9fb', '#ffd9ee', '#efe7dc',
  '#f0f2f7', '#ffe8b3',
  // stronger accents
  '#ff6b6b', '#ffb454', '#5ad1b0', '#6d8bff', '#b78bff', '#8a92a6',
]

export function ColorSelect({
  value,
  onChange,
}: {
  value: string | null
  onChange: (color: string) => void
}) {
  const [open, setOpen] = useState(false)
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    function onDoc(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('mousedown', onDoc)
    return () => document.removeEventListener('mousedown', onDoc)
  }, [open])

  return (
    <div className="color-select" ref={ref}>
      <button
        type="button"
        className="color-trigger"
        onClick={() => setOpen((o) => !o)}
      >
        {value ? (
          <span className="swatch" style={{ background: value }} />
        ) : (
          <span className="swatch empty" />
        )}
        <span className="color-trigger-label">{value ?? 'pick a color'}</span>
        <span className="color-caret">▾</span>
      </button>
      {open && (
        <div className="color-menu">
          {PALETTE.map((c) => (
            <button
              type="button"
              key={c}
              className={`color-opt ${value === c ? 'sel' : ''}`}
              style={{ background: c }}
              title={c}
              onClick={() => {
                onChange(c)
                setOpen(false)
              }}
            />
          ))}
          <button
            type="button"
            className="color-clear"
            onClick={() => {
              onChange('')
              setOpen(false)
            }}
          >
            clear
          </button>
        </div>
      )}
    </div>
  )
}
