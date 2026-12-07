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
        <div className="brand">
          <img
            src="/icon.png"
            alt="LotusStat"
            style={{ width: 28, height: 28, borderRadius: 6, objectFit: "cover" }}
          />
          <h1>LotusStat</h1>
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