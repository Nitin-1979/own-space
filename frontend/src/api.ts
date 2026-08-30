// API client for own-space: a tree of categories (with custom fields) + entries.

async function req<T>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(`/api${path}`, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
  })
  if (!res.ok) {
    let detail = res.statusText
    try {
      const body = await res.json()
      detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch {
      /* ignore */
    }
    throw new Error(`${res.status}: ${detail}`)
  }
  if (res.status === 204) return undefined as T
  return res.json() as Promise<T>
}

export type FieldType =
  | 'text'
  | 'textarea'
  | 'numbered_text'
  | 'number'
  | 'date'
  | 'select'
  | 'checkbox'
  | 'rating'
  | 'color'

export interface FieldDef {
  key: string
  label: string
  type: FieldType
  options: string[]
  required: boolean
}

export interface Category {
  id: number
  name: string
  parent_id: number | null
  icon: string | null
  color: string | null
  act_like: string | null
  fields: FieldDef[]
  encrypted: boolean
  kdf_salt: string | null
  key_check: string | null
  created_at: string
  updated_at: string
}

export interface CategoryNode extends Category {
  children: CategoryNode[]
}

export interface Entry {
  id: number
  category_id: number
  data: Record<string, any>
  tags: string[]
  created_at: string
  updated_at: string
}

export const categoriesApi = {
  list: () => req<Category[]>('/categories'),
  tree: () => req<CategoryNode[]>('/categories/tree'),
  get: (id: number) => req<Category>(`/categories/${id}`),
  create: (data: Partial<Category>) =>
    req<Category>('/categories', { method: 'POST', body: JSON.stringify(data) }),
  update: (id: number, data: Partial<Category>) =>
    req<Category>(`/categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) }),
  remove: (id: number) => req<void>(`/categories/${id}`, { method: 'DELETE' }),
}

export const entriesApi = {
  list: (categoryId?: number, descendants = false) => {
    const qs = new URLSearchParams()
    if (categoryId != null) qs.set('category_id', String(categoryId))
    if (descendants) qs.set('descendants', 'true')
    const q = qs.toString()
    return req<Entry[]>(`/entries${q ? `?${q}` : ''}`)
  },
  create: (categoryId: number, data: Record<string, any>, tags: string[] = []) =>
    req<Entry>('/entries', {
      method: 'POST',
      body: JSON.stringify({ category_id: categoryId, data, tags }),
    }),
  update: (id: number, patch: { data?: Record<string, any>; tags?: string[] }) =>
    req<Entry>(`/entries/${id}`, {
      method: 'PATCH',
      body: JSON.stringify(patch),
    }),
  remove: (id: number) => req<void>(`/entries/${id}`, { method: 'DELETE' }),
}

// Flatten a category tree into indented rows (for pickers / breadcrumbs).
export function flattenTree(
  nodes: CategoryNode[],
  depth = 0,
): { node: CategoryNode; depth: number }[] {
  const out: { node: CategoryNode; depth: number }[] = []
  for (const n of nodes) {
    out.push({ node: n, depth })
    if (n.children?.length) out.push(...flattenTree(n.children, depth + 1))
  }
  return out
}

// Which fields get locked (encrypted) in a password-protected category.
export function lockableKeys(fields: FieldDef[]): string[] {
  return fields
    .filter((f) => f.type === 'textarea' || f.type === 'numbered_text')
    .map((f) => f.key)
}
