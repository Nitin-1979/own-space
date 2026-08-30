'use strict'

require('dotenv').config()

// node-postgres doesn't understand SQLAlchemy's "+driver" URL suffix
// (e.g. postgresql+psycopg://…), so strip it if present.
function normalizeDbUrl(url) {
  return url.replace(/^postgres(ql)?\+\w+:\/\//, (m) =>
    m.replace(/\+\w+/, ''),
  )
}

const corsOrigins = process.env.CORS_ORIGINS || '*'

const config = {
  port: parseInt(process.env.PORT || '8000', 10),
  databaseUrl: normalizeDbUrl(
    process.env.DATABASE_URL ||
      'postgresql://own_space:own_space@localhost:5433/own_space',
  ),
  corsOrigins,
  corsOriginList: corsOrigins
    .split(',')
    .map((o) => o.trim())
    .filter(Boolean),
  // OMDb key for the movie look-up feature; kept server-side.
  omdbApiKey: process.env.OMDB_API_KEY || '',
}

module.exports = config
