import { useCallback, useEffect, useState } from "react";
import {
  Bell,
  Check,
  Layers,
  Library,
  LogOut,
  ScanLine,
  Search,
  User,
  Users,
  X,
} from "lucide-react";
import { supabase } from "../lib/supabase";

const NAV_ITEMS = [
  { id: "decks", label: "Mazzi", icon: Layers },
  { id: "collection", label: "Collezione", icon: Library },
  { id: "search", label: "Esplora", icon: Search },
  { id: "groups", label: "Gruppi", icon: Users },
  { id: "scanner", label: "Scanner", icon: ScanLine },
  { id: "profile", label: "Profilo", icon: User },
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

  // Recupera userId da Supabase se non viene passato come prop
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
          requesterName: profMap.get(r.requester_id) || "Giocatore",
        }))
      );

      setGroupInvites(
        rawGroups.map((inv) => ({
          ...inv,
          groupName: grpMap.get(inv.group_id) || "Gruppo",
          inviterName: profMap.get(inv.inviter_id) || "Giocatore",
        }))
      );
    } finally {
      setLoadingNotifs(false);
    }
  }, [resolvedUid]);

  // Ricarica le notifiche all'avvio e a ogni cambio tab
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
          window.alert(`Errore: ${error.message}`);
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
          window.alert(`Errore accettazione invito: ${error.message}`);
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
      {/* Sidebar Desktop */}
      <aside className="sidebar">
        <div className="brand-header-row">
          <div className="brand">
            <span className="brand-dot" />
            <h1>ManaStat</h1>
          </div>

          <button
            type="button"
            className="notif-bell-btn"
            title="Notifiche"
            aria-label="Notifiche"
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
                  <span className="notif-dot" title={`${notifCount} notifiche`} />
                )}
              </span>
            </button>
          ))}
        </nav>

        <div className="sidebar-footer">
          <div className="user-pill" title={userEmail}>
            {userEmail}
          </div>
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

      {/* Modale Notifiche */}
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
                <h3>Notifiche</h3>
                {notifCount > 0 && (
                  <span className="notif-count-pill">{notifCount}</span>
                )}
              </div>
              <button
                type="button"
                className="qty-btn"
                onClick={() => setShowNotifs(false)}
                aria-label="Chiudi"
              >
                <X size={16} />
              </button>
            </div>

            <div className="notif-modal-body">
              {loadingNotifs && notifCount === 0 ? (
                <p style={{ color: "var(--muted)", margin: 0 }}>
                  Caricamento notifiche...
                </p>
              ) : notifCount === 0 ? (
                <p style={{ color: "var(--muted)", margin: 0 }}>
                  Nessuna nuova notifica.
                </p>
              ) : (
                <>
                  {friendReqs.length > 0 && (
                    <div className="notif-section">
                      <div className="notif-section-title">
                        Richieste di amicizia ({friendReqs.length})
                      </div>
                      {friendReqs.map((req) => (
                        <div key={req.id} className="notif-item-row">
                          <div>
                            <strong>{req.requesterName}</strong>
                            <div className="notif-item-sub">
                              vuole aggiungerti agli amici
                            </div>
                          </div>
                          <div className="notif-item-actions">
                            <button
                              type="button"
                              className="btn primary btn-compact"
                              disabled={busyId === req.id}
                              onClick={() => handleFriendResponse(req.id, true)}
                            >
                              <Check size={14} /> Accetta
                            </button>
                            <button
                              type="button"
                              className="btn btn-compact"
                              disabled={busyId === req.id}
                              onClick={() =>
                                handleFriendResponse(req.id, false)
                              }
                            >
                              <X size={14} /> Rifiuta
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                  {groupInvites.length > 0 && (
                    <div className="notif-section">
                      <div className="notif-section-title">
                        Inviti ai gruppi ({groupInvites.length})
                      </div>
                      {groupInvites.map((inv) => (
                        <div key={inv.id} className="notif-item-row">
                          <div>
                            <strong>{inv.groupName}</strong>
                            <div className="notif-item-sub">
                              invitato da {inv.inviterName}
                            </div>
                          </div>
                          <div className="notif-item-actions">
                            <button
                              type="button"
                              className="btn primary btn-compact"
                              disabled={busyId === inv.id}
                              onClick={() => handleGroupResponse(inv.id, true)}
                            >
                              <Check size={14} /> Accetta
                            </button>
                            <button
                              type="button"
                              className="btn btn-compact"
                              disabled={busyId === inv.id}
                              onClick={() => handleGroupResponse(inv.id, false)}
                            >
                              <X size={14} /> Rifiuta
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