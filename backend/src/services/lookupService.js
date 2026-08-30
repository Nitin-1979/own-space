'use strict'

// External metadata lookup (books / TV / movies). Provider API keys (OMDb) stay
// server-side and results are normalized to a single shape. Letterboxd and
// Goodreads have no usable public API, so we use free alternatives:
//   • Books      → Open Library (no key)
//   • TV/Series  → TVmaze       (no key)
//   • Movies     → OMDb         (free key via OMDB_API_KEY)
//
// For movies the OMDb search endpoint only returns title/year/poster, so we
// fetch the full record for each hit (in parallel) to add rating, genre & plot.

const config = require('../config')
const { HttpError } = require('../utils/errors')

const PROVIDERS = ['books', 'tv', 'movies']

const stripHtml = (s) => s.replace(/<[^>]*>/g, '').trim()
const to5 = (n, scale) => Math.max(0, Math.min(5, Math.round((n / scale) * 5)))
const clean = (x) => (x && x !== 'N/A' ? x : undefined)

async function getJson(url) {
  const res = await fetch(url, { headers: { 'User-Agent': 'own-space/0.2' } })
  if (!res.ok) throw new HttpError(502, `lookup provider error: ${res.status}`)
  return res.json()
}

async function searchBooks(q) {
  const url =
    `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}` +
    `&limit=15&fields=title,author_name,first_publish_year,cover_i,ratings_average`
  const body = await getJson(url)
  return (body.docs || []).map((d) => ({
    title: d.title || '',
    subtitle: (d.author_name || []).join(', ') || undefined,
    year: d.first_publish_year ? String(d.first_publish_year) : undefined,
    cover: d.cover_i
      ? `https://covers.openlibrary.org/b/id/${d.cover_i}-M.jpg`
      : undefined,
    rating:
      typeof d.ratings_average === 'number' ? to5(d.ratings_average, 5) : undefined,
    provider: 'books',
  }))
}

async function searchTv(q) {
  const body = await getJson(
    `https://api.tvmaze.com/search/shows?q=${encodeURIComponent(q)}`,
  )
  return (body || []).map(({ show }) => {
    const network = show.network?.name || show.webChannel?.name
    const genres = (show.genres || []).join(', ')
    const subtitle = [network, genres].filter(Boolean).join(' · ') || undefined
    const rating = show.rating?.average
    return {
      title: show.name || '',
      subtitle,
      year: show.premiered ? show.premiered.slice(0, 4) : undefined,
      cover: show.image?.medium,
      rating: typeof rating === 'number' ? to5(rating, 10) : undefined,
      description: show.summary ? stripHtml(show.summary) : undefined,
      provider: 'tv',
    }
  })
}

async function movieDetail(key, imdbId) {
  const m = await getJson(
    `https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}` +
      `&i=${encodeURIComponent(imdbId)}&plot=short`,
  )
  if (!m || m.Response === 'False') return {}
  const imdb = Number(m.imdbRating)
  const subtitle =
    [clean(m.Director), clean(m.Genre)].filter(Boolean).join(' · ') || undefined
  return {
    subtitle,
    description: clean(m.Plot),
    rating: Number.isNaN(imdb) ? undefined : to5(imdb, 10),
    cover: clean(m.Poster),
    year: clean(m.Year),
  }
}

async function searchMovies(q) {
  const key = config.omdbApiKey
  if (!key) {
    throw new HttpError(400, 'OMDB_API_KEY is not configured on the server.')
  }
  const body = await getJson(
    `https://www.omdbapi.com/?apikey=${encodeURIComponent(key)}&s=${encodeURIComponent(q)}`,
  )
  if (!body || body.Response === 'False') return []
  const results = (body.Search || []).slice(0, 10)
  // Fetch full details for each hit in parallel; ignore individual failures.
  const details = await Promise.all(
    results.map((m) => movieDetail(key, m.imdbID).catch(() => ({}))),
  )
  return results.map((m, idx) => {
    const d = details[idx]
    const poster = clean(m.Poster)
    return {
      title: m.Title || '',
      year: d.year || clean(m.Year),
      cover: d.cover || poster,
      rating: d.rating,
      subtitle: d.subtitle,
      description: d.description,
      id: m.imdbID,
      provider: 'movies',
    }
  })
}

async function search(provider, q) {
  if (!PROVIDERS.includes(provider)) {
    throw new HttpError(422, 'provider must be one of books, tv, movies')
  }
  const query = (q || '').trim()
  if (!query) throw new HttpError(422, 'q is required')
  if (provider === 'books') return searchBooks(query)
  if (provider === 'tv') return searchTv(query)
  return searchMovies(query)
}

module.exports = { search, PROVIDERS }
