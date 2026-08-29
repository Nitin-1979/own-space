import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import {
  categoriesApi,
  entriesApi,
  lockableKeys,
  type Category,
  type Entry,
  type FieldDef,
} from '../api'
import { firstOfType, getPreset, titleFieldOf, viewOf } from '../actLike'
import { decrypt, deriveKey, encrypt, generateSalt, makeKeyCheck } from '../crypto'
import { reprocessEntries } from '../lock'
import { useKeyVault } from '../components/KeyVault'
import { CategoryForm } from '../components/CategoryForm'
import { Icon } from '../components/Icon'
import { StarRating } from '../components/StarRating'
import { TagInput } from '../components/TagInput'

function emptyForm(fields: FieldDef[]): Record<string, any> {
  const f: Record<string, any> = {}
  for (const fd of fields) f[fd.key] = fd.type === 'checkbox' ? false : ''
  return f
}

function coerce(field: FieldDef, value: any) {
  if (field.type === 'checkbox') return !!value
  if (value === '' || value === null || value === undefined) return null
  if (field.type === 'number' || field.type === 'rating') return Number(value)
  return value
}

function displayValue(v: any): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? '✓' : '✗'
  return String(v)
}

export default function CategoryPage() {
  const { id } = useParams()
  const categoryId = Number(id)
  const navigate = useNavigate()
  const vault = useKeyVault()

  const [allCats, setAllCats] = useState<Category[]>([])
  const [allEntries, setAllEntries] = useState<Entry[]>([])
  const [form, setForm] = useState<Record<string, any>>({})
  const [formTags, setFormTags] = useState<string[]>([])
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [editingEntryId, setEditingEntryId] = useState<number | null>(null)
  const [rowMeta, setRowMeta] = useState<Record<number, { locked: boolean; dec: Record<string, string> }>>({})
  const [mode, setMode] = useState<'view' | 'editCat' | 'addSub'>('view')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  const catById = useMemo(() => new Map(allCats.map((c) => [c.id, c])), [allCats])
  const cat = catById.get(categoryId)
  const children = useMemo(
    () => allCats.filter((c) => c.parent_id === categoryId),
    [allCats, categoryId],
  )
  const lockKeys = useMemo(() => (cat ? lockableKeys(cat.fields) : []), [cat])
  const allTags = useMemo(() => {
    const s = new Set<string>()
    for (const e of allEntries) for (const t of e.tags ?? []) s.add(t)
    return [...s].sort()
  }, [allEntries])
  const entries = useMemo(
    () => (activeTag ? allEntries.filter((e) => (e.tags ?? []).includes(activeTag)) : allEntries),
    [allEntries, activeTag],
  )
  const ratingKey = useMemo(
    () => (cat && viewOf(cat) === 'collection' ? firstOfType(cat.fields, 'number')?.key : undefined),
    [cat],
  )
  const unlocked = cat?.encrypted ? vault.isUnlocked(cat.id) : true

  const breadcrumb = useMemo(() => {
    const chain: Category[] = []
    let c = cat
    while (c) {
      chain.unshift(c)
      c = c.parent_id ? catById.get(c.parent_id) : undefined
    }
    return chain
  }, [cat, catById])

  const loadCats = useCallback(async () => {
    setAllCats(await categoriesApi.list())
  }, [])

  const loadEntries = useCallback(async () => {
    setLoading(true)
    try {
      setAllEntries(await entriesApi.list(categoryId))
      setError(null)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setLoading(false)
    }
  }, [categoryId])

  useEffect(() => {
    setMode('view')
    setEditingEntryId(null)
    loadCats()
    loadEntries()
  }, [categoryId, loadCats, loadEntries])

  useEffect(() => {
    if (cat) setForm(emptyForm(cat.fields))
  }, [cat?.id, cat?.fields])

  // Decrypt / mark locked for display.
  useEffect(() => {
    let cancelled = false
    async function run() {
      if (!cat?.encrypted) {
        setRowMeta({})
        return
      }
      const key = vault.getKey(cat.id)
      const meta: Record<number, { locked: boolean; dec: Record<string, string> }> = {}
      for (const e of entries) {
        if (!key) {
          meta[e.id] = { locked: true, dec: {} }
          continue
        }
        const dec: Record<string, string> = {}
        for (const k of lockKeys) {
          const v = e.data[k]
          if (typeof v === 'string' && v) {
            try {
              dec[k] = await decrypt(v, key)
            } catch {
              dec[k] = '⚠️ cannot decrypt'
            }
          }
        }
        meta[e.id] = { locked: false, dec }
      }
      if (!cancelled) setRowMeta(meta)
    }
    run()
    return () => {
      cancelled = true
    }
  }, [entries, cat?.id, cat?.encrypted, vault.version, lockKeys])

  async function ensureUnlocked(): Promise<CryptoKey | null> {
    if (!cat?.encrypted) return null
    const existing = vault.getKey(cat.id)
    if (existing) return existing
    const pw = prompt(`"${cat.name}" is password-protected. Enter its password:`)
    if (!pw) return null
    const ok = await vault.unlock(cat, pw)
    if (!ok) {
      setError('Wrong password.')
      return null
    }
    return vault.getKey(cat.id) ?? null
  }

  function setField(key: string, value: any) {
    setForm((f) => ({ ...f, [key]: value }))
  }

  async function submitEntry(e: React.FormEvent) {
    e.preventDefault()
    if (!cat) return
    let key: CryptoKey | null = null
    if (cat.encrypted) {
      key = await ensureUnlocked()
      if (!key) return
    }
    const data: Record<string, any> = {}
    for (const field of cat.fields) {
      let value = coerce(field, form[field.key])
      if (key && lockKeys.includes(field.key) && typeof value === 'string' && value) {
        value = await encrypt(value, key)
      }
      data[field.key] = value
    }
    try {
      if (editingEntryId != null) await entriesApi.update(editingEntryId, { data, tags: formTags })
      else await entriesApi.create(cat.id, data, formTags)
      setForm(emptyForm(cat.fields))
      setFormTags([])
      setEditingEntryId(null)
      setError(null)
      await loadEntries()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function startEdit(entry: Entry) {
    if (!cat) return
    let key: CryptoKey | null = null
    if (cat.encrypted) {
      key = await ensureUnlocked()
      if (!key) return
    }
    const f: Record<string, any> = {}
    for (const field of cat.fields) {
      let v = entry.data[field.key]
      if (key && lockKeys.includes(field.key) && typeof v === 'string' && v) {
        try {
          v = await decrypt(v, key)
        } catch {
          /* keep */
        }
      }
      f[field.key] = v ?? (field.type === 'checkbox' ? false : '')
    }
    setForm(f)
    setFormTags(entry.tags ?? [])
    setEditingEntryId(entry.id)
    window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  async function removeEntry(entryId: number) {
    if (!confirm('Delete this entry?')) return
    await entriesApi.remove(entryId)
    await loadEntries()
  }

  // Inline toggle of a checkbox field (used by the Todo view).
  async function toggleField(entry: Entry, key: string) {
    await entriesApi.update(entry.id, { data: { ...entry.data, [key]: !entry.data[key] } })
    await loadEntries()
  }

  async function unlock() {
    if (!cat) return
    const pw = prompt(`Enter the password for "${cat.name}"`)
    if (!pw) return
    const ok = await vault.unlock(cat, pw)
    if (!ok) setError('Wrong password.')
    else setError(null)
  }

  async function protectExisting() {
    if (!cat) return
    const pw = prompt(
      `Set a password for "${cat.name}".\n\nWARNING: if you forget it, entries here can't be recovered.`,
    )
    if (!pw) return
    try {
      const salt = generateSalt()
      const key = await deriveKey(pw, salt)
      const keyCheck = await makeKeyCheck(key)
      await reprocessEntries({ ...cat, kdf_salt: salt }, key, 'lock')
      const updated = await categoriesApi.update(cat.id, {
        encrypted: true,
        kdf_salt: salt,
        key_check: keyCheck,
      })
      await vault.unlock(updated, pw)
      await loadCats()
      await loadEntries()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function removeProtection() {
    if (!cat) return
    let key = vault.getKey(cat.id)
    if (!key) {
      const pw = prompt(`Enter the password for "${cat.name}" to remove protection`)
      if (!pw) return
      const ok = await vault.unlock(cat, pw)
      if (!ok) {
        setError('Wrong password.')
        return
      }
      key = vault.getKey(cat.id)!
    }
    if (!confirm(`Remove password from "${cat.name}"? Entries become readable without it.`)) return
    try {
      await reprocessEntries(cat, key, 'unlock')
      await categoriesApi.update(cat.id, { encrypted: false, kdf_salt: null, key_check: null })
      vault.lock(cat.id)
      await loadCats()
      await loadEntries()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function deleteCategory() {
    if (!cat) return
    if (
      !confirm(
        `Delete "${cat.name}"? All its sub-categories and entries will be permanently deleted.`,
      )
    )
      return
    await categoriesApi.remove(cat.id)
    navigate(cat.parent_id ? `/c/${cat.parent_id}` : '/')
  }

  if (!cat) {
    return (
      <div>
        <p className="muted">{loading ? 'Loading…' : 'Category not found.'}</p>
        <Link to="/" className="link">
          ← Home
        </Link>
      </div>
    )
  }

  function cell(entry: Entry, field: FieldDef): React.ReactNode {
    if (field.type === 'rating') {
      const raw = entry.data[field.key]
      if (raw == null || raw === '') return '—'
      const n = Math.max(0, Math.min(5, Math.round(Number(raw) || 0)))
      return <span className="coll-rating">{'★'.repeat(n) + '☆'.repeat(5 - n)}</span>
    }
    if (field.type === 'color') {
      const raw = entry.data[field.key]
      if (!raw) return '—'
      return (
        <span className="color-cell">
          <span className="swatch" style={{ background: String(raw) }} />
          {String(raw)}
        </span>
      )
    }
    if (lockKeys.includes(field.key)) {
      const meta = rowMeta[entry.id]
      if (meta?.locked) return <span className="locked-cell">🔒 locked</span>
      if (meta && field.key in meta.dec) return displayValue(meta.dec[field.key])
    }
    return displayValue(entry.data[field.key])
  }

  function entryActions(entry: Entry) {
    return (
      <span className="row-actions">
        <button className="link" onClick={() => startEdit(entry)}>
          Edit
        </button>
        <button className="link danger" onClick={() => removeEntry(entry.id)}>
          Delete
        </button>
      </span>
    )
  }

  function renderTags(entry: Entry) {
    if (!entry.tags?.length) return null
    return (
      <span className="entry-tags">
        {entry.tags.map((t) => (
          <button
            key={t}
            type="button"
            className={`tag-chip mini ${activeTag === t ? 'on' : ''}`}
            onClick={() => setActiveTag(activeTag === t ? null : t)}
          >
            #{t}
          </button>
        ))}
      </span>
    )
  }

  function renderTable() {
    return (
      <div className="card">
        <table>
          <thead>
            <tr>
              {cat!.fields.map((f) => (
                <th key={f.key}>{f.label}</th>
              ))}
              <th>Tags</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {entries.map((entry) => (
              <tr key={entry.id}>
                {cat!.fields.map((f) => (
                  <td key={f.key}>{cell(entry, f)}</td>
                ))}
                <td>{renderTags(entry)}</td>
                <td className="row-actions">{entryActions(entry)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    )
  }

  function renderTodo() {
    const doneField = firstOfType(cat!.fields, 'checkbox')
    const titleField = titleFieldOf(cat!.fields)
    const metaFields = cat!.fields.filter((f) => f !== doneField && f !== titleField)
    const sorted = [...entries].sort(
      (a, b) =>
        Number(!!(doneField && a.data[doneField.key])) -
        Number(!!(doneField && b.data[doneField.key])),
    )
    return (
      <div className="card todo-list">
        {sorted.map((entry) => {
          const done = doneField ? !!entry.data[doneField.key] : false
          return (
            <div key={entry.id} className={`todo-item ${done ? 'done' : ''}`}>
              {doneField && (
                <input
                  type="checkbox"
                  checked={done}
                  onChange={() => toggleField(entry, doneField.key)}
                />
              )}
              <span className="todo-title">
                {titleField ? cell(entry, titleField) : `entry #${entry.id}`}
              </span>
              <span className="todo-meta">
                {metaFields.map((f) => {
                  const v = cell(entry, f)
                  if (v === '—') return null
                  return (
                    <span key={f.key} className="todo-chip">
                      {f.label}: {v}
                    </span>
                  )
                })}
              </span>
              {renderTags(entry)}
              {entryActions(entry)}
            </div>
          )
        })}
      </div>
    )
  }

  function renderTracker() {
    const valueField = firstOfType(cat!.fields, 'number')
    const dateField = firstOfType(cat!.fields, 'date')
    if (!valueField) return renderTable()
    const points = entries
      .map((e) => ({
        id: e.id,
        v: Number(e.data[valueField.key]),
        d: dateField ? e.data[dateField.key] : null,
      }))
      .filter((p) => !Number.isNaN(p.v))
    const chartData = [...points]
      .sort((a, b) =>
        dateField ? String(a.d ?? '').localeCompare(String(b.d ?? '')) : a.id - b.id,
      )
      .map((p) => ({ name: dateField ? String(p.d ?? '') : `#${p.id}`, value: p.v }))
    const vals = points.map((p) => p.v)
    const total = vals.reduce((s, v) => s + v, 0)
    const stats = {
      latest: chartData.length ? chartData[chartData.length - 1].value : 0,
      total,
      avg: vals.length ? +(total / vals.length).toFixed(2) : 0,
      min: vals.length ? Math.min(...vals) : 0,
      max: vals.length ? Math.max(...vals) : 0,
    }
    return (
      <>
        <div className="stat-row">
          <div className="stat">
            <div className="stat-num">{stats.latest}</div>
            <div className="stat-lbl">Latest</div>
          </div>
          <div className="stat">
            <div className="stat-num">{stats.total}</div>
            <div className="stat-lbl">Total</div>
          </div>
          <div className="stat">
            <div className="stat-num">{stats.avg}</div>
            <div className="stat-lbl">Average</div>
          </div>
          <div className="stat">
            <div className="stat-num">{stats.min}</div>
            <div className="stat-lbl">Min</div>
          </div>
          <div className="stat">
            <div className="stat-num">{stats.max}</div>
            <div className="stat-lbl">Max</div>
          </div>
        </div>
        <div className="card">
          <h3>{valueField.label} over time</h3>
          <div style={{ width: '100%', height: 260 }}>
            <ResponsiveContainer>
              <LineChart data={chartData} margin={{ top: 10, right: 20, bottom: 30, left: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#2a2f3a" />
                <XAxis dataKey="name" stroke="#8a92a6" angle={-25} textAnchor="end" height={50} interval={0} />
                <YAxis stroke="#8a92a6" />
                <Tooltip contentStyle={{ background: '#171a23', border: '1px solid #2a2f3a' }} />
                <Line type="monotone" dataKey="value" name={valueField.label} stroke="#6d8bff" strokeWidth={2} dot={{ r: 3 }} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        {renderTable()}
      </>
    )
  }

  function renderJournal() {
    const titleField = titleFieldOf(cat!.fields)
    const bodyField = firstOfType(cat!.fields, 'textarea')
    const dateField = firstOfType(cat!.fields, 'date')
    return (
      <div className="journal">
        {entries.map((entry) => (
          <div className="card journal-card" key={entry.id}>
            <div className="journal-head">
              <span className="journal-date">
                {dateField && entry.data[dateField.key]
                  ? displayValue(entry.data[dateField.key])
                  : new Date(entry.created_at).toLocaleDateString()}
              </span>
              {titleField && <b className="journal-title">{cell(entry, titleField)}</b>}
              {entryActions(entry)}
            </div>
            {bodyField && <div className="journal-body">{cell(entry, bodyField)}</div>}
            {renderTags(entry)}
          </div>
        ))}
      </div>
    )
  }

  function renderCollection() {
    const titleField = titleFieldOf(cat!.fields)
    const statusField = firstOfType(cat!.fields, 'select')
    const ratingField = firstOfType(cat!.fields, 'rating') ?? firstOfType(cat!.fields, 'number')
    const subField = cat!.fields.find((f) => f.type === 'text' && f !== titleField)
    const noteField = firstOfType(cat!.fields, 'textarea')
    const statuses = statusField?.options ?? []
    const shown =
      statusField && statusFilter !== 'all'
        ? entries.filter((e) => e.data[statusField.key] === statusFilter)
        : entries
    return (
      <>
        {statuses.length > 0 && (
          <div className="chips">
            <button
              className={`chip ${statusFilter === 'all' ? 'on' : ''}`}
              onClick={() => setStatusFilter('all')}
            >
              All
            </button>
            {statuses.map((s) => (
              <button
                key={s}
                className={`chip ${statusFilter === s ? 'on' : ''}`}
                onClick={() => setStatusFilter(s)}
              >
                {s}
              </button>
            ))}
          </div>
        )}
        <div className="grid coll-grid">
          {shown.map((entry) => (
            <div key={entry.id} className="card coll-card">
              <div className="coll-top">
                <b>{titleField ? cell(entry, titleField) : `#${entry.id}`}</b>
                {statusField && entry.data[statusField.key] && (
                  <span className="pill">{displayValue(entry.data[statusField.key])}</span>
                )}
              </div>
              {subField && entry.data[subField.key] && (
                <div className="coll-sub">{cell(entry, subField)}</div>
              )}
              {ratingField && entry.data[ratingField.key] != null && entry.data[ratingField.key] !== '' && (
                <div className="coll-rating">
                  {(() => {
                    const n = Math.max(0, Math.min(5, Math.round(Number(entry.data[ratingField.key]) || 0)))
                    return '★'.repeat(n) + '☆'.repeat(5 - n)
                  })()}
                </div>
              )}
              {noteField && <div className="coll-note">{cell(entry, noteField)}</div>}
              {renderTags(entry)}
              <div className="coll-actions">{entryActions(entry)}</div>
            </div>
          ))}
        </div>
      </>
    )
  }

  function renderLedger() {
    const amountField = firstOfType(cat!.fields, 'number')
    const dateField = firstOfType(cat!.fields, 'date')
    const typeField = cat!.fields.find(
      (f) => f.type === 'select' && f.options.some((o) => /income|expense/i.test(o)),
    )
    if (!amountField) return renderTable()
    const signed = (e: Entry) => {
      const amt = Number(e.data[amountField.key])
      if (Number.isNaN(amt)) return 0
      if (typeField && /expense/i.test(String(e.data[typeField.key]))) return -Math.abs(amt)
      if (typeField && /income/i.test(String(e.data[typeField.key]))) return Math.abs(amt)
      return amt
    }
    let income = 0
    let expense = 0
    const byMonth: Record<string, number> = {}
    const nowMonth = new Date().toISOString().slice(0, 7)
    let thisMonth = 0
    for (const e of entries) {
      const s = signed(e)
      if (s >= 0) income += s
      else expense += -s
      const m = dateField && e.data[dateField.key] ? String(e.data[dateField.key]).slice(0, 7) : '—'
      byMonth[m] = (byMonth[m] ?? 0) + s
      if (m === nowMonth) thisMonth += s
    }
    const net = income - expense
    // running balance in chronological order (oldest → newest)
    const chrono = [...entries].sort((a, b) => {
      const da = dateField ? String(a.data[dateField.key] ?? '') : ''
      const db = dateField ? String(b.data[dateField.key] ?? '') : ''
      return da.localeCompare(db) || a.id - b.id
    })
    let run = 0
    const balAfter: Record<number, number> = {}
    for (const e of chrono) {
      run += signed(e)
      balAfter[e.id] = +run.toFixed(2)
    }
    const ledgerRows = [...chrono].reverse()
    const chartData = Object.entries(byMonth)
      .filter(([m]) => m !== '—')
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([name, value]) => ({ name, value: +value.toFixed(2) }))
    return (
      <>
        <div className="stat-row">
          <div className="stat">
            <div className="stat-num">{+net.toFixed(2)}</div>
            <div className="stat-lbl">Net</div>
          </div>
          {typeField && (
            <>
              <div className="stat">
                <div className="stat-num">{+income.toFixed(2)}</div>
                <div className="stat-lbl">Income</div>
              </div>
              <div className="stat">
                <div className="stat-num">{+expense.toFixed(2)}</div>
                <div className="stat-lbl">Expense</div>
              </div>
            </>
          )}
          <div className="stat">
            <div className="stat-num">{+thisMonth.toFixed(2)}</div>
            <div className="stat-lbl">This month</div>
          </div>
          <div className="stat">
            <div className="stat-num">{entries.length}</div>
            <div className="stat-lbl">Entries</div>
          </div>
        </div>
        {chartData.length > 0 && (
          <div className="card">
            <h3>By month</h3>
            <div style={{ width: '100%', height: 240 }}>
              <ResponsiveContainer>
                <BarChart data={chartData} margin={{ top: 10, right: 20, bottom: 30, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a2f3a" />
                  <XAxis dataKey="name" stroke="#8a92a6" angle={-25} textAnchor="end" height={50} interval={0} />
                  <YAxis stroke="#8a92a6" />
                  <Tooltip contentStyle={{ background: '#171a23', border: '1px solid #2a2f3a' }} />
                  <Bar dataKey="value" radius={[4, 4, 0, 0]}>
                    {chartData.map((d, i) => (
                      <Cell key={i} fill={d.value >= 0 ? '#5ad1b0' : '#ff6b6b'} />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}
        <div className="card">
          <table>
            <thead>
              <tr>
                {cat!.fields.map((f) => (
                  <th key={f.key}>{f.label}</th>
                ))}
                <th>Balance</th>
                <th>Tags</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {ledgerRows.map((entry) => (
                <tr key={entry.id}>
                  {cat!.fields.map((f) => (
                    <td key={f.key}>{cell(entry, f)}</td>
                  ))}
                  <td className={balAfter[entry.id] < 0 ? 'bal neg' : 'bal'}>
                    {balAfter[entry.id]}
                  </td>
                  <td>{renderTags(entry)}</td>
                  <td className="row-actions">{entryActions(entry)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    )
  }

  function renderHabit() {
    const dateField = firstOfType(cat!.fields, 'date')
    const doneField = firstOfType(cat!.fields, 'checkbox')
    const doneDays = new Set<string>()
    for (const e of entries) {
      const isDone = doneField ? !!e.data[doneField.key] : true
      const d = dateField ? e.data[dateField.key] : e.created_at.slice(0, 10)
      if (isDone && d) doneDays.add(String(d).slice(0, 10))
    }
    // current streak: consecutive days up to today
    let streak = 0
    const cur = new Date()
    for (;;) {
      const iso = cur.toISOString().slice(0, 10)
      if (doneDays.has(iso)) {
        streak += 1
        cur.setDate(cur.getDate() - 1)
      } else break
    }
    // year heatmap: last ~53 weeks, columns = weeks, rows = Sun..Sat
    const today = new Date()
    const start = new Date(today)
    start.setDate(today.getDate() - 7 * 52)
    start.setDate(start.getDate() - start.getDay()) // align to Sunday
    const weeks: { iso: string; done: boolean; future: boolean }[][] = []
    const cursor = new Date(start)
    while (cursor <= today) {
      const week: { iso: string; done: boolean; future: boolean }[] = []
      for (let dow = 0; dow < 7; dow++) {
        const iso = cursor.toISOString().slice(0, 10)
        week.push({ iso, done: doneDays.has(iso), future: cursor > today })
        cursor.setDate(cursor.getDate() + 1)
      }
      weeks.push(week)
    }
    return (
      <>
        <div className="stat-row">
          <div className="stat">
            <div className="stat-num">🔥 {streak}</div>
            <div className="stat-lbl">Current streak</div>
          </div>
          <div className="stat">
            <div className="stat-num">{doneDays.size}</div>
            <div className="stat-lbl">Days done</div>
          </div>
          <div className="stat">
            <div className="stat-num">{entries.length}</div>
            <div className="stat-lbl">Check-ins</div>
          </div>
        </div>
        <div className="card">
          <h3>Past year</h3>
          <div className="heatmap">
            {weeks.map((week, wi) => (
              <div className="heat-col" key={wi}>
                {week.map((day) => (
                  <div
                    key={day.iso}
                    className={`heat-cell ${day.done ? 'on' : ''} ${day.future ? 'future' : ''}`}
                    title={day.iso}
                  />
                ))}
              </div>
            ))}
          </div>
        </div>
        {renderTable()}
      </>
    )
  }

  function renderReflection() {
    const dateField = firstOfType(cat!.fields, 'date')
    const textareas = cat!.fields.filter((f) => f.type === 'textarea')
    const statusFields = cat!.fields.filter(
      (f) => f.type === 'select' || f.type === 'checkbox',
    )
    const metaFields = cat!.fields.filter(
      (f) => f !== dateField && f.type !== 'textarea' && !statusFields.includes(f),
    )
    const statusClass = (raw: string) =>
      /yes|improv|done|true|right/i.test(raw)
        ? 'ok'
        : /part|some|maybe/i.test(raw)
          ? 'warn'
          : 'bad'
    return (
      <div className="journal">
        {entries.map((entry) => (
          <div className="card journal-card" key={entry.id}>
            <div className="journal-head">
              <span className="journal-date">
                {dateField && entry.data[dateField.key]
                  ? displayValue(entry.data[dateField.key])
                  : new Date(entry.created_at).toLocaleDateString()}
              </span>
              {statusFields.map((sf) => {
                if (sf.type === 'checkbox') {
                  const on = !!entry.data[sf.key]
                  return (
                    <span key={sf.key} className={`status-pill ${on ? 'ok' : 'bad'}`}>
                      {sf.label}: {on ? 'yes' : 'not yet'}
                    </span>
                  )
                }
                const val = entry.data[sf.key]
                if (!val) return null
                return (
                  <span key={sf.key} className={`status-pill ${statusClass(String(val))}`}>
                    {sf.label}: {String(val)}
                  </span>
                )
              })}
              {entryActions(entry)}
            </div>
            {textareas.map((tf) => {
              const v = cell(entry, tf)
              if (v === '—') return null
              return (
                <div key={tf.key} className="reflect-block">
                  <div className="reflect-label">{tf.label}</div>
                  <div className="journal-body">{v}</div>
                </div>
              )
            })}
            {metaFields.length > 0 && (
              <div className="todo-meta">
                {metaFields.map((f) => {
                  const v = cell(entry, f)
                  if (v === '—') return null
                  return (
                    <span key={f.key} className="todo-chip">
                      {f.label}: {v}
                    </span>
                  )
                })}
              </div>
            )}
            {renderTags(entry)}
          </div>
        ))}
      </div>
    )
  }

  function renderEntries() {
    if (loading) return <div className="card"><p className="muted">Loading…</p></div>
    if (entries.length === 0)
      return <div className="card"><p className="muted">No entries yet.</p></div>
    switch (viewOf(cat!)) {
      case 'todo':
        return renderTodo()
      case 'tracker':
        return renderTracker()
      case 'journal':
        return renderJournal()
      case 'collection':
        return renderCollection()
      case 'ledger':
        return renderLedger()
      case 'habit':
        return renderHabit()
      case 'reflection':
        return renderReflection()
      default:
        return renderTable()
    }
  }

  return (
    <div>
      <div className="crumbs">
        <Link to="/">Home</Link>
        {breadcrumb.map((c) => (
          <span key={c.id}>
            {' / '}
            <Link to={`/c/${c.id}`}>{c.name}</Link>
          </span>
        ))}
      </div>

      <div className="cat-header" style={{ borderColor: cat.color ?? undefined }}>
        <span className="cat-header-icon" style={{ background: (cat.color ?? '#6d8bff') + '22' }}>
          <Icon name={cat.icon} size={30} color={cat.color ?? '#e6e8ee'} />
        </span>
        <h1>{cat.name}</h1>
        {cat.act_like && cat.act_like !== 'plain' && (
          <span className="act-badge">
            {getPreset(cat.act_like)?.icon} acts like {getPreset(cat.act_like)?.label ?? cat.act_like}
          </span>
        )}
        {cat.encrypted && (
          <span className={`lock-badge ${unlocked ? 'open' : ''}`}>
            {unlocked ? '🔓 unlocked' : '🔒 locked'}
          </span>
        )}
        <div className="cat-header-actions">
          <button className="secondary" onClick={() => setMode(mode === 'addSub' ? 'view' : 'addSub')}>
            + Subcategory
          </button>
          <button className="secondary" onClick={() => setMode(mode === 'editCat' ? 'view' : 'editCat')}>
            Edit
          </button>
          {cat.encrypted ? (
            unlocked ? (
              <>
                <button className="secondary" onClick={() => vault.lock(cat.id)}>
                  Lock
                </button>
                <button className="secondary" onClick={removeProtection}>
                  Remove password
                </button>
              </>
            ) : (
              <button className="secondary" onClick={unlock}>
                Unlock
              </button>
            )
          ) : (
            <button className="secondary" onClick={protectExisting}>
              🔒 Protect
            </button>
          )}
          <button className="secondary danger" onClick={deleteCategory}>
            Delete
          </button>
        </div>
      </div>

      {mode === 'editCat' && (
        <CategoryForm
          initial={cat}
          onSaved={async () => {
            setMode('view')
            await loadCats()
          }}
          onCancel={() => setMode('view')}
        />
      )}
      {mode === 'addSub' && (
        <CategoryForm
          parentId={cat.id}
          onSaved={async (c) => {
            setMode('view')
            await loadCats()
            navigate(`/c/${c.id}`)
          }}
          onCancel={() => setMode('view')}
        />
      )}

      {children.length > 0 && (
        <div className="grid">
          {children.map((c) => (
            <Link key={c.id} to={`/c/${c.id}`} className="card tile">
              <span className="tile-icon">
                <Icon name={c.icon} size={26} color={c.color ?? '#e6e8ee'} />
              </span>
              <div className="tile-body">
                <div className="tile-title">
                  {c.name} {c.encrypted && '🔒'}
                </div>
                <div className="tile-count">{c.fields.length} fields</div>
              </div>
            </Link>
          ))}
        </div>
      )}

      {cat.encrypted && !unlocked && (
        <div className="unlock-bar">
          🔒 This category is locked.
          <button className="link" onClick={unlock}>
            Unlock to view & add entries
          </button>
        </div>
      )}

      {cat.fields.length === 0 ? (
        <div className="card">
          <p className="muted">
            This category has no fields yet. Click <b>Edit</b> to define fields
            (e.g. Title, Amount, Date), or add a subcategory.
          </p>
        </div>
      ) : (
        <form className="card form" onSubmit={submitEntry}>
          <h3>{editingEntryId != null ? 'Edit entry' : 'New entry'}</h3>
          <div className="fields">
            {cat.fields.map((field) => (
              <label key={field.key} className={`field field-${field.type}`}>
                <span>
                  {field.label}
                  {field.required && <em className="req">*</em>}
                  {lockKeys.includes(field.key) && <span className="lock-hint"> 🔒</span>}
                </span>
                {field.type === 'textarea' ? (
                  <textarea
                    value={form[field.key] ?? ''}
                    required={field.required}
                    onChange={(e) => setField(field.key, e.target.value)}
                  />
                ) : field.type === 'rating' || field.key === ratingKey ? (
                  <StarRating
                    value={Number(form[field.key]) || 0}
                    onChange={(v) => setField(field.key, v || '')}
                  />
                ) : field.type === 'color' ? (
                  <input
                    type="color"
                    value={form[field.key] || '#6d8bff'}
                    onChange={(e) => setField(field.key, e.target.value)}
                  />
                ) : field.type === 'select' ? (
                  <select
                    value={form[field.key] ?? ''}
                    onChange={(e) => setField(field.key, e.target.value)}
                  >
                    <option value="">—</option>
                    {field.options.map((o) => (
                      <option key={o} value={o}>
                        {o}
                      </option>
                    ))}
                  </select>
                ) : field.type === 'checkbox' ? (
                  <input
                    type="checkbox"
                    checked={!!form[field.key]}
                    onChange={(e) => setField(field.key, e.target.checked)}
                  />
                ) : (
                  <input
                    type={field.type}
                    value={form[field.key] ?? ''}
                    required={field.required}
                    onChange={(e) => setField(field.key, e.target.value)}
                  />
                )}
              </label>
            ))}
          </div>
          <label className="field" style={{ marginTop: 12 }}>
            <span>Tags</span>
            <TagInput value={formTags} onChange={setFormTags} suggestions={allTags} />
          </label>
          <div className="form-actions">
            <button type="submit">{editingEntryId != null ? 'Save' : 'Add'}</button>
            {editingEntryId != null && (
              <button
                type="button"
                className="secondary"
                onClick={() => {
                  setForm(emptyForm(cat.fields))
                  setFormTags([])
                  setEditingEntryId(null)
                }}
              >
                Cancel
              </button>
            )}
          </div>
        </form>
      )}

      {error && <div className="error">{error}</div>}

      {cat.fields.length > 0 && allTags.length > 0 && (
        <div className="tag-bar">
          <span className="tag-bar-label">Filter by tag:</span>
          {allTags.map((t) => (
            <button
              key={t}
              className={`tag-chip ${activeTag === t ? 'on' : ''}`}
              onClick={() => setActiveTag(activeTag === t ? null : t)}
            >
              #{t}
            </button>
          ))}
          {activeTag && (
            <button className="link" onClick={() => setActiveTag(null)}>
              clear
            </button>
          )}
        </div>
      )}

      {cat.fields.length > 0 && renderEntries()}
    </div>
  )
}
