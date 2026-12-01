import { useCallback, useEffect, useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import {
  ArrowLeft,
  Check,
  Crown,
  Layers,
  LogOut,
  Pencil,
  Plus,
  Swords,
  Trash2,
  Trophy,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import GroupNewMatchModal from "../components/GroupNewMatchModal";
import GroupDecksModal from "../components/GroupDecksModal";
import GroupInviteModal from "../components/GroupInviteModal";

function formatDayKey(iso) {
  if (!iso) return "Data sconosciuta";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "Data sconosciuta";
  return d.toLocaleDateString("it-IT", {
    weekday: "long",
    day: "2-digit",
    month: "long",
    year: "numeric",
  });
}

function formatShortDate(iso) {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function AvatarBadge({ name, url, size = 30 }) {
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className="grp-avatar"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span className="grp-avatar fallback" style={{ width: size, height: size, fontSize: size * 0.44 }}>
      {initial}
    </span>
  );
}

export default function GroupsPage({ userId }) {
  // ---- STATO LISTA GRUPPI ----
  const [groups, setGroups] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  // ---- STATO DASHBOARD GRUPPO SELEZIONATO ----
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState("leaderboards"); // leaderboards | history | h2h | members
  const [groupInfo, setGroupInfo] = useState(null);
  const [members, setMembers] = useState([]);
  const [groupDecks, setGroupDecks] = useState([]);
  const [matches, setMatches] = useState([]);
  const [pendingInvites, setPendingInvites] = useState([]);

  // Filtri e modali interni
  const [playerCountFilter, setPlayerCountFilter] = useState("ALL");
  const [h2hPlayerId, setH2hPlayerId] = useState("");
  const [showNewMatch, setShowNewMatch] = useState(false);
  const [showGroupDecks, setShowGroupDecks] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);

  // ---- CARICAMENTO LISTA GRUPPI + INVITI ----
  const loadMyGroups = useCallback(async () => {
    if (!userId) return;
    setLoadingGroups(true);
    try {
      const [{ data: memRows }, { data: invRows }] = await Promise.all([
        supabase.from("group_members").select("group_id").eq("user_id", userId),
        supabase
          .from("group_invitations")
          .select("id, group_id, inviter_id, created_at")
          .eq("invitee_id", userId)
          .eq("status", "pending"),
      ]);

      // Inviti ricevuti
      const rawInvs = invRows || [];
      if (rawInvs.length > 0) {
        const invGroupIds = [...new Set(rawInvs.map((r) => r.group_id))];
        const inviterIds = [...new Set(rawInvs.map((r) => r.inviter_id))];
        const [{ data: gNames }, { data: pNames }] = await Promise.all([
          supabase.from("groups").select("id, name").in("id", invGroupIds),
          supabase.from("profiles").select("id, nickname").in("id", inviterIds),
        ]);
        const gMap = new Map((gNames || []).map((g) => [g.id, g.name]));
        const pMap = new Map((pNames || []).map((p) => [p.id, p.nickname || p.id.slice(0, 6)]));
        setInvitations(
          rawInvs.map((inv) => ({
            ...inv,
            groupName: gMap.get(inv.group_id) || "Gruppo",
            inviterName: pMap.get(inv.inviter_id) || "Giocatore",
          }))
        );
      } else {
        setInvitations([]);
      }

      const gIds = [...new Set((memRows || []).map((m) => m.group_id).filter(Boolean))];
      if (!gIds.length) {
        setGroups([]);
        return;
      }

      const [{ data: gRows }, { data: allMem }, { data: allMatches }] = await Promise.all([
        supabase.from("groups").select("id, name, owner_id, created_at").in("id", gIds).order("name", { ascending: true }),
        supabase.from("group_members").select("group_id, user_id").in("group_id", gIds),
        supabase.from("matches").select("id, group_id, played_on, created_at").in("group_id", gIds),
      ]);

      const membersCountMap = new Map();
      for (const r of allMem || []) {
        membersCountMap.set(r.group_id, (membersCountMap.get(r.group_id) || 0) + 1);
      }

      const matchesCountMap = new Map();
      const lastMatchMap = new Map();
      for (const m of allMatches || []) {
        matchesCountMap.set(m.group_id, (matchesCountMap.get(m.group_id) || 0) + 1);
        const dt = m.played_on || m.created_at || "";
        if (dt && (!lastMatchMap.get(m.group_id) || dt > lastMatchMap.get(m.group_id))) {
          lastMatchMap.set(m.group_id, dt);
        }
      }

      const enriched = (gRows || []).map((g) => ({
        ...g,
        isOwner: String(g.owner_id) === String(userId),
        membersCount: membersCountMap.get(g.id) || 1,
        matchesCount: matchesCountMap.get(g.id) || 0,
        lastMatch: lastMatchMap.get(g.id) || null,
      }));

      setGroups(enriched);
    } finally {
      setLoadingGroups(false);
    }
  }, [userId]);

  useEffect(() => {
    loadMyGroups();
  }, [loadMyGroups]);

  // ---- CARICAMENTO DETTAGLIO SINGOLO GRUPPO ----
  const loadGroupDetail = useCallback(async (gid) => {
    if (!gid) return;
    setDetailLoading(true);
    try {
      const [
        { data: gRow },
        { data: memRows },
        { data: deckRows },
        { data: matchRows },
        { data: invRows },
      ] = await Promise.all([
        supabase.from("groups").select("id, name, owner_id, created_at").eq("id", gid).single(),
        supabase.from("group_members").select("user_id").eq("group_id", gid),
        supabase.from("group_decks").select("*").eq("group_id", gid).order("name", { ascending: true }),
        supabase
          .from("matches")
          .select("id, played_on, created_at, notes, created_by")
          .eq("group_id", gid)
          .order("created_at", { ascending: false })
          .limit(300),
        supabase
          .from("group_invitations")
          .select("id, invitee_id, created_at")
          .eq("group_id", gid)
          .eq("status", "pending"),
      ]);

      const mList = matchRows || [];
      const mIds = mList.map((m) => m.id);
      let mpRows = [];
      if (mIds.length) {
        const { data } = await supabase
          .from("match_players")
          .select("match_id, user_id, group_deck_id, is_winner, seat")
          .in("match_id", mIds);
        mpRows = data || [];
      }

      // Raccoglie tutti gli user_id coinvolti per risolvere i profili
      const allUids = new Set();
      (memRows || []).forEach((r) => r.user_id && allUids.add(r.user_id));
      mpRows.forEach((r) => r.user_id && allUids.add(r.user_id));
      (invRows || []).forEach((r) => r.invitee_id && allUids.add(r.invitee_id));

      let profiles = [];
      if (allUids.size > 0) {
        const uidsArr = Array.from(allUids);
        const { data: profData, error: profErr } = await supabase
          .from("profiles")
          .select("id, nickname, avatar_url")
          .in("id", uidsArr);
        if (profErr) {
          const { data: fallbackProf } = await supabase
            .from("profiles")
            .select("id, nickname")
            .in("id", uidsArr);
          profiles = fallbackProf || [];
        } else {
          profiles = profData || [];
        }
      }
      const profMap = new Map(profiles.map((p) => [p.id, p]));

      const ownerId = gRow?.owner_id || null;
      const resolvedMembers = (memRows || [])
        .map((r) => {
          const p = profMap.get(r.user_id);
          return {
            user_id: r.user_id,
            nickname: (p?.nickname || "").trim() || r.user_id.slice(0, 6),
            avatar_url: p?.avatar_url || "",
            isOwner: String(r.user_id) === String(ownerId),
          };
        })
        .sort((a, b) => {
          if (a.isOwner !== b.isOwner) return a.isOwner ? -1 : 1;
          return a.nickname.localeCompare(b.nickname);
        });

      const decksMap = new Map((deckRows || []).map((d) => [d.id, d]));

      const playersByMatch = new Map();
      for (const mp of mpRows) {
        if (!playersByMatch.has(mp.match_id)) playersByMatch.set(mp.match_id, []);
        const p = profMap.get(mp.user_id);
        const dk = decksMap.get(mp.group_deck_id);
        playersByMatch.get(mp.match_id).push({
          ...mp,
          nickname: (p?.nickname || "").trim() || String(mp.user_id || "").slice(0, 6),
          avatar_url: p?.avatar_url || "",
          deckName: dk?.name || "Mazzo",
        });
      }

      const fullMatches = mList
        .map((m) => ({
          ...m,
          dateIso: m.played_on || m.created_at,
          players: (playersByMatch.get(m.id) || []).sort((a, b) => (a.seat || 99) - (b.seat || 99)),
        }))
        .sort((a, b) => new Date(b.dateIso || 0) - new Date(a.dateIso || 0));

      const resolvedInvites = (invRows || []).map((inv) => {
        const p = profMap.get(inv.invitee_id);
        return {
          ...inv,
          nickname: (p?.nickname || "").trim() || inv.invitee_id.slice(0, 6),
        };
      });

      setGroupInfo(gRow || null);
      setMembers(resolvedMembers);
      setGroupDecks(deckRows || []);
      setMatches(fullMatches);
      setPendingInvites(resolvedInvites);
      setH2hPlayerId((prev) =>
        resolvedMembers.some((m) => m.user_id === prev)
          ? prev
          : resolvedMembers.find((m) => m.user_id === userId)?.user_id || resolvedMembers[0]?.user_id || ""
      );
    } finally {
      setDetailLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (selectedGroupId) loadGroupDetail(selectedGroupId);
  }, [selectedGroupId, loadGroupDetail]);

  // ---- AZIONI LISTA GRUPPI ----
  async function handleCreateGroup() {
    const name = window.prompt("Nome del nuovo gruppo:");
    if (!name || !name.trim()) return;
    const clean = name.trim();
    const { data: gRow, error } = await supabase
      .from("groups")
      .insert({ name: clean, owner_id: userId })
      .select("id")
      .single();
    if (error) {
      window.alert(`Errore creazione gruppo: ${error.message}`);
      return;
    }
    await supabase
      .from("group_members")
      .upsert({ group_id: gRow.id, user_id: userId }, { onConflict: "group_id,user_id" });
    loadMyGroups();
  }

  async function handleRenameGroup(g) {
    const next = window.prompt("Nuovo nome del gruppo:", g.name);
    if (!next || !next.trim() || next.trim() === g.name) return;
    const { error } = await supabase
      .from("groups")
      .update({ name: next.trim() })
      .eq("id", g.id);
    if (error) window.alert(error.message);
    else loadMyGroups();
  }

  async function handleLeaveOrDeleteGroup(g) {
    const isLast = g.membersCount <= 1;
    const msg = isLast
      ? `Vuoi eliminare definitivamente il gruppo "${g.name}"?`
      : `Vuoi uscire dal gruppo "${g.name}"?\nLe tue partite e statistiche resteranno salvate se deciderai di rientrare.`;
    if (!window.confirm(msg)) return;

    const { error } = await supabase.rpc("leave_group_safe", { p_group_id: g.id });
    if (error) {
      window.alert(`Errore: ${error.message}`);
      return;
    }
    loadMyGroups();
  }

  async function handleRespondInvite(inv, accept) {
    if (accept) {
      const { error: joinErr } = await supabase
        .from("group_members")
        .upsert({ group_id: inv.group_id, user_id: userId }, { onConflict: "group_id,user_id" });
      if (joinErr) {
        window.alert(`Errore ingresso nel gruppo: ${joinErr.message}`);
        return;
      }
      await supabase.from("group_invitations").update({ status: "accepted" }).eq("id", inv.id);
    } else {
      await supabase.from("group_invitations").update({ status: "declined" }).eq("id", inv.id);
    }
    loadMyGroups();
  }

  // ---- AZIONI DASHBOARD GRUPPO ----
  async function handleDeleteMatch(matchId) {
    if (!window.confirm("Eliminare questa partita dallo storico del gruppo?")) return;
    await supabase.from("match_players").delete().eq("match_id", matchId);
    const { error } = await supabase.from("matches").delete().eq("id", matchId);
    if (error) {
      window.alert(error.message);
      return;
    }
    loadGroupDetail(selectedGroupId);
  }

  async function handleRemoveMember(targetMember) {
    if (!window.confirm(`Rimuovere ${targetMember.nickname} dal gruppo?`)) return;
    const { error } = await supabase
      .from("group_members")
      .delete()
      .eq("group_id", selectedGroupId)
      .eq("user_id", targetMember.user_id);
    if (error) window.alert(error.message);
    else loadGroupDetail(selectedGroupId);
  }

  async function handleCancelInvite(invId) {
    await supabase.from("group_invitations").delete().eq("id", invId);
    loadGroupDetail(selectedGroupId);
  }

  // ---- STATISTICHE CALCOLATE PER IL GRUPPO ----
  const groupStats = useMemo(() => {
    const pMap = new Map();
    const dMap = new Map();
    const memberById = new Map(members.map((m) => [m.user_id, m]));
    const deckById = new Map(groupDecks.map((d) => [d.id, d]));

    for (const m of members) {
      pMap.set(m.user_id, {
        user_id: m.user_id,
        nickname: m.nickname,
        avatar_url: m.avatar_url,
        matches: 0,
        wins: 0,
      });
    }

    for (const match of matches) {
      for (const pl of match.players) {
        if (!pMap.has(pl.user_id)) {
          pMap.set(pl.user_id, {
            user_id: pl.user_id,
            nickname: pl.nickname,
            avatar_url: pl.avatar_url,
            matches: 0,
            wins: 0,
          });
        }
        const ps = pMap.get(pl.user_id);
        ps.matches += 1;
        if (pl.is_winner) ps.wins += 1;

        if (pl.group_deck_id) {
          if (!dMap.has(pl.group_deck_id)) {
            const dk = deckById.get(pl.group_deck_id);
            const ownerId = dk?.owner_id ?? dk?.user_id ?? pl.user_id;
            const ownerName = memberById.get(ownerId)?.nickname || pl.nickname;
            dMap.set(pl.group_deck_id, {
              id: pl.group_deck_id,
              name: dk?.name || pl.deckName || "Mazzo",
              ownerName,
              archived: Boolean(dk?.archived_at),
              matches: 0,
              wins: 0,
            });
          }
          const ds = dMap.get(pl.group_deck_id);
          ds.matches += 1;
          if (pl.is_winner) ds.wins += 1;
        }
      }
    }

    const playerLeaderboard = Array.from(pMap.values())
      .map((p) => ({ ...p, wr: p.matches > 0 ? (p.wins / p.matches) * 100 : 0 }))
      .sort((a, b) => (b.wins !== a.wins ? b.wins - a.wins : b.wr - a.wr));

    const deckLeaderboard = Array.from(dMap.values())
      .map((d) => ({ ...d, wr: d.matches > 0 ? (d.wins / d.matches) * 100 : 0 }))
      .sort((a, b) => (b.wins !== a.wins ? b.wins - a.wins : b.wr - a.wr));

    const deckStatsMap = new Map(deckLeaderboard.map((d) => [d.id, d]));

    return {
      playerLeaderboard,
      deckLeaderboard,
      deckStatsMap,
      topPlayer: playerLeaderboard.find((p) => p.matches > 0) || null,
      topDeck: deckLeaderboard.find((d) => d.matches > 0) || null,
    };
  }, [members, groupDecks, matches]);

  // Storico raggruppato per giorno
  const matchesByDay = useMemo(() => {
    const filtered = matches.filter((m) => {
      if (playerCountFilter === "ALL") return true;
      return m.players.length === Number(playerCountFilter);
    });
    const groupsMap = new Map();
    for (const m of filtered) {
      const dayLabel = formatDayKey(m.dateIso);
      if (!groupsMap.has(dayLabel)) groupsMap.set(dayLabel, []);
      groupsMap.get(dayLabel).push(m);
    }
    return Array.from(groupsMap.entries());
  }, [matches, playerCountFilter]);

  // Testa a Testa (H2H) per il giocatore selezionato
  const h2hRows = useMemo(() => {
    if (!h2hPlayerId) return [];
    const oppMap = new Map();
    for (const match of matches) {
      const me = match.players.find((p) => p.user_id === h2hPlayerId);
      if (!me) continue;
      for (const opp of match.players) {
        if (opp.user_id === h2hPlayerId) continue;
        if (!oppMap.has(opp.user_id)) {
          oppMap.set(opp.user_id, {
            user_id: opp.user_id,
            nickname: opp.nickname,
            avatar_url: opp.avatar_url,
            together: 0,
            myWins: 0,
            oppWins: 0,
          });
        }
        const row = oppMap.get(opp.user_id);
        row.together += 1;
        if (me.is_winner) row.myWins += 1;
        if (opp.is_winner) row.oppWins += 1;
      }
    }
    return Array.from(oppMap.values())
      .map((r) => ({ ...r, myWr: r.together > 0 ? (r.myWins / r.together) * 100 : 0 }))
      .sort((a, b) => b.together - a.together);
  }, [matches, h2hPlayerId]);

  // Andamento winrate cumulativo nel tempo per il giocatore selezionato in H2H
  const h2hTrendData = useMemo(() => {
    if (!h2hPlayerId) return [];
    const byDay = new Map();

    for (const m of matches) {
      const me = m.players.find((p) => p.user_id === h2hPlayerId);
      if (!me || !m.dateIso) continue;
      const day = String(m.dateIso).slice(0, 10);
      if (!byDay.has(day)) byDay.set(day, { games: 0, wins: 0 });
      const d = byDay.get(day);
      d.games += 1;
      if (me.is_winner) d.wins += 1;
    }

    let cumGames = 0;
    let cumWins = 0;
    return Array.from(byDay.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, stats]) => {
        cumGames += stats.games;
        cumWins += stats.wins;
        return {
          date: day.slice(5).split("-").reverse().join("/"), // GG/MM
          winrate: Number(((cumWins / cumGames) * 100).toFixed(1)),
          games: cumGames,
          wins: cumWins,
        };
      });
  }, [matches, h2hPlayerId]);

  const filteredGroups = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return groups;
    return groups.filter((g) => String(g.name || "").toLowerCase().includes(q));
  }, [groups, searchQuery]);

  const totalMatchesAllGroups = useMemo(
    () => groups.reduce((acc, g) => acc + g.matchesCount, 0),
    [groups]
  );
  const ownedGroupsCount = useMemo(
    () => groups.filter((g) => g.isOwner).length,
    [groups]
  );

  // =========================================================================
  // RENDER 1: LISTA GRUPPI
  // =========================================================================
  if (!selectedGroupId) {
    return (
      <div>
        <div className="toolbar-row" style={{ justifyContent: "space-between", marginBottom: 16 }}>
          <h2 style={{ fontSize: "1.45rem" }}>Gruppi e Partite</h2>
          <button type="button" className="btn primary" onClick={handleCreateGroup}>
            <Plus size={16} /> Nuovo Gruppo
          </button>
        </div>

        <div className="kpi-grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
          <div className="kpi-box">
            <div className="kpi-label">Gruppi Attivi</div>
            <div className="kpi-val">{groups.length}</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Partite Totali</div>
            <div className="kpi-val">{totalMatchesAllGroups}</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Gruppi Creati da Te</div>
            <div className="kpi-val">{ownedGroupsCount}</div>
          </div>
        </div>

        {/* Inviti ricevuti */}
        {invitations.length > 0 && (
          <div className="invites-banner">
            <div style={{ fontWeight: 700, fontSize: "0.92rem", color: "#93c5fd", marginBottom: 8 }}>
              Inviti ai gruppi ricevuti ({invitations.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {invitations.map((inv) => (
                <div key={inv.id} className="invite-row">
                  <div>
                    <strong>{inv.groupName}</strong>
                    <span style={{ color: "var(--muted)", fontSize: "0.84rem", marginLeft: 8 }}>
                      invitato da {inv.inviterName}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="btn primary btn-compact"
                      onClick={() => handleRespondInvite(inv, true)}
                    >
                      <Check size={14} /> Accetta
                    </button>
                    <button
                      type="button"
                      className="btn btn-compact"
                      onClick={() => handleRespondInvite(inv, false)}
                    >
                      <X size={14} /> Rifiuta
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="toolbar-row">
          <input
            className="input"
            placeholder="Cerca gruppo..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {loadingGroups ? (
          <p style={{ color: "var(--muted)" }}>Caricamento gruppi...</p>
        ) : filteredGroups.length === 0 ? (
          <div className="card-panel" style={{ color: "var(--muted)" }}>
            {groups.length === 0
              ? "Non fai ancora parte di nessun gruppo. Clicca su '+ Nuovo Gruppo' per crearne uno."
              : "Nessun gruppo corrisponde alla ricerca."}
          </div>
        ) : (
          <div className="groups-cards-grid">
            {filteredGroups.map((g) => (
              <div
                key={g.id}
                className="group-grid-card"
                onClick={() => {
                  setActiveSubTab("leaderboards");
                  setSelectedGroupId(g.id);
                }}
              >
                <div className="folder-btn-top">
                  <span className={`role-pill ${g.isOwner ? "owner" : ""}`}>
                    {g.isOwner ? "Proprietario" : "Membro"}
                  </span>
                  <div style={{ display: "flex", gap: 6 }} onClick={(e) => e.stopPropagation()}>
                    {g.isOwner && (
                      <button
                        type="button"
                        className="qty-btn"
                        title="Rinomina gruppo"
                        onClick={() => handleRenameGroup(g)}
                      >
                        <Pencil size={13} />
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-compact"
                      style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.35)" }}
                      onClick={() => handleLeaveOrDeleteGroup(g)}
                    >
                      {g.membersCount <= 1 ? <Trash2 size={13} /> : <LogOut size={13} />}
                      <span>{g.membersCount <= 1 ? "Elimina" : "Esci"}</span>
                    </button>
                  </div>
                </div>

                <div className="group-grid-title">{g.name}</div>

                <div className="folder-btn-sub">
                  {g.membersCount === 1 ? "1 membro" : `${g.membersCount} membri`} ·{" "}
                  {g.matchesCount === 1 ? "1 partita" : `${g.matchesCount} partite`}
                  {g.lastMatch ? ` · Ultima: ${formatShortDate(g.lastMatch)}` : ""}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // RENDER 2: DASHBOARD DEL GRUPPO
  // =========================================================================
  const isOwner = String(groupInfo?.owner_id || "") === String(userId);
  const memberIdsSet = new Set(members.map((m) => m.user_id));

  return (
    <div>
      {/* Header Gruppo */}
      <div className="toolbar-row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
          <button
            type="button"
            className="btn"
            onClick={() => {
              setSelectedGroupId(null);
              loadMyGroups();
            }}
          >
            <ArrowLeft size={16} /> Gruppi
          </button>
          <div>
            <h2 style={{ fontSize: "1.4rem", lineHeight: 1.2 }}>{groupInfo?.name || "Gruppo"}</h2>
            <div style={{ color: "var(--muted)", fontSize: "0.84rem", marginTop: 2 }}>
              {members.length > 0 ? members.map((m) => m.nickname).join("  •  ") : "Caricamento membri..."}
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => setShowGroupDecks(true)}>
            <Layers size={15} /> I Miei Mazzi
          </button>
          <button type="button" className="btn" onClick={() => setShowInviteModal(true)}>
            <UserPlus size={15} /> Invita Membro
          </button>
          <button type="button" className="btn primary" onClick={() => setShowNewMatch(true)}>
            <Plus size={16} /> Nuova Partita
          </button>
        </div>
      </div>

      {/* 4 KPI */}
      <div className="kpi-grid">
        <div className="kpi-box">
          <div className="kpi-label">Partite Giocate</div>
          <div className="kpi-val">{matches.length}</div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Membri</div>
          <div className="kpi-val">{members.length}</div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Top Giocatore</div>
          <div className="kpi-val" style={{ fontSize: "1.15rem" }}>
            {groupStats.topPlayer
              ? `${groupStats.topPlayer.nickname} (${groupStats.topPlayer.wr.toFixed(0)}%)`
              : "—"}
          </div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Mazzo più Vincente</div>
          <div className="kpi-val" style={{ fontSize: "1.15rem", color: "#7ee787" }}>
            {groupStats.topDeck
              ? `${groupStats.topDeck.name} (${groupStats.topDeck.wins}W)`
              : "—"}
          </div>
        </div>
      </div>

      {/* Sotto-tab */}
      <div className="toolbar-row" style={{ marginBottom: 16 }}>
        <div className="seg-toggle">
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "leaderboards" ? "active" : ""}`}
            onClick={() => setActiveSubTab("leaderboards")}
          >
            <Trophy size={14} /> Classifiche
          </button>
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "history" ? "active" : ""}`}
            onClick={() => setActiveSubTab("history")}
          >
            Storico Partite ({matches.length})
          </button>
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "h2h" ? "active" : ""}`}
            onClick={() => setActiveSubTab("h2h")}
          >
            <Swords size={14} /> Testa a Testa
          </button>
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "members" ? "active" : ""}`}
            onClick={() => setActiveSubTab("members")}
          >
            <Users size={14} /> Membri ({members.length})
          </button>
        </div>
      </div>

      {detailLoading ? (
        <p style={{ color: "var(--muted)" }}>Caricamento dati del gruppo...</p>
      ) : activeSubTab === "leaderboards" ? (
        /* TAB 1: CLASSIFICHE */
        <div className="grp-two-col">
          <div className="card-panel">
            <h3 style={{ marginBottom: 12 }}>Classifica Giocatori</h3>
            {groupStats.playerLeaderboard.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>Nessuna partita registrata.</p>
            ) : (
              <div className="lb-list">
                {groupStats.playerLeaderboard.map((p, idx) => (
                  <div key={p.user_id} className="lb-row">
                    <span className={`lb-rank rank-${idx + 1}`}>#{idx + 1}</span>
                    <AvatarBadge name={p.nickname} url={p.avatar_url} size={30} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: "0.93rem" }}>{p.nickname}</div>
                      <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                        {p.wins}V / {p.matches}P
                      </div>
                    </div>
                    <strong style={{ color: "#7ee787", fontSize: "0.95rem" }}>
                      {p.wr.toFixed(1)}%
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="card-panel">
            <h3 style={{ marginBottom: 12 }}>Classifica Mazzi</h3>
            {groupStats.deckLeaderboard.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>Nessuna partita registrata.</p>
            ) : (
              <div className="lb-list">
                {groupStats.deckLeaderboard.map((d, idx) => (
                  <div key={d.id} className="lb-row">
                    <span className={`lb-rank rank-${idx + 1}`}>#{idx + 1}</span>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: "0.93rem", display: "flex", gap: 6, alignItems: "center" }}>
                        <span>{d.name}</span>
                        {d.archived && <span className="set-badge">Archiviato</span>}
                      </div>
                      <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                        {d.ownerName} · {d.wins}V / {d.matches}P
                      </div>
                    </div>
                    <strong style={{ color: "#7ee787", fontSize: "0.95rem" }}>
                      {d.wr.toFixed(1)}%
                    </strong>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : activeSubTab === "history" ? (
        /* TAB 2: STORICO PARTITE RAGGRUPPATO PER GIORNO */
        <div>
          <div className="toolbar-row" style={{ marginBottom: 14 }}>
            <select
              className="select-input"
              value={playerCountFilter}
              onChange={(e) => setPlayerCountFilter(e.target.value)}
            >
              <option value="ALL">Tutti i tavoli</option>
              <option value="2">2 giocatori (1v1)</option>
              <option value="3">3 giocatori</option>
              <option value="4">4 giocatori</option>
              <option value="5">5 giocatori</option>
            </select>
          </div>

          {matchesByDay.length === 0 ? (
            <div className="card-panel" style={{ color: "var(--muted)" }}>
              Nessuna partita trovata.
            </div>
          ) : (
            <div className="col-cat-sections">
              {matchesByDay.map(([dayLabel, dayMatches]) => (
                <div key={dayLabel}>
                  <div className="col-cat-divider">
                    <span className="col-cat-divider-label">{dayLabel}</span>
                    <span className="col-cat-divider-count">
                      {dayMatches.length} {dayMatches.length === 1 ? "partita" : "partite"}
                    </span>
                    <span className="col-cat-divider-line" />
                  </div>

                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {dayMatches.map((m) => (
                      <div
                        key={m.id}
                        className="match-history-card"
                        style={{
                          display: "flex",
                          flexDirection: "column",
                          gap: m.notes ? 6 : 0,
                          padding: "10px 12px",
                        }}
                      >
                        <div
                          style={{
                            display: "flex",
                            alignItems: "center",
                            justifyContent: "space-between",
                            gap: 12,
                          }}
                        >
                          <div className="match-history-players" style={{ flex: 1 }}>
                            {m.players.map((pl) => (
                              <div
                                key={`${m.id}-${pl.user_id}`}
                                className={`match-seat-chip ${pl.is_winner ? "winner" : ""}`}
                              >
                                <span className="seat-num">#{pl.seat || "?"}</span>
                                <strong>{pl.nickname}</strong>
                                <span style={{ color: "var(--muted)" }}>· {pl.deckName}</span>
                                {pl.is_winner && <Trophy size={13} color="#ffd166" />}
                              </div>
                            ))}
                          </div>

                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              gap: 10,
                              flexShrink: 0,
                            }}
                          >
                            <span
                              style={{
                                color: "var(--muted)",
                                fontSize: "0.8rem",
                                whiteSpace: "nowrap",
                              }}
                            >
                              {m.players.length} giocatori
                            </span>
                            <button
                              type="button"
                              className="qty-btn"
                              title="Elimina partita"
                              style={{ color: "#f87171" }}
                              onClick={() => handleDeleteMatch(m.id)}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </div>

                        {m.notes && (
                          <div style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
                            Note: {m.notes}
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : activeSubTab === "h2h" ? (
        /* TAB 3: TESTA A TESTA + GRAFICO ANDAMENTO WINRATE */
        <div className="card-panel">
          <div className="toolbar-row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
            <h3>Scontri Diretti (Head-to-Head)</h3>
            <select
              className="select-input"
              value={h2hPlayerId}
              onChange={(e) => setH2hPlayerId(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  Giocatore: {m.nickname}
                </option>
              ))}
            </select>
          </div>

          {h2hRows.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>Nessuno scontro diretto registrato per questo giocatore.</p>
          ) : (
            <div className="col-table-wrap">
              <table className="col-table">
                <thead>
                  <tr>
                    <th>Avversario</th>
                    <th className="col-th-center">Partite insieme</th>
                    <th className="col-th-center">Vittorie</th>
                    <th className="col-th-center">Vittorie Avversario</th>
                    <th className="col-th-right">Winrate nei tavoli comuni</th>
                  </tr>
                </thead>
                <tbody>
                  {h2hRows.map((r) => (
                    <tr key={r.user_id} className="col-tr">
                      <td>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          <AvatarBadge name={r.nickname} url={r.avatar_url} size={26} />
                          <strong>{r.nickname}</strong>
                        </div>
                      </td>
                      <td className="col-td-center">{r.together}</td>
                      <td className="col-td-center" style={{ color: "#7ee787", fontWeight: 700 }}>{r.myWins}</td>
                      <td className="col-td-center" style={{ color: "#f87171", fontWeight: 700 }}>{r.oppWins}</td>
                      <td className="col-td-right" style={{ fontWeight: 700 }}>{r.myWr.toFixed(1)}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div style={{ marginTop: 22 }}>
            <h4 style={{ marginBottom: 10, fontSize: "0.98rem" }}>
              Andamento Winrate nel Gruppo
            </h4>
            {h2hTrendData.length === 0 ? (
              <p style={{ color: "var(--muted)", fontSize: "0.88rem" }}>
                Nessuna partita disponibile per tracciare l&apos;andamento.
              </p>
            ) : (
              <div style={{ width: "100%", height: 260 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={h2hTrendData} margin={{ top: 8, right: 16, left: -12, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148,163,184,0.18)" />
                    <XAxis dataKey="date" stroke="#94a3b8" fontSize={12} />
                    <YAxis domain={[0, 100]} unit="%" stroke="#94a3b8" fontSize={12} />
                    <Tooltip
                      contentStyle={{
                        background: "#161b26",
                        border: "1px solid #2e3444",
                        borderRadius: 10,
                        color: "#f8fafc",
                      }}
                      formatter={(val, _name, item) => [
                        `${val}% (${item.payload.wins}V / ${item.payload.games}P)`,
                        "Winrate",
                      ]}
                    />
                    <Line
                      type="monotone"
                      dataKey="winrate"
                      stroke="#60a5fa"
                      strokeWidth={2.5}
                      dot={{ r: 4, fill: "#60a5fa" }}
                      activeDot={{ r: 6 }}
                    />
                  </LineChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* TAB 4: MEMBRI & INVITI IN SOSPESO */
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="card-panel">
            <h3 style={{ marginBottom: 12 }}>Membri del Gruppo</h3>
            <div className="lb-list">
              {members.map((m) => {
                const st = groupStats.playerLeaderboard.find((p) => p.user_id === m.user_id);
                return (
                  <div key={m.user_id} className="lb-row">
                    <AvatarBadge name={m.nickname} url={m.avatar_url} size={34} />
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <strong>{m.nickname}</strong>
                        {m.isOwner && (
                          <span className="role-pill owner" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <Crown size={11} /> Proprietario
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                        {st ? `${st.wins} vittorie su ${st.matches} partite (${st.wr.toFixed(1)}%)` : "0 partite"}
                      </div>
                    </div>

                    {isOwner && !m.isOwner && (
                      <button
                        type="button"
                        className="btn btn-compact"
                        style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.35)" }}
                        onClick={() => handleRemoveMember(m)}
                      >
                        Rimuovi
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {pendingInvites.length > 0 && (
            <div className="card-panel">
              <h3 style={{ marginBottom: 10 }}>Inviti in sospeso ({pendingInvites.length})</h3>
              <div className="lb-list">
                {pendingInvites.map((inv) => (
                  <div key={inv.id} className="lb-row">
                    <span style={{ flex: 1, fontWeight: 600 }}>{inv.nickname}</span>
                    <span style={{ color: "var(--muted)", fontSize: "0.82rem" }}>
                      Inviato il {formatShortDate(inv.created_at)}
                    </span>
                    {isOwner && (
                      <button
                        type="button"
                        className="btn btn-compact"
                        onClick={() => handleCancelInvite(inv.id)}
                      >
                        Annulla
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODALI */}
      {showNewMatch && (
        <GroupNewMatchModal
          groupId={selectedGroupId}
          currentUserId={userId}
          members={members}
          groupDecks={groupDecks}
          onClose={() => setShowNewMatch(false)}
          onSaved={() => loadGroupDetail(selectedGroupId)}
        />
      )}

      {showGroupDecks && (
        <GroupDecksModal
          groupId={selectedGroupId}
          userId={userId}
          groupDecks={groupDecks}
          deckStatsMap={groupStats.deckStatsMap}
          onClose={() => setShowGroupDecks(false)}
          onChanged={() => loadGroupDetail(selectedGroupId)}
        />
      )}

      {showInviteModal && (
        <GroupInviteModal
          groupId={selectedGroupId}
          currentUserId={userId}
          existingMemberIds={memberIdsSet}
          onClose={() => setShowInviteModal(false)}
          onInvited={() => loadGroupDetail(selectedGroupId)}
        />
      )}
    </div>
  );
}