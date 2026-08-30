'use strict'

const { pool } = require('../db')
const { HttpError } = require('../utils/errors')
const categoryService = require('./categoryService')

const COLS = 'id, category_id, data, tags, created_at, updated_at'

function serialize(column, value) {
  if (column === 'data') return JSON.stringify(value ?? {})
  if (column === 'tags') return JSON.stringify(value ?? [])
  return value
}

// All category ids in the subtree rooted at rootId (inclusive).
async function descendantIds(rootId) {
  const ids = [rootId]
  let frontier = [rootId]
  while (frontier.length) {
    const { rows } = await pool.query(
      'SELECT id FROM categories WHERE parent_id = ANY($1::int[])',
      [frontier],
    )
    const next = rows.map((r) => r.id).filter((id) => !ids.includes(id))
    ids.push(...next)
    frontier = next
  }
  return ids
}

async function list({ categoryId = null, descendants = false } = {}) {
  let sql = `SELECT ${COLS} FROM entries`
  const params = []
  if (categoryId != null) {
    if (descendants) {
      const ids = await descendantIds(categoryId)
      params.push(ids)
      sql += ` WHERE category_id = ANY($1::int[])`
    } else {
      params.push(categoryId)
      sql += ` WHERE category_id = $1`
    }
  }
  sql += ` ORDER BY created_at DESC`
  const { rows } = await pool.query(sql, params)
  return rows
}

async function getById(id) {
  const { rows } = await pool.query(
    `SELECT ${COLS} FROM entries WHERE id = $1`,
    [id],
  )
  return rows[0] || null
}

async function getOr404(id) {
  const entry = await getById(id)
  if (!entry) throw new HttpError(404, 'entry not found')
  return entry
}

async function create(payload = {}) {
  const categoryId = payload.category_id
  if (categoryId == null) throw new HttpError(422, 'category_id is required')
  if (!(await categoryService.getById(categoryId))) {
    throw new HttpError(400, 'category not found')
  }
  const { rows } = await pool.query(
    `INSERT INTO entries (category_id, data, tags)
     VALUES ($1, $2, $3) RETURNING ${COLS}`,
    [categoryId, serialize('data', payload.data), serialize('tags', payload.tags)],
  )
  return rows[0]
}

async function update(id, payload = {}) {
  await getOr404(id)

  if (
    Object.prototype.hasOwnProperty.call(payload, 'category_id') &&
    !(await categoryService.getById(payload.category_id))
  ) {
    throw new HttpError(400, 'category not found')
  }

  const sets = []
  const vals = []
  let i = 1
  for (const col of ['category_id', 'data', 'tags']) {
    if (Object.prototype.hasOwnProperty.call(payload, col)) {
      sets.push(`${col} = $${i++}`)
      vals.push(serialize(col, payload[col]))
    }
  }
  if (sets.length === 0) return getById(id)

  sets.push('updated_at = now()')
  vals.push(id)
  const { rows } = await pool.query(
    `UPDATE entries SET ${sets.join(', ')} WHERE id = $${i} RETURNING ${COLS}`,
    vals,
  )
  return rows[0]
}

async function remove(id) {
  await getOr404(id)
  await pool.query('DELETE FROM entries WHERE id = $1', [id])
}

module.exports = { list, getById, getOr404, create, update, remove }
