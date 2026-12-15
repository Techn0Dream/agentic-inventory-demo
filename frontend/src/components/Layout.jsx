import { NavLink, Outlet } from 'react-router-dom';
import { IS_MOCK } from '../api.js';
import { useAuth } from '../context/AuthContext.jsx';

const NAV_ITEMS = [
  { to: '/dashboard', label: 'Dashboard', permission: 'dashboard:build' },
  { to: '/products', label: 'Products', permission: 'products:read' },
  { to: '/inventory', label: 'Inventory', permission: 'inventory:read' },
  { to: '/sales', label: 'Sales', permission: 'sales:read' },
  { to: '/import-export', label: 'Import / Export', permission: 'export:run' },
  { to: '/prompt', label: 'Prompt', permission: null },
  { to: '/audit', label: 'Audit', permission: 'audit:read' },
];

export function Layout() {
  const { user, logout, can } = useAuth();

  const visibleNav = NAV_ITEMS.filter((item) => !item.permission || can(item.permission));

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div>
          <div className="sidebar-brand">
            <div className="sidebar-brand-title">Inventory Admin</div>
            <div className="sidebar-brand-sub">
              {IS_MOCK ? 'Mock Mode (VITE_MOCK)' : 'Connected to /api'}
            </div>
          </div>

          <nav className="nav-list" aria-label="Main navigation">
            {visibleNav.map((item) => (
              <NavLink
                key={item.to}
                to={item.to}
                className={({ isActive }) => `nav-link${isActive ? ' active' : ''}`}
              >
                <span>{item.label}</span>
              </NavLink>
            ))}
          </nav>
        </div>

        <div className="sidebar-footer">
          {user && (
            <div className="user-box">
              <div className="user-name">{user.name || user.email}</div>
              <div className="user-email">{user.email}</div>
              <div style={{ marginTop: 6 }}>
                <span className="badge">{user.role}</span>
              </div>
            </div>
          )}
          <button type="button" className="btn btn-sm" onClick={logout}>
            Sign out
          </button>
        </div>
      </aside>

      <main className="main-area">
        <Outlet />
      </main>
    </div>
  );
}
