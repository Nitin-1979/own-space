// External metadata lookup for collections (books / TV / movies).
//
// The actual provider calls (Open Library, TVmaze, OMDb) now live on the
// backend at GET /api/lookup, which keeps the OMDb key server-side and returns
// results already normalized to the shape below. Movies come back with rating,
// poster and genre included.

export type ProviderKey = 'books' | 'tv' | 'movies'

export interface LookupResult {
  title: string
  subtitle?: string // author / network · genre / director · genre
  year?: string
  cover?: string
  rating?: number // normalized to a 0–5 scale
  description?: string
  id?: string
  provider?: ProviderKey
}

export const PROVIDERS: { key: ProviderKey; label: string }[] = [
  { key: 'books', label: '📚 Books (Open Library)' },
  { key: 'tv', label: '📺 TV / Web series (TVmaze)' },
  { key: 'movies', label: '🎬 Movies (OMDb)' },
]

export async function search(provider: ProviderKey, q: string): Promise<LookupResult[]> {
  const query = q.trim()
  if (!query) return []
  const res = await fetch(
    `/api/lookup?provider=${encodeURIComponent(provider)}&q=${encodeURIComponent(query)}`,
  )
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch {
      /* ignore */
    }
    throw new Error(detail)
  }
  return (await res.json()) as LookupResult[]
}
