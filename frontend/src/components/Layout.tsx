import { useCallback, useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { categoriesApi, type CategoryNode } from '../api'
import { Icon } from './Icon'

function TreeNav({ nodes, depth }: { nodes: CategoryNode[]; depth: number }) {
  return (
    <>
      {nodes.map((n) => (
        <div key={n.id}>
          <NavLink
            to={`/c/${n.id}`}
            className="nav-link"
            style={{ paddingLeft: 12 + depth * 14 }}
          >
            <span className="nav-icon">
              <Icon name={n.icon} size={16} color={n.color ?? '#8a92a6'} />
            </span>
            <span className="nav-label">
              {n.name} {n.encrypted && '🔒'}
            </span>
          </NavLink>
          {n.children?.length > 0 && <TreeNav nodes={n.children} depth={depth + 1} />}
        </div>
      ))}
    </>
  )
}

export default function Layout() {
  const [tree, setTree] = useState<CategoryNode[]>([])
  const location = useLocation()

  const load = useCallback(async () => {
    try {
      setTree(await categoriesApi.tree())
    } catch {
      setTree([])
    }
  }, [])

  // Reload the tree on navigation so new/renamed categories appear.
  useEffect(() => {
    load()
  }, [location.pathname, load])

  return (
    <div className="app">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-dot" /> own space
        </div>
        <nav>
          <NavLink to="/" end className="nav-link">
            <span className="nav-icon">🏠</span> Dashboard
          </NavLink>
          <NavLink to="/analytics" className="nav-link">
            <span className="nav-icon">📊</span> Analytics
          </NavLink>
          <div className="nav-sep">Categories</div>
          {tree.length === 0 ? (
            <div className="nav-empty">No categories yet</div>
          ) : (
            <TreeNav nodes={tree} depth={0} />
          )}
        </nav>
        <div className="sidebar-foot">your life, your structure</div>
      </aside>
      <main className="content">
        <Outlet />
      </main>
    </div>
  )
}
