import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { categoriesApi, type Category } from '../api'
import { CategoryForm } from '../components/CategoryForm'
import { Icon } from '../components/Icon'

export default function Dashboard() {
  const navigate = useNavigate()
  const [cats, setCats] = useState<Category[]>([])
  const [adding, setAdding] = useState(false)

  const load = useCallback(async () => {
    setCats(await categoriesApi.list())
  }, [])

  useEffect(() => {
    load()
  }, [load])

  const roots = cats.filter((c) => c.parent_id === null)
  const childCount = (id: number) => cats.filter((c) => c.parent_id === id).length

  return (
    <div>
      <div className="dash-head">
        <div>
          <h1>🏠 own space</h1>
          <p className="muted">Everything about you, organized your way.</p>
        </div>
        <button onClick={() => setAdding((a) => !a)}>
          {adding ? 'Close' : '+ New category'}
        </button>
      </div>

      {adding && (
        <CategoryForm
          parentId={null}
          onSaved={async (c) => {
            setAdding(false)
            await load()
            navigate(`/c/${c.id}`)
          }}
          onCancel={() => setAdding(false)}
        />
      )}

      {roots.length === 0 && !adding ? (
        <div className="card">
          <p className="muted">
            No categories yet. Create your first one — e.g. “Spending”, “Journal”,
            “Gym”, “Movies” — then give it custom fields.
          </p>
        </div>
      ) : (
        <div className="grid">
          {roots.map((c) => (
            <Link key={c.id} to={`/c/${c.id}`} className="card tile">
              <span className="tile-icon">
                <Icon name={c.icon} size={28} color={c.color ?? '#e6e8ee'} />
              </span>
              <div className="tile-body">
                <div className="tile-title">
                  {c.name} {c.encrypted && '🔒'}
                </div>
                <div className="tile-count">
                  {childCount(c.id)} subcategories · {c.fields.length} fields
                </div>
              </div>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
