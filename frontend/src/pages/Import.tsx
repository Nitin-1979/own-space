import { useEffect, useMemo, useState } from 'react'
import * as XLSX from 'xlsx'
import {
  categoriesApi,
  entriesApi,
  type Category,
  type FieldDef,
  type FieldType,
} from '../api'
import { normalizeNumberedText } from '../numberedText'

const FIELD_TYPES: FieldType[] = [
  'text', 'textarea', 'numbered_text', 'number', 'date', 'select', 'checkbox', 'rating', 'color',
]
const SKIP = ''
const TAGS = '__tags__'

function slugify(label: string): string {
  return label.toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'field'
}

// Coerce a raw spreadsheet cell into the value the field expects.
function coerceValue(field: FieldDef, raw: any) {
  if (raw === '' || raw === null || raw === undefined) return null
  switch (field.type) {
    case 'numbered_text': {
      const value = normalizeNumberedText(raw)
      return value || null
    }
    case 'number':
    case 'rating': {
      const n = Number(raw)
      return Number.isNaN(n) ? null : n
    }
    case 'checkbox':
      return /^(true|1|yes|y|x|✓|done)$/i.test(String(raw).trim())
    case 'date': {
      const d = new Date(raw)
      if (Number.isNaN(d.getTime())) return String(raw)
      return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
    }
    default:
      return String(raw)
  }
}

export default function Import() {
  const [cats, setCats] = useState<Category[]>([])
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [fileName, setFileName] = useState('')
  const [headers, setHeaders] = useState<string[]>([])
  const [rows, setRows] = useState<Record<string, any>[]>([])
  const [mapping, setMapping] = useState<Record<string, string>>({})
  const [creatingFor, setCreatingFor] = useState<string | null>(null)
  const [draft, setDraft] = useState<{ label: string; type: FieldType; options: string }>({
    label: '', type: 'text', options: '',
  })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<string | null>(null)

  const cat = categoryId != null ? cats.find((c) => c.id === categoryId) : undefined
  const fields = cat?.fields ?? []

  useEffect(() => {
    categoriesApi.list().then(setCats)
  }, [])

  // Auto-map columns to fields with matching (case-insensitive) keys/labels.
  useEffect(() => {
    if (!cat || headers.length === 0) return
    setMapping((prev) => {
      const next = { ...prev }
      for (const h of headers) {
        if (next[h]) continue
        const match = cat.fields.find(
          (f) => f.key.toLowerCase() === h.toLowerCase() || f.label.toLowerCase() === h.toLowerCase(),
        )
        next[h] = match ? match.key : SKIP
      }
      return next
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cat?.id, headers])

  async function onFile(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    if (!file) return
    setError(null)
    setResult(null)
    try {
      const buf = await file.arrayBuffer()
      const wb = XLSX.read(buf, { type: 'array', cellDates: true })
      const ws = wb.Sheets[wb.SheetNames[0]]
      const aoa = XLSX.utils.sheet_to_json<any[]>(ws, { header: 1, defval: '', raw: false, blankrows: false })
      if (aoa.length === 0) {
        setError('The file appears to be empty.')
        return
      }
      const hdrs = (aoa[0] as any[]).map((h) => String(h).trim()).filter(Boolean)
      const data = aoa.slice(1).map((r) => {
        const o: Record<string, any> = {}
        hdrs.forEach((h, i) => (o[h] = (r as any[])[i] ?? ''))
        return o
      })
      setFileName(file.name)
      setHeaders(hdrs)
      setRows(data)
      setMapping({})
    } catch (err) {
      setError('Could not read the file: ' + (err as Error).message)
    }
  }

  function startCreateField(header: string) {
    setCreatingFor(header)
    setDraft({ label: header, type: 'text', options: '' })
  }

  async function createField(header: string) {
    if (!cat || !draft.label.trim()) return
    const existingKeys = new Set(cat.fields.map((f) => f.key))
    let key = slugify(draft.label)
    while (existingKeys.has(key)) key += '_'
    const newField: FieldDef = {
      key,
      label: draft.label.trim(),
      type: draft.type,
      options: draft.type === 'select' ? draft.options.split(',').map((o) => o.trim()).filter(Boolean) : [],
      required: false,
    }
    try {
      const updated = await categoriesApi.update(cat.id, { fields: [...cat.fields, newField] })
      setCats((cs) => cs.map((c) => (c.id === updated.id ? updated : c)))
      setMapping((m) => ({ ...m, [header]: key }))
      setCreatingFor(null)
    } catch (e) {
      setError((e as Error).message)
    }
  }

  const mappedCount = useMemo(
    () => headers.filter((h) => mapping[h] && mapping[h] !== SKIP).length,
    [headers, mapping],
  )

  async function runImport() {
    if (!cat) return
    setBusy(true)
    setError(null)
    setResult(null)
    try {
      let ok = 0
      for (const row of rows) {
        const data: Record<string, any> = {}
        let tags: string[] = []
        for (const h of headers) {
          const target = mapping[h]
          if (!target || target === SKIP) continue
          if (target === TAGS) {
            tags = String(row[h] ?? '').split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)
            continue
          }
          const field = cat.fields.find((f) => f.key === target)
          if (!field) continue
          data[field.key] = coerceValue(field, row[h])
        }
        // skip completely empty rows
        if (Object.values(data).every((v) => v === null || v === '') && tags.length === 0) continue
        await entriesApi.create(cat.id, data, tags)
        ok += 1
      }
      setResult(`Imported ${ok} row${ok === 1 ? '' : 's'} into “${cat.name}”.`)
      setRows([])
      setHeaders([])
      setFileName('')
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <h1>📥 Import CSV / Excel</h1>
      <p className="muted">
        Upload a spreadsheet, pick a category, map each column to a field (or
        create a field on the fly), then import the rows as entries.
      </p>

      <div className="card">
        <label className="field" style={{ maxWidth: 420 }}>
          <span>1 · Choose a file (.csv, .xlsx, .xls)</span>
          <input type="file" accept=".csv,.xlsx,.xls" onChange={onFile} />
        </label>
        {fileName && (
          <p className="muted">
            {fileName} — {rows.length} rows, {headers.length} columns
          </p>
        )}
      </div>

      {headers.length > 0 && (
        <>
          <div className="card">
            <label className="field" style={{ maxWidth: 420 }}>
              <span>2 · Import into category</span>
              <select
                value={categoryId ?? ''}
                onChange={(e) => setCategoryId(e.target.value ? Number(e.target.value) : null)}
              >
                <option value="">— select a category —</option>
                {cats.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </label>
            {cat?.encrypted && (
              <div className="error">
                Note: “{cat.name}” is password-protected. Imported text is stored
                without encryption — avoid importing sensitive data here.
              </div>
            )}
          </div>

          {cat && (
            <div className="card">
              <h3>3 · Map columns → fields</h3>
              <table>
                <thead>
                  <tr>
                    <th>Spreadsheet column</th>
                    <th>Maps to field</th>
                    <th>Sample</th>
                  </tr>
                </thead>
                <tbody>
                  {headers.map((h) => (
                    <tr key={h}>
                      <td><b>{h}</b></td>
                      <td>
                        <select
                          value={mapping[h] ?? SKIP}
                          onChange={(e) => {
                            const v = e.target.value
                            if (v === '__create__') startCreateField(h)
                            else setMapping((m) => ({ ...m, [h]: v }))
                          }}
                        >
                          <option value={SKIP}>— skip —</option>
                          {fields.map((f) => (
                            <option key={f.key} value={f.key}>
                              {f.label} ({f.type})
                            </option>
                          ))}
                          <option value={TAGS}>Tags (comma-separated)</option>
                          <option value="__create__">＋ create new field…</option>
                        </select>
                        {creatingFor === h && (
                          <div className="create-field">
                            <input
                              placeholder="Field label"
                              value={draft.label}
                              onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
                            />
                            <select
                              value={draft.type}
                              onChange={(e) => setDraft((d) => ({ ...d, type: e.target.value as FieldType }))}
                            >
                              {FIELD_TYPES.map((t) => (
                                <option key={t} value={t}>{t === 'numbered_text' ? 'Numbered text' : t}</option>
                              ))}
                            </select>
                            {draft.type === 'select' && (
                              <input
                                placeholder="options, comma separated"
                                value={draft.options}
                                onChange={(e) => setDraft((d) => ({ ...d, options: e.target.value }))}
                              />
                            )}
                            <button type="button" onClick={() => createField(h)}>Add</button>
                            <button type="button" className="secondary" onClick={() => setCreatingFor(null)}>Cancel</button>
                          </div>
                        )}
                      </td>
                      <td className="muted">{String(rows[0]?.[h] ?? '')}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {cat && (
            <div className="card">
              <button onClick={runImport} disabled={busy || mappedCount === 0}>
                {busy ? 'Importing…' : `Import ${rows.length} rows (${mappedCount} columns mapped)`}
              </button>
            </div>
          )}
        </>
      )}

      {error && <div className="error">{error}</div>}
      {result && <div className="import-ok">{result}</div>}
    </div>
  )
}
