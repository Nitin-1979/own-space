import { useEffect, useMemo, useState } from 'react'
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { categoriesApi, entriesApi, type Category, type Entry } from '../api'

type Metric = 'count' | 'sum' | 'avg'
type ChartType = 'bar' | 'line' | 'pie'

const COLORS = [
  '#6d8bff', '#5ad1b0', '#ffb454', '#ff6b6b', '#b78bff',
  '#4fc3f7', '#f06292', '#aed581', '#ffd54f', '#a1887f',
]
const SUBCATEGORY = '__subcategory__'

export default function Analytics() {
  const [cats, setCats] = useState<Category[]>([])
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [descendants, setDescendants] = useState(true)
  const [dimension, setDimension] = useState('')
  const [metric, setMetric] = useState<Metric>('count')
  const [valueField, setValueField] = useState('')
  const [chart, setChart] = useState<ChartType>('bar')
  const [entries, setEntries] = useState<Entry[]>([])
  const [error, setError] = useState<string | null>(null)

  const catById = useMemo(() => new Map(cats.map((c) => [c.id, c])), [cats])
  const cat = categoryId != null ? catById.get(categoryId) : undefined

  useEffect(() => {
    categoriesApi.list().then((cs) => {
      setCats(cs)
      if (cs.length && categoryId == null) setCategoryId(cs[0].id)
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const dimFields = useMemo(
    () => (cat?.fields ?? []).filter((f) => ['select', 'text', 'date'].includes(f.type)),
    [cat],
  )
  const numFields = useMemo(
    () => (cat?.fields ?? []).filter((f) => f.type === 'number'),
    [cat],
  )

  useEffect(() => {
    setDimension(SUBCATEGORY)
    setValueField(numFields[0]?.key ?? '')
    setMetric('count')
  }, [cat?.id, numFields])

  useEffect(() => {
    if (categoryId == null) return
    let cancelled = false
    entriesApi
      .list(categoryId, descendants)
      .then((es) => !cancelled && (setEntries(es), setError(null)))
      .catch((e) => !cancelled && setError((e as Error).message))
    return () => {
      cancelled = true
    }
  }, [categoryId, descendants])

  const dimFieldDef = cat?.fields.find((f) => f.key === dimension)

  function bucketOf(entry: Entry): string {
    if (dimension === SUBCATEGORY) {
      return catById.get(entry.category_id)?.name ?? `#${entry.category_id}`
    }
    const raw = entry.data[dimension]
    if (raw == null || raw === '') return '(none)'
    if (dimFieldDef?.type === 'date') return String(raw).slice(0, 7)
    return String(raw)
  }

  const data = useMemo(() => {
    const groups: Record<string, { sum: number; count: number }> = {}
    for (const entry of entries) {
      const k = bucketOf(entry)
      const g = (groups[k] ??= { sum: 0, count: 0 })
      g.count += 1
      if (metric !== 'count' && valueField) {
        const v = Number(entry.data[valueField])
        if (!Number.isNaN(v)) g.sum += v
      }
    }
    const rows = Object.entries(groups).map(([name, g]) => ({
      name,
      value:
        metric === 'count' ? g.count : metric === 'sum' ? g.sum : g.count ? +(g.sum / g.count).toFixed(2) : 0,
    }))
    if (dimFieldDef?.type === 'date') rows.sort((a, b) => a.name.localeCompare(b.name))
    else rows.sort((a, b) => b.value - a.value)
    return rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, dimension, metric, valueField, catById])

  const metricLabel =
    metric === 'count'
      ? 'Count'
      : `${metric === 'sum' ? 'Total' : 'Average'} ${numFields.find((f) => f.key === valueField)?.label ?? ''}`
  const dimLabel = dimension === SUBCATEGORY ? 'Subcategory' : (dimFieldDef?.label ?? dimension)

  return (
    <div>
      <h1>📊 Analytics</h1>
      <p className="muted">Visualize a category's entries by any field or subcategory.</p>

      <div className="card controls">
        <label className="field">
          <span>Category</span>
          <select
            value={categoryId ?? ''}
            onChange={(e) => setCategoryId(Number(e.target.value))}
          >
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Group by</span>
          <select value={dimension} onChange={(e) => setDimension(e.target.value)}>
            <option value={SUBCATEGORY}>Subcategory</option>
            {dimFields.map((f) => (
              <option key={f.key} value={f.key}>
                {f.label}
                {f.type === 'date' ? ' (by month)' : ''}
              </option>
            ))}
          </select>
        </label>

        <label className="field">
          <span>Metric</span>
          <select value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
            <option value="count">Count</option>
            <option value="sum" disabled={numFields.length === 0}>
              Sum
            </option>
            <option value="avg" disabled={numFields.length === 0}>
              Average
            </option>
          </select>
        </label>

        {metric !== 'count' && (
          <label className="field">
            <span>Of</span>
            <select value={valueField} onChange={(e) => setValueField(e.target.value)}>
              {numFields.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="field">
          <span>Chart</span>
          <select value={chart} onChange={(e) => setChart(e.target.value as ChartType)}>
            <option value="bar">Bar</option>
            <option value="line">Line</option>
            <option value="pie">Pie</option>
          </select>
        </label>

        <label className="field field-checkbox">
          <input
            type="checkbox"
            checked={descendants}
            onChange={(e) => setDescendants(e.target.checked)}
          />
          <span>include subcategories</span>
        </label>
      </div>

      {error && <div className="error">{error}</div>}

      <div className="card">
        <h3>
          {metricLabel} by {dimLabel}
        </h3>
        {data.length === 0 ? (
          <p className="muted">No entries to chart yet.</p>
        ) : (
          <div style={{ width: '100%', height: 380 }}>
            <ResponsiveContainer>
              {chart === 'bar' ? (
                <BarChart data={data} margin={{ top: 10, right: 20, bottom: 40, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a2f3a" />
                  <XAxis dataKey="name" stroke="#8a92a6" angle={-25} textAnchor="end" height={60} interval={0} />
                  <YAxis stroke="#8a92a6" />
                  <Tooltip contentStyle={{ background: '#171a23', border: '1px solid #2a2f3a' }} />
                  <Bar dataKey="value" name={metricLabel} radius={[4, 4, 0, 0]}>
                    {data.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Bar>
                </BarChart>
              ) : chart === 'line' ? (
                <LineChart data={data} margin={{ top: 10, right: 20, bottom: 40, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a2f3a" />
                  <XAxis dataKey="name" stroke="#8a92a6" angle={-25} textAnchor="end" height={60} interval={0} />
                  <YAxis stroke="#8a92a6" />
                  <Tooltip contentStyle={{ background: '#171a23', border: '1px solid #2a2f3a' }} />
                  <Line type="monotone" dataKey="value" name={metricLabel} stroke="#6d8bff" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              ) : (
                <PieChart>
                  <Tooltip contentStyle={{ background: '#171a23', border: '1px solid #2a2f3a' }} />
                  <Legend />
                  <Pie data={data} dataKey="value" nameKey="name" outerRadius={130} label>
                    {data.map((_, i) => (
                      <Cell key={i} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                </PieChart>
              )}
            </ResponsiveContainer>
          </div>
        )}
      </div>
    </div>
  )
}
