'use strict'

const { pool } = require('../db')
const { HttpError } = require('../utils/errors')

const COLS =
  'id, name, parent_id, icon, color, act_like, fields, encrypted, kdf_salt, key_check, created_at, updated_at'

// Columns a client is allowed to set/patch.
const WRITABLE = [
  'name',
  'parent_id',
  'icon',
  'color',
  'act_like',
  'fields',
  'encrypted',
  'kdf_salt',
  'key_check',
]

// pg sends JSONB as text; arrays/objects must be JSON-stringified on write.
function serialize(column, value) {
  return column === 'fields' ? JSON.stringify(value ?? []) : value
}

async function list() {
  const { rows } = await pool.query(
    `SELECT ${COLS} FROM categories ORDER BY name`,
  )
  return rows
}

async function getById(id) {
  const { rows } = await pool.query(
    `SELECT ${COLS} FROM categories WHERE id = $1`,
    [id],
  )
  return rows[0] || null
}

async function getOr404(id) {
  const cat = await getById(id)
  if (!cat) throw new HttpError(404, 'category not found')
  return cat
}

// Root categories with their children nested recursively.
async function tree() {
  const all = await list() // already ordered by name
  const byParent = new Map()
  for (const c of all) {
    const key = c.parent_id ?? 'root'
    if (!byParent.has(key)) byParent.set(key, [])
    byParent.get(key).push(c)
  }
  const build = (node) => ({
    ...node,
    children: (byParent.get(node.id) || []).map(build),
  })
  return (byParent.get('root') || []).map(build)
}

async function create(payload = {}) {
  const name = payload.name != null ? String(payload.name).trim() : ''
  if (!name) throw new HttpError(422, 'name is required')

  const parentId = payload.parent_id ?? null
  if (parentId != null && !(await getById(parentId))) {
    throw new HttpError(400, 'parent category not found')
  }

  const values = {
    name,
    parent_id: parentId,
    icon: payload.icon ?? null,
    color: payload.color ?? null,
    act_like: payload.act_like ?? null,
    fields: payload.fields ?? [],
    encrypted: payload.encrypted ?? false,
    kdf_salt: payload.kdf_salt ?? null,
    key_check: payload.key_check ?? null,
  }

  const { rows } = await pool.query(
    `INSERT INTO categories
       (name, parent_id, icon, color, act_like, fields, encrypted, kdf_salt, key_check)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
     RETURNING ${COLS}`,
    [
      values.name,
      values.parent_id,
      values.icon,
      values.color,
      values.act_like,
      serialize('fields', values.fields),
      values.encrypted,
      values.kdf_salt,
      values.key_check,
    ],
  )
  return rows[0]
}

async function update(id, payload = {}) {
  await getOr404(id)

  if (
    Object.prototype.hasOwnProperty.call(payload, 'parent_id') &&
    payload.parent_id === id
  ) {
    throw new HttpError(400, 'category cannot be its own parent')
  }
  if (
    Object.prototype.hasOwnProperty.call(payload, 'parent_id') &&
    payload.parent_id != null &&
    !(await getById(payload.parent_id))
  ) {
    throw new HttpError(400, 'parent category not found')
  }

  const sets = []
  const vals = []
  let i = 1
  for (const col of WRITABLE) {
    if (Object.prototype.hasOwnProperty.call(payload, col)) {
      sets.push(`${col} = $${i++}`)
      vals.push(serialize(col, payload[col]))
    }
  }
  if (sets.length === 0) return getById(id)

  sets.push('updated_at = now()')
  vals.push(id)
  const { rows } = await pool.query(
    `UPDATE categories SET ${sets.join(', ')} WHERE id = $${i} RETURNING ${COLS}`,
    vals,
  )
  return rows[0]
}

async function remove(id) {
  await getOr404(id)
  // Children and entries are removed by ON DELETE CASCADE.
  await pool.query('DELETE FROM categories WHERE id = $1', [id])
}

module.exports = { list, getById, getOr404, tree, create, update, remove }
