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
  { id: "decks", label: "Decks", icon: Layers },
  { id: "groups", label: "Groups", icon: Users },
  { id: "collection", label: "Collection", icon: Library },
  { id: "search", label: "Explore", icon: Search },
  { id: "profile", label: "Profile", icon: User },
];

export default function Layout({ activeTab, onChangeTab, userEmail, onLogout, children }) {
  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar">
        <div className="brand" style={{ paddingLeft: 0, marginLeft: -3 }}>
          <img
            src="/icon-transparent.png"
            alt="LotusStat"
            style={{ width: 80, height: 80, borderRadius: 8, objectFit: "cover" }}
          />
          <h1 style={{ fontSize: "1.35rem" }}>LotusStat</h1>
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
          <button type="button" className="btn danger" onClick={onLogout}>
            <LogOut size={16} />
            <span>Logout</span>
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">{children}</main>

      {/* Mobile Bottom Bar */}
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