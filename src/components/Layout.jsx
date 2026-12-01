import {
  Layers,
  Library,
  Search,
  Users,
  ScanLine,
  User,
  LogOut,
} from "lucide-react";

const NAV_ITEMS = [
  { id: "decks", label: "Mazzi", icon: Layers },
  { id: "groups", label: "Gruppi", icon: Users },
  { id: "collection", label: "Collezione", icon: Library },
  { id: "search", label: "Esplora", icon: Search },
  { id: "profile", label: "Profilo", icon: User },
];

export default function Layout({ activeTab, onChangeTab, userEmail, onLogout, children }) {
  return (
    <div className="app-shell">
      {/* Sidebar Desktop */}
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-dot" />
          <h1>ManaStat</h1>
        </div>

        <nav className="nav-list">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`nav-item ${activeTab === id ? "active" : ""}`}
              onClick={() => onChangeTab(id)}
            >
              <Icon size={18} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-pill" title={userEmail}>{userEmail}</div>
          <button type="button" className="btn danger" onClick={onLogout}>
            <LogOut size={16} />
            <span>Esci</span>
          </button>
        </div>
      </aside>

      {/* Contenuto principale */}
      <main className="main-content">{children}</main>

      {/* Barra inferiore Mobile */}
      <nav className="bottom-nav">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`bottom-nav-btn ${activeTab === id ? "active" : ""}`}
            onClick={() => onChangeTab(id)}
          >
            <Icon size={20} />
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}