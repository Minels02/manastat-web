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
const PAYPAL_URL = "https://paypal.me/shangchi5";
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
        <a
          href={PAYPAL_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="sidebar-support-btn"
          title="Support LotusStat on PayPal"
        >
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            aria-hidden="true"
          >
            <path d="M18 8h1a4 4 0 0 1 0 8h-1" />
            <path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z" />
            <line x1="6" y1="1" x2="6" y2="4" />
            <line x1="10" y1="1" x2="10" y2="4" />
            <line x1="14" y1="1" x2="14" y2="4" />
          </svg>
          <span>Support Project</span>
        </a>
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