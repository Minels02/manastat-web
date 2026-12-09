import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Check,
  Layers,
  Library,
  LogOut,
  Search,
  User,
  Users,
  X,
} from "lucide-react";
import { supabase } from "../lib/supabase";

const PAYPAL_URL = "https://paypal.me/shangchi5"; // <-- sostituisci con il tuo link PayPal.me

const NAV_ITEMS = [
  { id: "decks", label: "Decks", icon: Layers },
  { id: "collection", label: "Collection", icon: Library },
  { id: "search", label: "Explore", icon: Search },
  { id: "groups", label: "Groups", icon: Users },
  { id: "profile", label: "Profile", icon: User },
];

export default function Layout({
  activeTab,
  onChangeTab,
  userEmail,
  userId,
  onLogout,
  children,
}) {
  const [resolvedUid, setResolvedUid] = useState(userId || null);
  const [friendReqs, setFriendReqs] = useState([]);
  const [groupInvites, setGroupInvites] = useState([]);
  const [showNotifs, setShowNotifs] = useState(false);
  const [loadingNotifs, setLoadingNotifs] = useState(false);
  const [busyId, setBusyId] = useState(null);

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

  const loadNotifications = useCallback(async () => {
    if (!resolvedUid) return;
    setLoadingNotifs(true);
    try {
      const [{ data: fRows }, { data: gRows }] = await Promise.all([
        supabase
          .from("friendships")
          .select("id, requester_id, created_at")
          .eq("addressee_id", resolvedUid)
          .eq("status", "pending"),
        supabase
          .from("group_invitations")
          .select("id, group_id, inviter_id, created_at")
          .eq("invitee_id", resolvedUid)
          .eq("status", "pending"),
      ]);

      const rawFriends = fRows || [];
      const rawGroups = gRows || [];

      const profileIds = new Set();
      rawFriends.forEach((r) => r.requester_id && profileIds.add(r.requester_id));
      rawGroups.forEach((r) => r.inviter_id && profileIds.add(r.inviter_id));

      const groupIds = [
        ...new Set(rawGroups.map((r) => r.group_id).filter(Boolean)),
      ];

      const [profRes, grpRes] = await Promise.all([
        profileIds.size > 0
          ? supabase
              .from("profiles")
              .select("id, nickname")
              .in("id", Array.from(profileIds))
          : Promise.resolve({ data: [] }),
        groupIds.length > 0
          ? supabase.from("groups").select("id, name").in("id", groupIds)
          : Promise.resolve({ data: [] }),
      ]);

      const profMap = new Map(
        (profRes.data || []).map((p) => [
          p.id,
          (p.nickname || "").trim() || p.id.slice(0, 6),
        ])
      );
      const grpMap = new Map((grpRes.data || []).map((g) => [g.id, g.name]));

      setFriendReqs(
        rawFriends.map((r) => ({
          ...r,
          requesterName: profMap.get(r.requester_id) || "Player",
        }))
      );

      setGroupInvites(
        rawGroups.map((inv) => ({
          ...inv,
          groupName: grpMap.get(inv.group_id) || "Group",
          inviterName: profMap.get(inv.inviter_id) || "Player",
        }))
      );
    } finally {
      setLoadingNotifs(false);
    }
  }, [resolvedUid]);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications, activeTab]);

  const notifCount = friendReqs.length + groupInvites.length;

  async function handleFriendResponse(reqId, accept) {
    setBusyId(reqId);
    try {
      if (accept) {
        const { error } = await supabase
          .from("friendships")
          .update({ status: "accepted" })
          .eq("id", reqId);
        if (error) {
          window.alert(`Error: ${error.message}`);
          return;
        }
      } else {
        await supabase.from("friendships").delete().eq("id", reqId);
      }
      await loadNotifications();
    } finally {
      setBusyId(null);
    }
  }

  async function handleGroupResponse(invId, accept) {
    setBusyId(invId);
    try {
      if (accept) {
        const { error } = await supabase.rpc("accept_group_invitation", {
          p_invitation_id: invId,
        });
        if (error) {
          window.alert(`Error accepting invitation: ${error.message}`);
          return;
        }
      } else {
        await supabase
          .from("group_invitations")
          .update({ status: "declined" })
          .eq("id", invId);
      }
      await loadNotifications();
    } finally {
      setBusyId(null);
    }
  }

  return (
    <div className="app-shell">
      {/* Desktop Sidebar */}
      <aside className="sidebar">
        <div className="brand-header-row">
          <div className="brand">
            <img
              src="/icon.png"
              alt="LotusStat"
              style={{
                width: 28,
                height: 28,
                borderRadius: 7,
                objectFit: "cover",
                flexShrink: 0,
              }}
            />
            <h1>LotusStat</h1>
          </div>

          <button
            type="button"
            className="notif-bell-btn"
            title="Notifications"
            aria-label="Notifications"
            onClick={() => {
              setShowNotifs(true);
              loadNotifications();
            }}
          >
            <Bell size={18} />
            {notifCount > 0 && (
              <span className="notif-bell-badge">
                {notifCount > 9 ? "9+" : notifCount}
              </span>
            )}
          </button>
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
              <span className="nav-label-wrap">
                {label}
                {id === "profile" && notifCount > 0 && (
                  <span
                    className="notif-dot"
                    title={`${notifCount} notifications`}
                  />
                )}
              </span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-pill" title={userEmail}>
            {userEmail}
          </div>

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

            <button type="button" className="btn danger" onClick={onLogout}>
              <LogOut size={16} />
              <span>Logout</span>
            </button>
          </div>
        </div>
      </aside>

      {/* Main Content */}
      <main className="main-content">{children}</main>

      {/* Mobile Bottom Nav */}
      <nav className="bottom-nav">
        {NAV_ITEMS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            className={`bottom-nav-btn ${activeTab === id ? "active" : ""}`}
            onClick={() => onChangeTab(id)}
          >
            <span className="bottom-nav-icon-wrap">
              <Icon size={20} />
              {id === "profile" && notifCount > 0 && (
                <span className="notif-dot bottom-dot" />
              )}
            </span>
            <span>{label}</span>
          </button>
        ))}
      </nav>

      {/* Notifications Modal */}
      {showNotifs && (
        <div
          className="notif-modal-backdrop"
          onClick={() => setShowNotifs(false)}
        >
          <div
            className="notif-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="notif-modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Bell size={18} />
                <h3>Notifications</h3>
                {notifCount > 0 && (
                  <span className="notif-count-pill">{notifCount}</span>
                )}
              </div>
              <button
                type="button"
                className="qty-btn"
                onClick={() => setShowNotifs(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div className="notif-modal-body">
              {loadingNotifs && notifCount === 0 ? (
                <p style={{ color: "var(--muted)", margin: 0 }}>
                  Loading notifications...
                </p>
              ) : notifCount === 0 ? (
                <p style={{ color: "var(--muted)", margin: 0 }}>
                  No new notifications.
                </p>
              ) : (
                <>
                  {friendReqs.length > 0 && (
                    <div className="notif-section">
                      <div className="notif-section-title">
                        Friend Requests ({friendReqs.length})
                      </div>
                      {friendReqs.map((req) => (
                        <div key={req.id} className="notif-item-row">
                          <div>
                            <strong>{req.requesterName}</strong>
                            <div className="notif-item-sub">
                              wants to add you as a friend
                            </div>
                          </div>
                          <div className="notif-item-actions">
                            <button
                              type="button"
                              className="btn primary btn-compact"
                              disabled={busyId === req.id}
                              onClick={() => handleFriendResponse(req.id, true)}
                            >
                              <Check size={14} /> Accept
                            </button>
                            <button
                              type="button"
                              className="btn btn-compact"
                              disabled={busyId === req.id}
                              onClick={() =>
                                handleFriendResponse(req.id, false)
                              }
                            >
                              <X size={14} /> Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {groupInvites.length > 0 && (
                    <div className="notif-section">
                      <div className="notif-section-title">
                        Group Invitations ({groupInvites.length})
                      </div>
                      {groupInvites.map((inv) => (
                        <div key={inv.id} className="notif-item-row">
                          <div>
                            <strong>{inv.groupName}</strong>
                            <div className="notif-item-sub">
                              invited by {inv.inviterName}
                            </div>
                          </div>
                          <div className="notif-item-actions">
                            <button
                              type="button"
                              className="btn primary btn-compact"
                              disabled={busyId === inv.id}
                              onClick={() => handleGroupResponse(inv.id, true)}
                            >
                              <Check size={14} /> Accept
                            </button>
                            <button
                              type="button"
                              className="btn btn-compact"
                              disabled={busyId === inv.id}
                              onClick={() => handleGroupResponse(inv.id, false)}
                            >
                              <X size={14} /> Decline
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}