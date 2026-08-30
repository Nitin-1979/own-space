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
import { ColorSelect } from '../components/ColorSelect'
import { LookupModal } from '../components/LookupModal'
import { NumberedTextDisplay, NumberedTextInput } from '../components/NumberedText'
import { normalizeNumberedText } from '../numberedText'
import type { LookupResult, ProviderKey } from '../lookup'

function emptyForm(fields: FieldDef[]): Record<string, any> {
  const f: Record<string, any> = {}
  const now = new Date()
  const today = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`
  for (const fd of fields) {
    f[fd.key] = fd.type === 'checkbox' ? false : fd.type === 'date' ? today : ''
  }
  return f
}

function coerce(field: FieldDef, value: any) {
  if (field.type === 'checkbox') return !!value
  if (value === '' || value === null || value === undefined) return null
  if (field.type === 'number' || field.type === 'rating') return Number(value)
  if (field.type === 'numbered_text') return normalizeNumberedText(value) || null
  return value
}

function displayValue(v: any): string {
  if (v === null || v === undefined || v === '') return '—'
  if (typeof v === 'boolean') return v ? '✓' : '✗'
  return String(v)
}

// Pick black or white text for readability on a given hex background.
function contrastText(hex: string): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim())
  if (!m) return '#0f1117'
  const n = parseInt(m[1], 16)
  const r = (n >> 16) & 255
  const g = (n >> 8) & 255
  const b = n & 255
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255
  return luminance > 0.6 ? '#0f1117' : '#ffffff'
}

// Group key for an entry given the group-by field.
function groupKey(entry: Entry, field?: FieldDef): string {
  if (!field) return '(none)'
  const v = entry.data[field.key]
  if (field.type === 'checkbox') return v ? '✓ done' : '○ not done'
  if (v === null || v === undefined || v === '') return '(none)'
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
  const [groupBy, setGroupBy] = useState<string>('')
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [bulkField, setBulkField] = useState<string>('')
  const [bulkValue, setBulkValue] = useState<any>('')
  const [bulkEditing, setBulkEditing] = useState(false)
  const [showLookup, setShowLookup] = useState(false)
  const [dragEntryId, setDragEntryId] = useState<number | null>(null)
  const [editingEntryId, setEditingEntryId] = useState<number | null>(null)
  const [rowMeta, setRowMeta] = useState<Record<number, { locked: boolean; dec: Record<string, string> }>>({})
  const [mode, setMode] = useState<'view' | 'editCat' | 'addSub'>('view')
  const [statusFilter, setStatusFilter] = useState<string>('all')
  const [search, setSearch] = useState('')
  const [filterField, setFilterField] = useState('')
  const [filterValue, setFilterValue] = useState('')
  const [filterFrom, setFilterFrom] = useState('')
  const [filterTo, setFilterTo] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [dragCol, setDragCol] = useState<number | null>(null)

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
  const entries = useMemo(() => {
    let list = allEntries
    if (activeTag) list = list.filter((e) => (e.tags ?? []).includes(activeTag))
    if (filterField) {
      const fd = cat?.fields.find((f) => f.key === filterField)
      const isRange = !!fd && (fd.type === 'date' || fd.type === 'rating' || fd.type === 'number')
      if (isRange) {
        if (filterFrom !== '' || filterTo !== '') {
          list = list.filter((e) => {
            const raw = e.data[filterField]
            if (raw === null || raw === undefined || raw === '') return false
            if (fd!.type === 'date') {
              const v = String(raw)
              if (filterFrom && v < filterFrom) return false
              if (filterTo && v > filterTo) return false
              return true
            }
            const n = Number(raw)
            if (Number.isNaN(n)) return false
            if (filterFrom !== '' && n < Number(filterFrom)) return false
            if (filterTo !== '' && n > Number(filterTo)) return false
            return true
          })
        }
      } else if (filterValue) {
        list = list.filter((e) => String(e.data[filterField] ?? '') === filterValue)
      }
    }
    const q = search.trim().toLowerCase()
    if (q) {
      list = list.filter((e) => {
        const hay: string[] = []
        for (const f of cat?.fields ?? []) {
          if (lockKeys.includes(f.key)) continue // encrypted values aren't searchable
          const v = e.data[f.key]
          if (v !== null && v !== undefined && v !== '') hay.push(String(v))
        }
        for (const t of e.tags ?? []) hay.push('#' + t)
        return hay.join(' ').toLowerCase().includes(q)
      })
    }
    return list
  }, [allEntries, activeTag, filterField, filterValue, filterFrom, filterTo, search, cat, lockKeys])

  // Distinct values present for the field chosen in the filter dropdown.
  const filterValues = useMemo(() => {
    if (!filterField) return []
    const s = new Set<string>()
    for (const e of allEntries) {
      const v = e.data[filterField]
      if (v === null || v === undefined || v === '') continue
      s.add(String(v))
    }
    return [...s].sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
  }, [allEntries, filterField])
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
    setSelected(new Set())
    setBulkEditing(false)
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
    await saveEntry()
  }

  async function saveEntry() {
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
  }

  async function removeEntry(entryId: number) {
    if (!confirm('Delete this entry?')) return
    await entriesApi.remove(entryId)
    await loadEntries()
  }

  // Duplicate an entry (same field values + tags) into the same category.
  async function duplicateEntry(entry: Entry) {
    if (!cat) return
    try {
      await entriesApi.create(cat.id, { ...entry.data }, [...(entry.tags ?? [])])
      await loadEntries()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  // ---- external lookup (books / TV / movies) ----
  function lookupProvider(): ProviderKey {
    const a = `${cat?.act_like ?? ''} ${cat?.name ?? ''}`
    if (/movie|film|watch/i.test(a)) return 'movies'
    if (/tv|series|show|web/i.test(a)) return 'tv'
    return 'books'
  }

  function applyLookup(r: LookupResult) {
    if (!cat) return
    const f = { ...form }
    const fields = cat.fields
    const byLabel = (re: RegExp) => fields.find((x) => re.test(x.label) || re.test(x.key))
    const titleField = byLabel(/title|name|book|movie|show|series/i) ?? fields.find((x) => x.type === 'text')
    if (titleField) f[titleField.key] = r.title
    if (r.subtitle) {
      const s = byLabel(/author|artist|creator|director|network|by/i)
      if (s) f[s.key] = r.subtitle
    }
    if (r.year) {
      const y = byLabel(/year|released|premiere|date|published/i)
      if (y) f[y.key] = y.type === 'date' ? `${r.year}-01-01` : r.year
    }
    if (r.description) {
      const d = fields.find((x) => x.type === 'textarea') ?? byLabel(/notes|overview|desc|summary|synopsis|review/i)
      if (d) f[d.key] = r.description
    }
    if (r.rating != null) {
      const rt = fields.find((x) => x.type === 'rating') ?? byLabel(/rating|stars|score/i)
      if (rt) f[rt.key] = r.rating
    }
    if (r.cover) {
      const c = byLabel(/cover|poster|image|thumbnail|url|link/i)
      if (c) f[c.key] = r.cover
    }
    setForm(f)
    setShowLookup(false)
  }

  // ---- multi-select bulk actions ----
  function toggleSel(id: number) {
    setSelected((s) => {
      const n = new Set(s)
      n.has(id) ? n.delete(id) : n.add(id)
      return n
    })
  }
  function toggleSelAll(ids: number[]) {
    setSelected((s) => {
      const allSelected = ids.length > 0 && ids.every((id) => s.has(id))
      const n = new Set(s)
      if (allSelected) ids.forEach((id) => n.delete(id))
      else ids.forEach((id) => n.add(id))
      return n
    })
  }
  function clearSel() {
    setSelected(new Set())
    setBulkEditing(false)
  }

  async function bulkDelete() {
    if (!confirm(`Delete ${selected.size} selected entr${selected.size === 1 ? 'y' : 'ies'}?`)) return
    try {
      for (const id of selected) await entriesApi.remove(id)
      clearSel()
      await loadEntries()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function bulkDuplicate() {
    if (!cat) return
    try {
      const byId = new Map(allEntries.map((e) => [e.id, e]))
      for (const id of selected) {
        const e = byId.get(id)
        if (e) await entriesApi.create(cat.id, { ...e.data }, [...(e.tags ?? [])])
      }
      clearSel()
      await loadEntries()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  async function bulkApply() {
    if (!cat || !bulkField) return
    const field = cat.fields.find((f) => f.key === bulkField)
    if (!field) return
    try {
      let value = coerce(field, bulkValue)
      if (
        cat.encrypted &&
        lockKeys.includes(field.key) &&
        typeof value === 'string' &&
        value
      ) {
        const key = await ensureUnlocked()
        if (!key) return
        value = await encrypt(value, key)
      }
      const byId = new Map(allEntries.map((e) => [e.id, e]))
      for (const id of selected) {
        const e = byId.get(id)
        if (e) await entriesApi.update(id, { data: { ...e.data, [field.key]: value } })
      }
      clearSel()
      setBulkField('')
      setBulkValue('')
      await loadEntries()
    } catch (e) {
      setError((e as Error).message)
    }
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
      return <span className="color-dot" style={{ background: String(raw) }} title={String(raw)} />
    }
    let value = entry.data[field.key]
    if (lockKeys.includes(field.key)) {
      const meta = rowMeta[entry.id]
      if (meta?.locked) return <span className="locked-cell">🔒 locked</span>
      if (meta && field.key in meta.dec) value = meta.dec[field.key]
    }
    if (field.type === 'numbered_text') return <NumberedTextDisplay value={value} />
    return displayValue(value)
  }

  function entryActions(entry: Entry) {
    return (
      <span className="row-actions">
        <button className="icon-btn" title="Edit" onClick={() => startEdit(entry)}>
          <Icon name="mdi:pencil" size={15} color="#8a92a6" />
        </button>
        <button className="icon-btn" title="Duplicate" onClick={() => duplicateEntry(entry)}>
          <Icon name="mdi:content-copy" size={14} color="#8a92a6" />
        </button>
        <button className="icon-btn danger" title="Delete" onClick={() => removeEntry(entry.id)}>
          <Icon name="mdi:trash-can-outline" size={15} color="#ff8b8b" />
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

  function cancelEdit() {
    setForm(emptyForm(cat!.fields))
    setFormTags([])
    setEditingEntryId(null)
  }

  // The bare input control for a field (no label), used for in-cell editing.
  function fieldControl(field: FieldDef) {
    if (field.type === 'numbered_text')
      return (
        <NumberedTextInput
          value={form[field.key] ?? ''}
          required={field.required}
          label={field.label}
          onChange={(value) => setField(field.key, value)}
        />
      )
    if (field.type === 'textarea')
      return (
        <textarea
          value={form[field.key] ?? ''}
          required={field.required}
          onChange={(e) => setField(field.key, e.target.value)}
        />
      )
    if (field.type === 'rating' || field.key === ratingKey)
      return (
        <StarRating
          value={Number(form[field.key]) || 0}
          onChange={(v) => setField(field.key, v || '')}
        />
      )
    if (field.type === 'color')
      return <ColorSelect value={form[field.key] || ''} onChange={(c) => setField(field.key, c)} />
    if (field.type === 'select')
      return (
        <select value={form[field.key] ?? ''} onChange={(e) => setField(field.key, e.target.value)}>
          <option value="">—</option>
          {field.options.map((o) => (
            <option key={o} value={o}>
              {o}
            </option>
          ))}
        </select>
      )
    if (field.type === 'checkbox')
      return (
        <input
          type="checkbox"
          checked={!!form[field.key]}
          onChange={(e) => setField(field.key, e.target.checked)}
        />
      )
    return (
      <input
        type={field.type}
        value={form[field.key] ?? ''}
        required={field.required}
        onChange={(e) => setField(field.key, e.target.value)}
      />
    )
  }

  // One labeled field control, used by the new-entry form.
  function renderField(field: FieldDef) {
    const Wrap: any =
      field.type === 'color' || field.type === 'rating' || field.type === 'numbered_text'
        ? 'div'
        : 'label'
    return (
      <Wrap key={field.key} className={`field field-${field.type}`}>
        <span>
          {field.label}
          {field.required && <em className="req">*</em>}
          {lockKeys.includes(field.key) && <span className="lock-hint"> 🔒</span>}
        </span>
        {fieldControl(field)}
      </Wrap>
    )
  }

  function entryEditorBody() {
    return (
      <>
        <div className="fields">{cat!.fields.map(renderField)}</div>
        <label className="field" style={{ marginTop: 12 }}>
          <span>Tags</span>
          <TagInput value={formTags} onChange={setFormTags} suggestions={allTags} />
        </label>
      </>
    )
  }

  function saveActions() {
    return (
      <span className="row-actions">
        <button type="button" className="icon-btn save" title="Save" onClick={saveEntry}>
          <Icon name="mdi:check" size={15} color="#0f1117" />
        </button>
        <button type="button" className="icon-btn" title="Cancel" onClick={cancelEdit}>
          <Icon name="mdi:close" size={15} color="#8a92a6" />
        </button>
      </span>
    )
  }

  // Value control for bulk-edit, bound to bulkValue and typed by the field.
  function bulkFieldControl() {
    const f = cat!.fields.find((x) => x.key === bulkField)
    if (!f) return null
    if (f.type === 'select')
      return (
        <select value={bulkValue} onChange={(e) => setBulkValue(e.target.value)}>
          <option value="">—</option>
          {f.options.map((o) => (
            <option key={o} value={o}>{o}</option>
          ))}
        </select>
      )
    if (f.type === 'checkbox')
      return (
        <label className="fb-req">
          <input type="checkbox" checked={!!bulkValue} onChange={(e) => setBulkValue(e.target.checked)} /> value
        </label>
      )
    if (f.type === 'color')
      return <ColorSelect value={bulkValue || ''} onChange={(c) => setBulkValue(c)} />
    if (f.type === 'rating')
      return <StarRating value={Number(bulkValue) || 0} onChange={(v) => setBulkValue(v || '')} />
    if (f.type === 'numbered_text')
      return (
        <NumberedTextInput
          value={bulkValue}
          label={f.label}
          onChange={setBulkValue}
        />
      )
    const t = f.type === 'number' ? 'number' : f.type === 'date' ? 'date' : 'text'
    return <input type={t} value={bulkValue} onChange={(e) => setBulkValue(e.target.value)} />
  }

  // Compact in-place editor (no form chrome) for card-style views.
  function renderInlineEditor() {
    return (
      <div className="inline-cells">
        {cat!.fields.map((f) => (
          <div className="inline-cell" key={f.key} title={f.label}>
            {fieldControl(f)}
          </div>
        ))}
        <div className="inline-cell inline-cell-tags">
          <TagInput value={formTags} onChange={setFormTags} suggestions={allTags} />
        </div>
        {saveActions()}
      </div>
    )
  }

  // A table cell for one field. (Color fields don't tint per-cell; the whole
  // row is tinted instead — see rowStyle.)
  function fieldTd(entry: Entry, field: FieldDef) {
    if (field.type === 'color') return <td key={field.key} />
    return <td key={field.key}>{cell(entry, field)}</td>
  }

  // Tint an entire row by its first color field's value.
  function rowStyle(entry: Entry): React.CSSProperties | undefined {
    const cf = firstOfType(cat!.fields, 'color')
    const c = cf && entry.data[cf.key]
    return c ? { background: String(c), color: contrastText(String(c)) } : undefined
  }

  // Persist a new column (field) order to the category. Reordering only changes
  // display order; entry data is keyed by field.key so values are unaffected.
  async function reorderColumns(from: number, to: number) {
    if (!cat) return
    const n = cat.fields.length
    if (from === to || from < 0 || to < 0 || from >= n || to >= n) return
    const next = [...cat.fields]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    try {
      await categoriesApi.update(cat.id, { fields: next })
      await loadCats()
    } catch (e) {
      setError((e as Error).message)
    }
  }

  // A draggable table header for a field column.
  function columnTh(field: FieldDef, i: number) {
    return (
      <th
        key={field.key}
        className={`col-drag ${dragCol === i ? 'dragging' : ''} ${
          dragCol !== null && dragCol !== i ? 'droptarget' : ''
        }`}
        title="Drag to reorder column"
        draggable
        onDragStart={(e) => {
          setDragCol(i)
          e.dataTransfer.effectAllowed = 'move'
        }}
        onDragEnd={() => setDragCol(null)}
        onDragOver={(e) => {
          if (dragCol === null) return
          e.preventDefault()
          e.dataTransfer.dropEffect = 'move'
        }}
        onDrop={(e) => {
          e.preventDefault()
          if (dragCol !== null) reorderColumns(dragCol, i)
          setDragCol(null)
        }}
      >
        {field.label}
      </th>
    )
  }

  function renderTable(items: Entry[]) {
    const ids = items.map((e) => e.id)
    const allSel = ids.length > 0 && ids.every((id) => selected.has(id))
    return (
      <div className="card">
        <table>
          <thead>
            <tr>
              <th className="sel-col">
                <input type="checkbox" checked={allSel} onChange={() => toggleSelAll(ids)} />
              </th>
              {cat!.fields.map((f, i) => columnTh(f, i))}
              <th>Tags</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {items.map((entry) =>
              editingEntryId === entry.id ? (
                <tr key={entry.id} className="editing">
                  <td className="sel-col" />
                  {cat!.fields.map((f) => (
                    <td key={f.key}>{fieldControl(f)}</td>
                  ))}
                  <td>
                    <TagInput value={formTags} onChange={setFormTags} suggestions={allTags} />
                  </td>
                  <td className="row-actions">{saveActions()}</td>
                </tr>
              ) : (
                <tr key={entry.id} style={rowStyle(entry)} className={selected.has(entry.id) ? 'sel' : ''}>
                  <td className="sel-col">
                    <input type="checkbox" checked={selected.has(entry.id)} onChange={() => toggleSel(entry.id)} />
                  </td>
                  {cat!.fields.map((f) => fieldTd(entry, f))}
                  <td>{renderTags(entry)}</td>
                  <td className="row-actions">{entryActions(entry)}</td>
                </tr>
              ),
            )}
          </tbody>
        </table>
      </div>
    )
  }

  function renderTodo(items: Entry[]) {
    const doneField = firstOfType(cat!.fields, 'checkbox')
    const titleField = titleFieldOf(cat!.fields)
    const metaFields = cat!.fields.filter((f) => f !== doneField && f !== titleField)
    const sorted = [...items].sort(
      (a, b) =>
        Number(!!(doneField && a.data[doneField.key])) -
        Number(!!(doneField && b.data[doneField.key])),
    )
    return (
      <div className="card todo-list">
        {sorted.map((entry) => {
          if (editingEntryId === entry.id)
            return <div key={entry.id}>{renderInlineEditor()}</div>
          const done = doneField ? !!entry.data[doneField.key] : false
          return (
            <div key={entry.id} className={`todo-item ${done ? 'done' : ''}`} style={rowStyle(entry)}>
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

  function renderTracker(items: Entry[]) {
    const valueField = firstOfType(cat!.fields, 'number')
    const dateField = firstOfType(cat!.fields, 'date')
    const colorField = firstOfType(cat!.fields, 'color')
    if (!valueField) return renderTable(items)
    const points = items
      .map((e) => ({
        id: e.id,
        v: Number(e.data[valueField.key]),
        d: dateField ? e.data[dateField.key] : null,
        c: colorField ? e.data[colorField.key] : null,
      }))
      .filter((p) => !Number.isNaN(p.v))
    const chartData = [...points]
      .sort((a, b) =>
        dateField ? String(a.d ?? '').localeCompare(String(b.d ?? '')) : a.id - b.id,
      )
      .map((p) => ({ name: dateField ? String(p.d ?? '') : `#${p.id}`, value: p.v, color: p.c }))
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
                <Line
                  type="monotone"
                  dataKey="value"
                  name={valueField.label}
                  stroke="#6d8bff"
                  strokeWidth={2}
                  dot={
                    colorField
                      ? (p: any) => (
                          <circle
                            key={`${p.cx}-${p.cy}`}
                            cx={p.cx}
                            cy={p.cy}
                            r={4}
                            fill={p.payload?.color || '#6d8bff'}
                            stroke="#0f1117"
                          />
                        )
                      : { r: 3 }
                  }
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
        {renderTable(items)}
      </>
    )
  }

  function renderJournal(items: Entry[]) {
    const titleField = titleFieldOf(cat!.fields)
    const bodyField = firstOfType(cat!.fields, 'textarea')
    const dateField = firstOfType(cat!.fields, 'date')
    return (
      <div className="journal">
        {items.map((entry) =>
          editingEntryId === entry.id ? (
            <div key={entry.id}>{renderInlineEditor()}</div>
          ) : (
          <div className="card journal-card" key={entry.id} style={rowStyle(entry)}>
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
          ),
        )}
      </div>
    )
  }

  function renderCollection(items: Entry[]) {
    const titleField = titleFieldOf(cat!.fields)
    const statusField = firstOfType(cat!.fields, 'select')
    const ratingField = firstOfType(cat!.fields, 'rating') ?? firstOfType(cat!.fields, 'number')
    const subField = cat!.fields.find((f) => f.type === 'text' && f !== titleField)
    const noteField = firstOfType(cat!.fields, 'textarea')
    const statuses = statusField?.options ?? []
    const shown =
      statusField && statusFilter !== 'all'
        ? items.filter((e) => e.data[statusField.key] === statusFilter)
        : items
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
          {shown.map((entry) =>
            editingEntryId === entry.id ? (
              <div key={entry.id}>{renderInlineEditor()}</div>
            ) : (
            <div key={entry.id} className="card coll-card" style={rowStyle(entry)}>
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
            ),
          )}
        </div>
      </>
    )
  }

  function renderLedger(items: Entry[]) {
    const amountField = firstOfType(cat!.fields, 'number')
    const dateField = firstOfType(cat!.fields, 'date')
    const typeField = cat!.fields.find(
      (f) => f.type === 'select' && f.options.some((o) => /income|expense/i.test(o)),
    )
    if (!amountField) return renderTable(items)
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
    for (const e of items) {
      const s = signed(e)
      if (s >= 0) income += s
      else expense += -s
      const m = dateField && e.data[dateField.key] ? String(e.data[dateField.key]).slice(0, 7) : '—'
      byMonth[m] = (byMonth[m] ?? 0) + s
      if (m === nowMonth) thisMonth += s
    }
    const net = income - expense
    // running balance in chronological order (oldest → newest)
    const chrono = [...items].sort((a, b) => {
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
            <div className="stat-num">{items.length}</div>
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
                <th className="sel-col">
                  <input
                    type="checkbox"
                    checked={ledgerRows.length > 0 && ledgerRows.every((e) => selected.has(e.id))}
                    onChange={() => toggleSelAll(ledgerRows.map((e) => e.id))}
                  />
                </th>
                {cat!.fields.map((f, i) => columnTh(f, i))}
                <th>Balance</th>
                <th>Tags</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {ledgerRows.map((entry) =>
                editingEntryId === entry.id ? (
                  <tr key={entry.id} className="editing">
                    <td className="sel-col" />
                    {cat!.fields.map((f) => (
                      <td key={f.key}>{fieldControl(f)}</td>
                    ))}
                    <td className="bal">{balAfter[entry.id]}</td>
                    <td>
                      <TagInput value={formTags} onChange={setFormTags} suggestions={allTags} />
                    </td>
                    <td className="row-actions">{saveActions()}</td>
                  </tr>
                ) : (
                  <tr key={entry.id} style={rowStyle(entry)} className={selected.has(entry.id) ? 'sel' : ''}>
                    <td className="sel-col">
                      <input type="checkbox" checked={selected.has(entry.id)} onChange={() => toggleSel(entry.id)} />
                    </td>
                    {cat!.fields.map((f) => fieldTd(entry, f))}
                    <td className={balAfter[entry.id] < 0 ? 'bal neg' : 'bal'}>
                      {balAfter[entry.id]}
                    </td>
                    <td>{renderTags(entry)}</td>
                    <td className="row-actions">{entryActions(entry)}</td>
                  </tr>
                ),
              )}
            </tbody>
          </table>
        </div>
      </>
    )
  }

  function renderHabit(items: Entry[]) {
    const dateField = firstOfType(cat!.fields, 'date')
    const doneField = firstOfType(cat!.fields, 'checkbox')
    const doneDays = new Set<string>()
    for (const e of items) {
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
            <div className="stat-num">{items.length}</div>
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
        {renderTable(items)}
      </>
    )
  }

  function renderReflection(items: Entry[]) {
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
        {items.map((entry) =>
          editingEntryId === entry.id ? (
            <div key={entry.id}>{renderInlineEditor()}</div>
          ) : (
          <div className="card journal-card" key={entry.id} style={rowStyle(entry)}>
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
          ),
        )}
      </div>
    )
  }

  function renderEntries() {
    if (loading) return <div className="card"><p className="muted">Loading…</p></div>
    if (entries.length === 0) {
      const filtering = !!(search.trim() || filterField || activeTag)
      return (
        <div className="card">
          <p className="muted">{filtering ? 'No entries match your search/filter.' : 'No entries yet.'}</p>
        </div>
      )
    }
    if (!groupBy) return renderView(entries)

    // Group entries by the chosen field, then render each group with a header.
    const gf = cat!.fields.find((f) => f.key === groupBy)
    const groups = new Map<string, Entry[]>()
    for (const e of entries) {
      const k = groupKey(e, gf)
      if (!groups.has(k)) groups.set(k, [])
      groups.get(k)!.push(e)
    }
    const keys = [...groups.keys()].sort((a, b) => {
      if (a === '(none)') return 1
      if (b === '(none)') return -1
      return a.localeCompare(b, undefined, { numeric: true })
    })
    return (
      <div className="groups">
        {keys.map((k) => (
          <div className="group" key={k}>
            <div className="group-head">
              {gf?.type === 'color' && k !== '(none)' && (
                <span className="color-dot" style={{ background: k }} />
              )}
              <span className="group-name">{k}</span>
              <span className="group-count">{groups.get(k)!.length}</span>
            </div>
            {renderView(groups.get(k)!)}
          </div>
        ))}
      </div>
    )
  }

  function renderBoard(items: Entry[]) {
    const statusField = firstOfType(cat!.fields, 'select')
    if (!statusField) return renderTable(items)
    const titleField = titleFieldOf(cat!.fields)
    const cols = statusField.options
    const groups: Record<string, Entry[]> = {}
    cols.forEach((c) => (groups[c] = []))
    const unset: Entry[] = []
    for (const e of items) {
      const v = e.data[statusField.key]
      if (v && cols.includes(v)) groups[v].push(e)
      else unset.push(e)
    }
    const columns = unset.length ? [...cols, '__unset__'] : cols

    async function moveTo(entryId: number, col: string) {
      const entry = allEntries.find((x) => x.id === entryId)
      if (!entry) return
      const val = col === '__unset__' ? '' : col
      if (entry.data[statusField!.key] === val) return
      await entriesApi.update(entryId, { data: { ...entry.data, [statusField!.key]: val } })
      await loadEntries()
    }

    const metaFields = cat!.fields.filter(
      (f) => f !== titleField && f !== statusField && f.type !== 'textarea',
    )

    return (
      <div className="board">
        {columns.map((col) => {
          const list = col === '__unset__' ? unset : groups[col]
          return (
            <div
              className="board-col"
              key={col}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault()
                if (dragEntryId != null) moveTo(dragEntryId, col)
                setDragEntryId(null)
              }}
            >
              <div className="board-col-head">
                {col === '__unset__' ? '(unset)' : col}
                <span className="group-count">{list.length}</span>
              </div>
              {list.map((entry) =>
                editingEntryId === entry.id ? (
                  <div key={entry.id}>{renderInlineEditor()}</div>
                ) : (
                  <div
                    key={entry.id}
                    className="board-card"
                    style={rowStyle(entry)}
                    draggable
                    onDragStart={() => setDragEntryId(entry.id)}
                    onDragEnd={() => setDragEntryId(null)}
                  >
                    <div className="board-card-title">
                      {titleField ? cell(entry, titleField) : `#${entry.id}`}
                    </div>
                    <div className="board-card-meta">
                      {metaFields.map((f) => {
                        const v = cell(entry, f)
                        if (v === '—') return null
                        return (
                          <span key={f.key} className="todo-chip">
                            {v}
                          </span>
                        )
                      })}
                    </div>
                    {renderTags(entry)}
                    <div className="board-card-footer">
                      <label className="board-status-control">
                        <span>Status</span>
                        <select
                          className="board-status-select"
                          value={String(entry.data[statusField.key] ?? '')}
                          onPointerDown={(event) => event.stopPropagation()}
                          onClick={(event) => event.stopPropagation()}
                          onChange={(event) => moveTo(entry.id, event.target.value || '__unset__')}
                        >
                          <option value="">(unset)</option>
                          {cols.map((status) => (
                            <option key={status} value={status}>
                              {status}
                            </option>
                          ))}
                        </select>
                      </label>
                      <div className="board-card-actions">{entryActions(entry)}</div>
                    </div>
                  </div>
                ),
              )}
            </div>
          )
        })}
      </div>
    )
  }

  function renderView(items: Entry[]) {
    switch (viewOf(cat!)) {
      case 'todo':
        return renderTodo(items)
      case 'tracker':
        return renderTracker(items)
      case 'journal':
        return renderJournal(items)
      case 'collection':
        return renderCollection(items)
      case 'ledger':
        return renderLedger(items)
      case 'habit':
        return renderHabit(items)
      case 'reflection':
        return renderReflection(items)
      case 'board':
        return renderBoard(items)
      default:
        return renderTable(items)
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
      ) : editingEntryId === null ? (
        <form className="card form" onSubmit={submitEntry}>
          <div className="form-head">
            <h3>New entry</h3>
            <button type="button" className="secondary" onClick={() => setShowLookup(true)}>
              🔎 Look up
            </button>
          </div>
          {entryEditorBody()}
          <div className="form-actions">
            <button type="submit">Add</button>
          </div>
        </form>
      ) : null}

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

      {cat.fields.length > 0 && (
        <div className="entry-toolbar">
          <label className="entry-search">
            <span>Search</span>
            <input
              type="search"
              value={search}
              placeholder="Search entries…"
              onChange={(e) => setSearch(e.target.value)}
            />
          </label>
          <label className="filter-by">
            <span>Filter</span>
            <select
              value={filterField}
              onChange={(e) => {
                setFilterField(e.target.value)
                setFilterValue('')
                setFilterFrom('')
                setFilterTo('')
              }}
            >
              <option value="">— field —</option>
              {cat.fields
                .filter((f) => !lockKeys.includes(f.key))
                .map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
            </select>
            {(() => {
              if (!filterField) return null
              const fd = cat.fields.find((f) => f.key === filterField)
              if (!fd) return null
              if (fd.type === 'date') {
                return (
                  <>
                    <input
                      type="date"
                      value={filterFrom}
                      aria-label="From date"
                      onChange={(e) => setFilterFrom(e.target.value)}
                    />
                    <span className="range-sep">–</span>
                    <input
                      type="date"
                      value={filterTo}
                      aria-label="To date"
                      onChange={(e) => setFilterTo(e.target.value)}
                    />
                  </>
                )
              }
              if (fd.type === 'rating' || fd.type === 'number') {
                const isRating = fd.type === 'rating'
                return (
                  <>
                    <input
                      type="number"
                      className="range-num"
                      value={filterFrom}
                      placeholder="min"
                      aria-label="Minimum"
                      min={isRating ? 0 : undefined}
                      max={isRating ? 5 : undefined}
                      step={isRating ? 1 : undefined}
                      onChange={(e) => setFilterFrom(e.target.value)}
                    />
                    <span className="range-sep">–</span>
                    <input
                      type="number"
                      className="range-num"
                      value={filterTo}
                      placeholder="max"
                      aria-label="Maximum"
                      min={isRating ? 0 : undefined}
                      max={isRating ? 5 : undefined}
                      step={isRating ? 1 : undefined}
                      onChange={(e) => setFilterTo(e.target.value)}
                    />
                  </>
                )
              }
              return (
                <select value={filterValue} onChange={(e) => setFilterValue(e.target.value)}>
                  <option value="">— any —</option>
                  {filterValues.map((v) => (
                    <option key={v} value={v}>
                      {v}
                    </option>
                  ))}
                </select>
              )
            })()}
          </label>
          <label className="group-by">
            <span>Group by</span>
            <select value={groupBy} onChange={(e) => setGroupBy(e.target.value)}>
              <option value="">— none —</option>
              {cat.fields.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          {(search.trim() || filterField || activeTag) && (
            <button
              className="link"
              onClick={() => {
                setSearch('')
                setFilterField('')
                setFilterValue('')
                setFilterFrom('')
                setFilterTo('')
                setActiveTag(null)
              }}
            >
              clear filters
            </button>
          )}
        </div>
      )}

      {selected.size > 0 && (
        <div className="bulk-bar">
          <span className="bulk-count">{selected.size} selected</span>
          <button className="secondary" onClick={() => setBulkEditing((v) => !v)}>
            <Icon name="mdi:pencil" size={14} color="#e6e8ee" /> Edit
          </button>
          <button className="secondary" onClick={bulkDuplicate}>
            <Icon name="mdi:content-copy" size={13} color="#e6e8ee" /> Duplicate
          </button>
          <button className="secondary danger" onClick={bulkDelete}>
            <Icon name="mdi:trash-can-outline" size={14} color="#ffb4b4" /> Delete
          </button>
          <button className="link" onClick={clearSel}>clear</button>
          {bulkEditing && (
            <div className="bulk-edit">
              <span>Set</span>
              <select
                value={bulkField}
                onChange={(e) => {
                  setBulkField(e.target.value)
                  setBulkValue('')
                }}
              >
                <option value="">— field —</option>
                {cat.fields.map((f) => (
                  <option key={f.key} value={f.key}>{f.label}</option>
                ))}
              </select>
              {bulkField && <span>to</span>}
              {bulkFieldControl()}
              <button onClick={bulkApply} disabled={!bulkField}>
                Apply to {selected.size}
              </button>
            </div>
          )}
        </div>
      )}

      {cat.fields.length > 0 && renderEntries()}

      {showLookup && (
        <LookupModal
          initialProvider={lookupProvider()}
          onPick={applyLookup}
          onClose={() => setShowLookup(false)}
        />
      )}
    </div>
  )
}
