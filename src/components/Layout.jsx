import { useCallback, useEffect, useState } from "react";
import {
  Layers,
  Library,
  LogOut,
  Search,
  User,
  Users,
} from "lucide-react";
import { supabase } from "../lib/supabase";

const PAYPAL_URL = "https://paypal.me/shangchi5"; // <-- sostituisci con il tuo link PayPal.me

const NAV_ITEMS = [
  { id: "decks", label: "Decks", icon: Layers },
  { id: "groups", label: "Groups", icon: Users },
  { id: "collection", label: "Collection", icon: Library },
  { id: "search", label: "Explore", icon: Search },
  { id: "profile", label: "Profile", icon: User },
];

export default function Layout({
  activeTab,
  onChangeTab,
  userId,
  onLogout,
  children,
}) {
  const [resolvedUid, setResolvedUid] = useState(userId || null);
  const [notifCount, setNotifCount] = useState(0);

  useEffect(() => {
    if (userId) {
      setResolvedUid(userId);
      return;
    }
    let active = true;
    supabase.auth.getUser().then(({ data }) => {
      if (active && data?.user?.id) {
        setResolvedUid(data.user.id);
      }
    });
    return () => {
      active = false;
    };
  }, [userId]);

  const loadNotifCount = useCallback(async () => {
    if (!resolvedUid) return;
    const [{ count: fCount }, { count: gCount }] = await Promise.all([
      supabase
        .from("friendships")
        .select("id", { count: "exact", head: true })
        .eq("addressee_id", resolvedUid)
        .eq("status", "pending"),
      supabase
        .from("group_invitations")
        .select("id", { count: "exact", head: true })
        .eq("invitee_id", resolvedUid)
        .eq("status", "pending"),
    ]);
    setNotifCount((fCount || 0) + (gCount || 0));
  }, [resolvedUid]);

  useEffect(() => {
    loadNotifCount();
  }, [loadNotifCount, activeTab]);

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar">
        {/* ============================================================
            LOGO TRASPARENTE: regola qui dimensioni e spaziatura
           ============================================================ */}
        <div
          className="brand"
          style={{
            justifyContent: "center",
            padding: "0 0 14px",
            overflow: "visible",
          }}
        >
          <img
            src="/logo-transparent.png"
            alt="LotusStat"
            style={{
              width: 350,          // <-- ora puoi salire quanto vuoi (es. 230, 260, 290)
              maxWidth: "none",    // <-- toglie il blocco dei 190px
              height: "auto",
              objectFit: "contain",
              display: "block",
              marginTop: -40,      // <-- taglia eventuale spazio vuoto trasparente sopra
              marginBottom: -30,   // <-- avvicina la linea separatrice sotto
            }}
          />
        </div>

        <nav className="nav-list">
          {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={`nav-item ${activeTab === id ? "active" : ""}`}
              onClick={() => onChangeTab(id)}
            >
              <span
                style={{
                  position: "relative",
                  display: "inline-flex",
                  alignItems: "center",
                  justifyContent: "center",
                  flexShrink: 0,
                }}
              >
                <Icon size={18} />
                {id === "profile" && notifCount > 0 && (
                  <span
                    title={`${notifCount} notifications`}
                    style={{
                      position: "absolute",
                      top: -3,
                      right: -4,
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      background: "#ef4444",
                      boxShadow: "0 0 0 2px var(--surface)",
                      pointerEvents: "none",
                    }}
                  />
                )}
              </span>
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="sidebar-footer-actions">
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

            <button
              type="button"
              className="btn danger"
              style={{ width: "100%" }}
              onClick={onLogout}
            >
              <LogOut size={16} />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">{children}</main>

      {/* Mobile Bottom Nav */}
      <nav
        className="bottom-nav"
        style={{ gridTemplateColumns: "repeat(5, 1fr)" }}
      >
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`bottom-nav-btn ${activeTab === id ? "active" : ""}`}
            onClick={() => onChangeTab(id)}
          >
            <span
              style={{
                position: "relative",
                display: "inline-flex",
                alignItems: "center",
                justifyContent: "center",
              }}
            >
              <Icon size={20} />
              {id === "profile" && notifCount > 0 && (
                <span
                  style={{
                    position: "absolute",
                    top: -2,
                    right: -4,
                    width: 8,
                    height: 8,
                    borderRadius: "50%",
                    background: "#ef4444",
                    boxShadow: "0 0 0 2px var(--surface)",
                    pointerEvents: "none",
                  }}
                />
              )}
            </span>
            <span>{label}</span>
          </button>
        ))}
      </nav>
    </div>
  );
}