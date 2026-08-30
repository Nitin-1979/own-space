import { useEffect, useRef, useState } from 'react'
import { PROVIDERS, search, type LookupResult, type ProviderKey } from '../lookup'

export function LookupModal({
  initialProvider,
  onPick,
  onClose,
}: {
  initialProvider: ProviderKey
  onPick: (r: LookupResult) => void
  onClose: () => void
}) {
  const [provider, setProvider] = useState<ProviderKey>(initialProvider)
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<LookupResult[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const reqId = useRef(0)

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  // Auto-search (debounced) whenever the query or provider changes. A request
  // id guards against out-of-order responses from earlier keystrokes.
  useEffect(() => {
    const q = query.trim()
    if (!q) {
      setResults([])
      setError(null)
      setLoading(false)
      return
    }
    setLoading(true)
    const id = ++reqId.current
    const t = setTimeout(async () => {
      try {
        const res = await search(provider, q)
        if (reqId.current === id) {
          setResults(res)
          setError(null)
        }
      } catch (err) {
        if (reqId.current === id) {
          setError((err as Error).message)
          setResults([])
        }
      } finally {
        if (reqId.current === id) setLoading(false)
      }
    }, 400)
    return () => clearTimeout(t)
  }, [query, provider])

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <div className="modal-head">
          <h3>🔎 Look up</h3>
          <button className="icon-btn" onClick={onClose} title="Close">
            ✕
          </button>
        </div>

        <div className="lookup-controls">
          <select value={provider} onChange={(e) => setProvider(e.target.value as ProviderKey)}>
            {PROVIDERS.map((p) => (
              <option key={p.key} value={p.key}>{p.label}</option>
            ))}
          </select>
          <input
            autoFocus
            placeholder="Start typing a title…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </div>

        <p className="muted lookup-note">
          Results appear as you type. Letterboxd &amp; Goodreads don’t offer
          public APIs — using Open Library, TVmaze and OMDb instead.
        </p>

        {error && <div className="error">{error}</div>}
        {loading && <p className="muted">Searching…</p>}
        {!loading && !error && query.trim() && results.length === 0 && (
          <p className="muted">No matches.</p>
        )}

        <div className="lookup-results">
          {results.map((r, i) => (
            <button key={i} className="lookup-card" onClick={() => onPick(r)}>
              {r.cover ? (
                <img src={r.cover} alt="" className="lookup-cover" />
              ) : (
                <div className="lookup-cover empty">?</div>
              )}
              <div className="lookup-meta">
                <div className="lookup-title">{r.title}</div>
                {r.subtitle && <div className="lookup-sub">{r.subtitle}</div>}
                <div className="lookup-sub">
                  {r.year ?? ''} {r.rating != null ? `· ★ ${r.rating}` : ''}
                </div>
              </div>
            </button>
          ))}
        </div>
      </div>
    </div>
  )
}
