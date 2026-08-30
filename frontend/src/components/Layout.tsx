import { useCallback, useEffect, useMemo, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { categoriesApi, type CategoryNode } from '../api'
import { Icon } from './Icon'

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>
}

function TreeNav({
  nodes,
  depth,
  onNavigate,
}: {
  nodes: CategoryNode[]
  depth: number
  onNavigate: () => void
}) {
  return (
    <>
      {nodes.map((n) => (
        <div key={n.id}>
          <NavLink
            to={`/c/${n.id}`}
            className="nav-link"
            style={{ paddingLeft: 12 + depth * 14 }}
            onClick={onNavigate}
          >
            <span className="nav-icon">
              <Icon name={n.icon} size={16} color={n.color ?? '#8a92a6'} />
            </span>
            <span className="nav-label">
              {n.name} {n.encrypted && '🔒'}
            </span>
          </NavLink>
          {n.children?.length > 0 && (
            <TreeNav nodes={n.children} depth={depth + 1} onNavigate={onNavigate} />
          )}
        </div>
      ))}
    </>
  )
}

function findCategory(nodes: CategoryNode[], id: number): CategoryNode | undefined {
  for (const node of nodes) {
    if (node.id === id) return node
    const found = findCategory(node.children ?? [], id)
    if (found) return found
  }
  return undefined
}

export default function Layout() {
  const [tree, setTree] = useState<CategoryNode[]>([])
  const [drawerOpen, setDrawerOpen] = useState(false)
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null)
  const location = useLocation()

  const load = useCallback(async () => {
    try {
      setTree(await categoriesApi.tree())
    } catch {
      setTree([])
    }
  }, [])

  // Reload the tree on navigation so new/renamed categories appear, and close
  // the mobile drawer after every navigation.
  useEffect(() => {
    load()
    setDrawerOpen(false)
  }, [location.pathname, load])

  // Treat the drawer like a native modal: lock page scroll and support Escape.
  useEffect(() => {
    if (!drawerOpen) return
    const previousOverflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false)
    }
    document.addEventListener('keydown', onKey)
    return () => {
      document.body.style.overflow = previousOverflow
      document.removeEventListener('keydown', onKey)
    }
  }, [drawerOpen])

  // Chromium exposes an install prompt when the manifest + service worker are
  // ready. Keep it in the drawer so installation feels like an app setting.
  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      event.preventDefault()
      setInstallPrompt(event as InstallPromptEvent)
    }
    const onInstalled = () => setInstallPrompt(null)
    window.addEventListener('beforeinstallprompt', onBeforeInstall)
    window.addEventListener('appinstalled', onInstalled)
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall)
      window.removeEventListener('appinstalled', onInstalled)
    }
  }, [])

  const installApp = async () => {
    if (!installPrompt) return
    await installPrompt.prompt()
    await installPrompt.userChoice
    setInstallPrompt(null)
  }

  const page = useMemo(() => {
    if (location.pathname === '/analytics') return { label: 'Analytics', icon: '📊' }
    if (location.pathname === '/import') return { label: 'Import', icon: '📥' }
    const match = /^\/c\/(\d+)/.exec(location.pathname)
    if (match) {
      const category = findCategory(tree, Number(match[1]))
      if (category) return { label: category.name, icon: category.icon, color: category.color }
    }
    return { label: 'own space', icon: '🏠' }
  }, [location.pathname, tree])

  const closeDrawer = () => setDrawerOpen(false)

  return (
    <div className={`app ${drawerOpen ? 'drawer-open' : ''}`}>
      <header className="mobile-header">
        <button
          type="button"
          className="mobile-menu-btn"
          aria-label="Open navigation"
          aria-expanded={drawerOpen}
          aria-controls="app-sidebar"
          onClick={() => setDrawerOpen(true)}
        >
          <span />
          <span />
          <span />
        </button>
        <div className="mobile-page-title">
          <span className="mobile-page-icon">
            {typeof page.icon === 'string' && page.icon.includes(':') ? (
              <Icon name={page.icon} size={20} color={page.color ?? '#e6e8ee'} />
            ) : (
              page.icon
            )}
          </span>
          <span>{page.label}</span>
        </div>
        <NavLink to="/" className="mobile-home-btn" aria-label="Dashboard">
          <span className="brand-dot" />
        </NavLink>
      </header>

      <button
        type="button"
        className="drawer-backdrop"
        aria-label="Close navigation"
        tabIndex={drawerOpen ? 0 : -1}
        onClick={closeDrawer}
      />

      <aside id="app-sidebar" className={`sidebar ${drawerOpen ? 'is-open' : ''}`}>
        <div className="sidebar-head">
          <div className="brand">
            <span className="brand-dot" /> own space
          </div>
          <button
            type="button"
            className="drawer-close"
            aria-label="Close navigation"
            onClick={closeDrawer}
          >
            ×
          </button>
        </div>
        <nav className="sidebar-nav">
          <NavLink to="/" end className="nav-link" onClick={closeDrawer}>
            <span className="nav-icon">🏠</span> Dashboard
          </NavLink>
          <NavLink to="/analytics" className="nav-link" onClick={closeDrawer}>
            <span className="nav-icon">📊</span> Analytics
          </NavLink>
          <NavLink to="/import" className="nav-link" onClick={closeDrawer}>
            <span className="nav-icon">📥</span> Import
          </NavLink>
          <div className="nav-sep">Categories</div>
          {tree.length === 0 ? (
            <div className="nav-empty">No categories yet</div>
          ) : (
            <TreeNav nodes={tree} depth={0} onNavigate={closeDrawer} />
          )}
        </nav>
        <div className="sidebar-foot">
          {installPrompt && (
            <button type="button" className="install-app-btn" onClick={installApp}>
              <span>⬇</span> Install app
            </button>
          )}
          <span>your life, your structure</span>
        </div>
      </aside>

      <div className="app-main">
        <main className="content">
          <Outlet />
        </main>
      </div>

      <nav className="mobile-bottom-nav" aria-label="Primary navigation">
        <NavLink to="/" end>
          <span>🏠</span>
          <small>Home</small>
        </NavLink>
        <NavLink to="/analytics">
          <span>📊</span>
          <small>Analytics</small>
        </NavLink>
        <NavLink to="/import">
          <span>📥</span>
          <small>Import</small>
        </NavLink>
        <button type="button" onClick={() => setDrawerOpen(true)}>
          <span>☰</span>
          <small>Categories</small>
        </button>
      </nav>
    </div>
  )
}
