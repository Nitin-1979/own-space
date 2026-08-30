'use strict'

const { Pool } = require('pg')
const config = require('./config')

const pool = new Pool({ connectionString: config.databaseUrl })

// Tables from the previous "fixed modules" design, now removed. Dropped on
// startup so the schema reflects the category-tree model. (Idempotent.)
const LEGACY_TABLES = [
  'thoughts',
  'spending',
  'todos',
  'plans',
  'gym_workouts',
  'gym_lifts',
  'food_logs',
  'rights_wrongs',
  'movies',
  'songs',
]

const CREATE_CATEGORIES = `
  CREATE TABLE IF NOT EXISTS categories (
    id SERIAL PRIMARY KEY,
    name VARCHAR(200) NOT NULL,
    parent_id INTEGER REFERENCES categories(id) ON DELETE CASCADE,
    icon VARCHAR(100),
    color VARCHAR(20),
    act_like VARCHAR(30),
    fields JSONB NOT NULL DEFAULT '[]',
    encrypted BOOLEAN NOT NULL DEFAULT false,
    kdf_salt VARCHAR(64),
    key_check TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )
`

const CREATE_ENTRIES = `
  CREATE TABLE IF NOT EXISTS entries (
    id SERIAL PRIMARY KEY,
    category_id INTEGER NOT NULL REFERENCES categories(id) ON DELETE CASCADE,
    data JSONB NOT NULL DEFAULT '{}',
    tags JSONB NOT NULL DEFAULT '[]',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )
`

// For pre-existing tables from earlier revisions: make sure newer columns exist.
const ENSURE_COLUMNS = [
  `ALTER TABLE categories ADD COLUMN IF NOT EXISTS icon VARCHAR(100)`,
  `ALTER TABLE categories ADD COLUMN IF NOT EXISTS act_like VARCHAR(30)`,
  `ALTER TABLE categories ADD COLUMN IF NOT EXISTS fields JSONB NOT NULL DEFAULT '[]'`,
  `ALTER TABLE categories ADD COLUMN IF NOT EXISTS encrypted BOOLEAN NOT NULL DEFAULT false`,
  `ALTER TABLE categories ADD COLUMN IF NOT EXISTS kdf_salt VARCHAR(64)`,
  `ALTER TABLE categories ADD COLUMN IF NOT EXISTS key_check TEXT`,
  `ALTER TABLE entries ADD COLUMN IF NOT EXISTS tags JSONB NOT NULL DEFAULT '[]'`,
]

async function initDb() {
  const client = await pool.connect()
  try {
    for (const t of LEGACY_TABLES) {
      await client.query(`DROP TABLE IF EXISTS "${t}" CASCADE`)
    }
    await client.query(CREATE_CATEGORIES)
    await client.query(CREATE_ENTRIES)
    await client.query(
      `CREATE INDEX IF NOT EXISTS idx_entries_category_id ON entries(category_id)`,
    )
    for (const stmt of ENSURE_COLUMNS) {
      await client.query(stmt)
    }
  } finally {
    client.release()
  }
}

module.exports = { pool, initDb }
