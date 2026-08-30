import { useState } from 'react'
import { categoriesApi, type Category, type FieldDef, type FieldType } from '../api'
import { ACT_LIKE_PRESETS, getPreset } from '../actLike'
import { deriveKey, generateSalt, makeKeyCheck } from '../crypto'
import { useKeyVault } from './KeyVault'
import { IconPicker } from './IconPicker'

const FIELD_TYPES: FieldType[] = [
  'text',
  'textarea',
  'numbered_text',
  'number',
  'date',
  'select',
  'checkbox',
  'rating',
  'color',
]

function slugify(label: string): string {
  return (
    label
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '') || 'field'
  )
}

interface DraftField extends FieldDef {
  _optionsText: string // comma-separated options while editing
}

function toDraft(f: FieldDef): DraftField {
  return { ...f, _optionsText: (f.options ?? []).join(', ') }
}

function emptyField(): DraftField {
  return { key: '', label: '', type: 'text', options: [], required: false, _optionsText: '' }
}

export function CategoryForm({
  initial,
  parentId = null,
  onSaved,
  onCancel,
}: {
  initial?: Category | null
  parentId?: number | null
  onSaved: (cat: Category) => void
  onCancel?: () => void
}) {
  const vault = useKeyVault()
  const editing = !!initial
  const [name, setName] = useState(initial?.name ?? '')
  const [icon, setIcon] = useState<string | null>(initial?.icon ?? null)
  const [color, setColor] = useState(initial?.color ?? '#6d8bff')
  const [actLike, setActLike] = useState<string>(initial?.act_like ?? 'plain')
  const [fields, setFields] = useState<DraftField[]>(
    (initial?.fields ?? []).map(toDraft),
  )
  const [protect, setProtect] = useState(false)
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [dragIndex, setDragIndex] = useState<number | null>(null)

  // Apply an "Act Like" preset: sets the behavior and (optionally) seeds fields.
  function chooseActLike(key: string) {
    setActLike(key)
    const preset = getPreset(key)
    if (!preset || preset.fields.length === 0) return
    const seed = () =>
      setFields(
        preset.fields.map((f) => ({
          key: slugify(f.label),
          label: f.label,
          type: f.type,
          options: f.options ?? [],
          required: !!f.required,
          _optionsText: (f.options ?? []).join(', '),
        })),
      )
    if (fields.length === 0) seed()
    else if (
      confirm(`Replace the current fields with the “${preset.label}” template?`)
    )
      seed()
  }

  function updateField(i: number, patch: Partial<DraftField>) {
    setFields((fs) => fs.map((f, idx) => (idx === i ? { ...f, ...patch } : f)))
  }
  function removeField(i: number) {
    setFields((fs) => fs.filter((_, idx) => idx !== i))
  }
  function reorderField(from: number, to: number) {
    setFields((fs) => {
      if (from === to || from < 0 || to < 0 || from >= fs.length || to >= fs.length) return fs
      const next = [...fs]
      const [moved] = next.splice(from, 1)
      next.splice(to, 0, moved)
      return next
    })
  }
  function addField() {
    setFields((fs) => [...fs, emptyField()])
  }

  function buildFields(): FieldDef[] {
    const seen = new Set<string>()
    return fields
      .filter((f) => f.label.trim())
      .map((f) => {
        let key = f.key || slugify(f.label)
        while (seen.has(key)) key += '_'
        seen.add(key)
        return {
          key,
          label: f.label.trim(),
          type: f.type,
          options:
            f.type === 'select'
              ? f._optionsText.split(',').map((o) => o.trim()).filter(Boolean)
              : [],
          required: f.required,
        }
      })
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault()
    if (!name.trim()) return
    if (!editing && protect && !password) {
      setError('Enter a password, or untick “password-protect”.')
      return
    }
    setBusy(true)
    try {
      const payload: Partial<Category> = {
        name: name.trim(),
        icon,
        color,
        act_like: actLike,
        fields: buildFields(),
      }
      let saved: Category
      if (editing) {
        saved = await categoriesApi.update(initial!.id, payload)
      } else {
        payload.parent_id = parentId
        if (protect) {
          const salt = generateSalt()
          const key = await deriveKey(password, salt)
          payload.encrypted = true
          payload.kdf_salt = salt
          payload.key_check = await makeKeyCheck(key)
        }
        saved = await categoriesApi.create(payload)
        if (protect) await vault.unlock(saved, password)
      }
      onSaved(saved)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="card form" onSubmit={submit}>
      <h3>{editing ? 'Edit category' : 'New category'}</h3>
      <div className="fields">
        <label className="field">
          <span>
            Name<em className="req">*</em>
          </span>
          <input value={name} onChange={(e) => setName(e.target.value)} required />
        </label>
        <label className="field">
          <span>Symbol</span>
          <IconPicker value={icon} onChange={setIcon} />
        </label>
        <label className="field">
          <span>Color</span>
          <input type="color" value={color} onChange={(e) => setColor(e.target.value)} />
        </label>
      </div>

      <label className="field" style={{ marginTop: 12, maxWidth: 420 }}>
        <span>Act like</span>
        <select value={actLike} onChange={(e) => chooseActLike(e.target.value)}>
          {ACT_LIKE_PRESETS.map((p) => (
            <option key={p.key} value={p.key}>
              {p.icon} {p.label}
            </option>
          ))}
        </select>
        <small className="muted">{getPreset(actLike)?.description}</small>
      </label>

      <h4 className="fb-title">Custom fields for entries</h4>
      <p className="muted fb-hint">
        Define what each entry in this category records. Text-area and Numbered text
        fields get encrypted when the category is password-protected.
      </p>
      <div className="field-builder">
        {fields.length === 0 && (
          <p className="muted">No fields yet — add one (e.g. “Title”, “Amount”, “Date”).</p>
        )}
        {fields.map((f, i) => (
          <div
            className={`fb-row ${dragIndex === i ? 'dragging' : ''} ${
              dragIndex !== null && dragIndex !== i ? 'droptarget' : ''
            }`}
            key={i}
            onDragOver={(e) => {
              if (dragIndex === null) return
              e.preventDefault()
              e.dataTransfer.dropEffect = 'move'
            }}
            onDrop={(e) => {
              e.preventDefault()
              if (dragIndex !== null) reorderField(dragIndex, i)
              setDragIndex(null)
            }}
          >
            <span
              className="fb-drag"
              title="Drag to reorder"
              draggable
              onDragStart={(e) => {
                setDragIndex(i)
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragEnd={() => setDragIndex(null)}
            >
              ⠿
            </span>
            <input
              className="fb-label"
              placeholder="Label"
              value={f.label}
              onChange={(e) => updateField(i, { label: e.target.value })}
            />
            <select
              value={f.type}
              onChange={(e) => updateField(i, { type: e.target.value as FieldType })}
            >
              {FIELD_TYPES.map((t) => (
                <option key={t} value={t}>
                  {t === 'numbered_text' ? 'Numbered text' : t}
                </option>
              ))}
            </select>
            {f.type === 'select' && (
              <input
                className="fb-options"
                placeholder="options, comma separated"
                value={f._optionsText}
                onChange={(e) => updateField(i, { _optionsText: e.target.value })}
              />
            )}
            <label className="fb-req">
              <input
                type="checkbox"
                checked={f.required}
                onChange={(e) => updateField(i, { required: e.target.checked })}
              />
              req
            </label>
            <button type="button" className="link danger" onClick={() => removeField(i)}>
              ✕
            </button>
          </div>
        ))}
        <button type="button" className="secondary" onClick={addField}>
          + Add field
        </button>
      </div>

      {!editing && (
        <>
          <label className="field field-checkbox" style={{ marginTop: 14 }}>
            <input
              type="checkbox"
              checked={protect}
              onChange={(e) => setProtect(e.target.checked)}
            />
            <span>🔒 Password-protect this category</span>
          </label>
          {protect && (
            <label className="field" style={{ maxWidth: 320, marginTop: 8 }}>
              <span>
                Password<em className="req">*</em>
              </span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="never stored — don't forget it"
              />
            </label>
          )}
        </>
      )}

      {error && <div className="error">{error}</div>}

      <div className="form-actions">
        <button type="submit" disabled={busy}>
          {busy ? 'Saving…' : editing ? 'Save' : 'Create'}
        </button>
        {onCancel && (
          <button type="button" className="secondary" onClick={onCancel}>
            Cancel
          </button>
        )}
      </div>
    </form>
  )
}
