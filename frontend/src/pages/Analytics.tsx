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
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { categoriesApi, entriesApi, type Category, type Entry } from '../api'

type Metric = 'count' | 'sum' | 'avg' | 'min' | 'max' | 'individual'
type ChartType = 'bar' | 'line' | 'pie'

const COLORS = [
  '#6d8bff', '#5ad1b0', '#ffb454', '#ff6b6b', '#b78bff',
  '#4fc3f7', '#f06292', '#aed581', '#ffd54f', '#a1887f',
]
const SUBCATEGORY = '__subcategory__'
const TAG = '__tag__'

type Granularity = 'day' | 'week' | 'month' | 'year'

// Monday-based week start (YYYY-MM-DD) for a given ISO date.
function weekStart(iso: string): string {
  const d = new Date(iso + 'T00:00:00')
  const dow = (d.getDay() + 6) % 7 // 0 = Monday
  d.setDate(d.getDate() - dow)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

export default function Analytics() {
  const [cats, setCats] = useState<Category[]>([])
  const [categoryId, setCategoryId] = useState<number | null>(null)
  const [descendants, setDescendants] = useState(true)
  const [xAxis, setXAxis] = useState('')
  const [granularity, setGranularity] = useState<Granularity>('month')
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

  // X-axis candidates: subcategory, tag, and select/text/date/color fields.
  const dimFields = useMemo(
    () => (cat?.fields ?? []).filter((f) => ['select', 'text', 'date', 'color'].includes(f.type)),
    [cat],
  )
  // Y-axis value candidates: number and rating fields.
  const numFields = useMemo(
    () => (cat?.fields ?? []).filter((f) => f.type === 'number' || f.type === 'rating'),
    [cat],
  )

  useEffect(() => {
    setXAxis(SUBCATEGORY)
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

  const xFieldDef = cat?.fields.find((f) => f.key === xAxis)
  const xIsColor = xFieldDef?.type === 'color'

  function xBucket(entry: Entry): string {
    if (xAxis === SUBCATEGORY) return catById.get(entry.category_id)?.name ?? `#${entry.category_id}`
    const raw = entry.data[xAxis]
    if (raw == null || raw === '') return '(none)'
    if (xFieldDef?.type === 'date') {
      const s = String(raw).slice(0, 10)
      if (granularity === 'day') return s
      if (granularity === 'year') return s.slice(0, 4)
      if (granularity === 'week') return weekStart(s)
      return s.slice(0, 7) // month
    }
    return String(raw)
  }

  const data = useMemo(() => {
    const b: Record<string, { count: number; sum: number; min: number; max: number }> = {}
    const bump = (key: string, entry: Entry) => {
      const g = (b[key] ??= { count: 0, sum: 0, min: Infinity, max: -Infinity })
      g.count += 1
      if (metric !== 'count' && valueField) {
        const v = Number(entry.data[valueField])
        if (!Number.isNaN(v)) {
          g.sum += v
          g.min = Math.min(g.min, v)
          g.max = Math.max(g.max, v)
        }
      }
    }
    for (const entry of entries) {
      if (xAxis === TAG) {
        const tags = entry.tags ?? []
        if (tags.length === 0) bump('(untagged)', entry)
        else tags.forEach((t) => bump(t, entry))
      } else {
        bump(xBucket(entry), entry)
      }
    }
    const rows = Object.entries(b).map(([name, g]) => ({
      name,
      value:
        metric === 'count'
          ? g.count
          : metric === 'sum'
            ? +g.sum.toFixed(2)
            : metric === 'avg'
              ? g.count ? +(g.sum / g.count).toFixed(2) : 0
              : metric === 'min'
                ? g.min === Infinity ? 0 : g.min
                : g.max === -Infinity ? 0 : g.max,
    }))
    if (xFieldDef?.type === 'date') rows.sort((a, b2) => a.name.localeCompare(b2.name))
    else rows.sort((a, b2) => b2.value - a.value)
    return rows
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, xAxis, metric, valueField, granularity, catById])

  // Individual (non-aggregated) points: one per entry (per tag when X = Tag).
  const colorFieldKey = useMemo(() => cat?.fields.find((f) => f.type === 'color')?.key, [cat])
  const points = useMemo(() => {
    if (metric !== 'individual' || !valueField) return []
    const out: { name: string; value: number; color?: string }[] = []
    for (const e of entries) {
      const v = Number(e.data[valueField])
      if (Number.isNaN(v)) continue
      const color = colorFieldKey ? e.data[colorFieldKey] : undefined
      if (xAxis === TAG) {
        const tags = e.tags ?? []
        if (tags.length === 0) out.push({ name: '(untagged)', value: v, color })
        else tags.forEach((t) => out.push({ name: t, value: v, color }))
      } else {
        out.push({ name: xBucket(e), value: v, color })
      }
    }
    if (xFieldDef?.type === 'date') out.sort((a, b) => a.name.localeCompare(b.name))
    return out
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entries, xAxis, valueField, granularity, metric, colorFieldKey, catById])

  const valLabel = numFields.find((f) => f.key === valueField)?.label ?? ''
  const yLabel =
    metric === 'count'
      ? 'Count of entries'
      : metric === 'individual'
        ? `Each ${valLabel}`
        : `${metric[0].toUpperCase()}${metric.slice(1)} of ${valLabel}`
  const xLabel =
    xAxis === SUBCATEGORY
      ? 'Subcategory'
      : xAxis === TAG
        ? 'Tag'
        : xFieldDef
          ? xFieldDef.label + (xFieldDef.type === 'date' ? ` (by ${granularity})` : '')
          : xAxis
  const cellColor = (name: string, i: number) =>
    xIsColor && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(name) ? name : COLORS[i % COLORS.length]

  return (
    <div>
      <h1>📊 Analytics</h1>
      <p className="muted">Choose what to plot: an X axis, a Y axis (metric), and a chart type.</p>

      <div className="card controls">
        <label className="field">
          <span>Data (category)</span>
          <select value={categoryId ?? ''} onChange={(e) => setCategoryId(Number(e.target.value))}>
            {cats.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </label>

        <label className="field field-checkbox">
          <input type="checkbox" checked={descendants} onChange={(e) => setDescendants(e.target.checked)} />
          <span>include subcategories</span>
        </label>

        <div className="axis-group">
          <div className="axis-title">X axis</div>
          <label className="field">
            <span>Group by</span>
            <select value={xAxis} onChange={(e) => setXAxis(e.target.value)}>
              <option value={SUBCATEGORY}>Subcategory</option>
              <option value={TAG}>Tag</option>
              {dimFields.map((f) => (
                <option key={f.key} value={f.key}>
                  {f.label}
                </option>
              ))}
            </select>
          </label>
          {xFieldDef?.type === 'date' && (
            <label className="field">
              <span>Granularity</span>
              <select value={granularity} onChange={(e) => setGranularity(e.target.value as Granularity)}>
                <option value="day">Day</option>
                <option value="week">Week</option>
                <option value="month">Month</option>
                <option value="year">Year</option>
              </select>
            </label>
          )}
        </div>

        <div className="axis-group">
          <div className="axis-title">Y axis</div>
          <label className="field">
            <span>Measure</span>
            <select value={metric} onChange={(e) => setMetric(e.target.value as Metric)}>
              <option value="count">Count</option>
              <option value="sum" disabled={numFields.length === 0}>Sum</option>
              <option value="avg" disabled={numFields.length === 0}>Average</option>
              <option value="min" disabled={numFields.length === 0}>Min</option>
              <option value="max" disabled={numFields.length === 0}>Max</option>
              <option value="individual" disabled={numFields.length === 0}>Individual values</option>
            </select>
          </label>
          {metric !== 'count' && (
            <label className="field">
              <span>of field</span>
              <select value={valueField} onChange={(e) => setValueField(e.target.value)}>
                {numFields.map((f) => (
                  <option key={f.key} value={f.key}>
                    {f.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>

        <label className="field">
          <span>Chart</span>
          <select value={chart} onChange={(e) => setChart(e.target.value as ChartType)}>
            <option value="bar">Bar</option>
            <option value="line">Line</option>
            <option value="pie">Pie</option>
          </select>
        </label>
      </div>

      {error && <div className="error">{error}</div>}

      <div className="card">
        <h3>
          {yLabel} by {xLabel}
        </h3>
        {(metric === 'individual' ? points.length === 0 : data.length === 0) ? (
          <p className="muted">No entries to chart yet.</p>
        ) : (
          <div style={{ width: '100%', height: 380 }}>
            <ResponsiveContainer>
              {metric === 'individual' ? (
                <ScatterChart margin={{ top: 10, right: 20, bottom: 40, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a2f3a" />
                  <XAxis dataKey="name" type="category" stroke="#8a92a6" angle={-25} textAnchor="end" height={60} interval={0} />
                  <YAxis dataKey="value" type="number" stroke="#8a92a6" />
                  <Tooltip
                    contentStyle={{ background: '#171a23', border: '1px solid #2a2f3a' }}
                    cursor={{ strokeDasharray: '3 3' }}
                  />
                  <Scatter data={points} fill="#6d8bff">
                    {points.map((p, i) => (
                      <Cell
                        key={i}
                        fill={p.color && /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(p.color) ? p.color : '#6d8bff'}
                      />
                    ))}
                  </Scatter>
                </ScatterChart>
              ) : chart === 'bar' ? (
                <BarChart data={data} margin={{ top: 10, right: 20, bottom: 40, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a2f3a" />
                  <XAxis dataKey="name" stroke="#8a92a6" angle={-25} textAnchor="end" height={60} interval={0} />
                  <YAxis stroke="#8a92a6" />
                  <Tooltip contentStyle={{ background: '#171a23', border: '1px solid #2a2f3a' }} />
                  <Bar dataKey="value" name={yLabel} radius={[4, 4, 0, 0]}>
                    {data.map((d, i) => (
                      <Cell key={i} fill={cellColor(d.name, i)} />
                    ))}
                  </Bar>
                </BarChart>
              ) : chart === 'line' ? (
                <LineChart data={data} margin={{ top: 10, right: 20, bottom: 40, left: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#2a2f3a" />
                  <XAxis dataKey="name" stroke="#8a92a6" angle={-25} textAnchor="end" height={60} interval={0} />
                  <YAxis stroke="#8a92a6" />
                  <Tooltip contentStyle={{ background: '#171a23', border: '1px solid #2a2f3a' }} />
                  <Line type="monotone" dataKey="value" name={yLabel} stroke="#6d8bff" strokeWidth={2} dot={{ r: 3 }} />
                </LineChart>
              ) : (
                <PieChart>
                  <Tooltip contentStyle={{ background: '#171a23', border: '1px solid #2a2f3a' }} />
                  <Legend />
                  <Pie data={data} dataKey="value" nameKey="name" outerRadius={130} label>
                    {data.map((d, i) => (
                      <Cell key={i} fill={cellColor(d.name, i)} />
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
