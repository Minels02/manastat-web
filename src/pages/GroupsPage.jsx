import { useCallback, useEffect, useMemo, useRef, useState } from "react";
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
  ChevronLeft,
  ChevronRight,
  Crown,
  Flame,
  ImagePlus,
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
import "./GroupsPage.css";

function todayIso() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(
    d.getDate()
  ).padStart(2, "0")}`;
}

function formatDayKey(iso) {
  if (!iso) return "Unknown date";
  const d = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "Unknown date";
  return d.toLocaleDateString("en-US", {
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
  return d.toLocaleDateString("en-US", { day: "2-digit", month: "2-digit", year: "numeric" });
}

function AvatarBadge({ name, url, size = 30, style = {} }) {
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className="grp-avatar"
        style={{ width: size, height: size, ...style }}
      />
    );
  }
  return (
    <span
      className="grp-avatar fallback"
      style={{ width: size, height: size, fontSize: size * 0.44, ...style }}
    >
      {initial}
    </span>
  );
}

function getWinrateColor(wr) {
  if (wr >= 55) return "#4ade80";
  if (wr >= 40) return "#60a5fa";
  return "#f59e0b";
}

async function compressBannerImage(file, maxWidth = 1600, quality = 0.88) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image file"));
      img.onload = () => {
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const w = Math.max(1, Math.round(img.width * scale));
        const h = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, w, h);
        canvas.toBlob(
          (blob) => {
            const dataUrl = canvas.toDataURL("image/jpeg", quality);
            resolve({ blob, dataUrl });
          },
          "image/jpeg",
          quality
        );
      };
      img.src = reader.result;
    };
    reader.readAsDataURL(file);
  });
}

/* ===== GROUP SETTINGS MODAL (NAME + BANNER + VERTICAL BAND CROP) ===== */
function GroupSettingsModal({ groupInfo, isOwner, onClose, onSaved }) {
  const [name, setName] = useState(groupInfo?.name || "");
  const [bannerUrl, setBannerUrl] = useState(groupInfo?.banner_url || "");
  const [pendingBlob, setPendingBlob] = useState(null);
  const [offsetY, setOffsetY] = useState(
    groupInfo?.banner_offset_y !== null && groupInfo?.banner_offset_y !== undefined
      ? Number(groupInfo.banner_offset_y)
      : 0.5
  );
  const [saving, setSaving] = useState(false);
  const [dragging, setDragging] = useState(false);
  const dragStartRef = useRef({ y: 0, startOffset: 0.5 });
  const fileInputRef = useRef(null);

  async function handleFileSelect(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    try {
      const { blob, dataUrl } = await compressBannerImage(file);
      setPendingBlob(blob);
      setBannerUrl(dataUrl);
      setOffsetY(0.5);
    } catch (err) {
      window.alert(`Error loading image: ${err.message}`);
    }
  }

  function handlePointerDown(e) {
    if (!bannerUrl) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setDragging(true);
    dragStartRef.current = { y: e.clientY, startOffset: offsetY };
  }

  function handlePointerMove(e) {
    if (!dragging) return;
    const deltaY = e.clientY - dragStartRef.current.y;
    // Dragging down moves the visible window up (decreases offsetY)
    const next = Math.max(0, Math.min(1, dragStartRef.current.startOffset - deltaY / 160));
    setOffsetY(next);
  }

  function handlePointerUp() {
    setDragging(false);
  }

  async function handleSave() {
    if (!groupInfo?.id) return;
    setSaving(true);
    try {
      let finalBannerUrl = bannerUrl || null;

      if (pendingBlob && finalBannerUrl) {
        const path = `${groupInfo.id}/banner_${Date.now()}.jpg`;
        const { error: upErr } = await supabase.storage
          .from("group-banners")
          .upload(path, pendingBlob, { contentType: "image/jpeg", upsert: true });
        if (!upErr) {
          const { data: pubData } = supabase.storage.from("group-banners").getPublicUrl(path);
          if (pubData?.publicUrl) finalBannerUrl = pubData.publicUrl;
        }
      }

      const cleanName = name.trim() || groupInfo.name;
      const { error: rpcErr } = await supabase.rpc("update_group_appearance", {
        p_group_id: groupInfo.id,
        p_name: isOwner ? cleanName : null,
        p_banner_url: finalBannerUrl,
        p_banner_offset_y: Number(offsetY.toFixed(3)),
      });

      if (rpcErr) {
        const payload = {
          banner_url: finalBannerUrl,
          banner_offset_y: Number(offsetY.toFixed(3)),
        };
        if (isOwner && cleanName) payload.name = cleanName;
        const { error: updErr } = await supabase
          .from("groups")
          .update(payload)
          .eq("id", groupInfo.id);
        if (updErr) {
          window.alert(`Error saving settings: ${updErr.message}`);
          return;
        }
      }

      onSaved({
        name: isOwner ? cleanName : groupInfo.name,
        banner_url: finalBannerUrl,
        banner_offset_y: Number(offsetY.toFixed(3)),
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const posPct = Math.round(offsetY * 100);

  return (
    <div className="grp-modal-overlay" onClick={onClose}>
      <div className="grp-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="grp-modal-head">
          <h3 style={{ margin: 0 }}>Group Settings</h3>
          <button type="button" className="qty-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="grp-modal-body">
          {/* Group Name */}
          <div className="grp-field">
            <label className="grp-field-label">Group Name</label>
            <input
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={!isOwner}
              placeholder="Group name"
            />
            {!isOwner && (
              <span style={{ fontSize: "0.75rem", color: "var(--muted)" }}>
                Only the group owner can rename the group.
              </span>
            )}
          </div>

          {/* Banner Image & Crop Preview */}
          <div className="grp-field">
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <label className="grp-field-label" style={{ margin: 0 }}>Group Banner</label>
              <div style={{ display: "flex", gap: 6 }}>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  style={{ display: "none" }}
                  onChange={handleFileSelect}
                />
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <ImagePlus size={14} /> {bannerUrl ? "Change Image" : "Upload from PC"}
                </button>
                {bannerUrl && (
                  <button
                    type="button"
                    className="btn btn-compact"
                    style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.35)" }}
                    onClick={() => {
                      setBannerUrl("");
                      setPendingBlob(null);
                    }}
                  >
                    <Trash2 size={13} /> Remove
                  </button>
                )}
              </div>
            </div>

            {bannerUrl ? (
              <>
                <div
                  className={`grp-banner-crop-preview ${dragging ? "dragging" : ""}`}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerCancel={handlePointerUp}
                >
                  <img
                    src={bannerUrl}
                    alt="Banner preview"
                    draggable={false}
                    className="grp-banner-crop-img"
                    style={{ objectPosition: `center ${posPct}%` }}
                  />
                  <div className="grp-banner-crop-fade" />
                  <div className="grp-banner-crop-sample">
                    <strong>{name.trim() || groupInfo?.name || "Group"}</strong>
                    <span>Drag up/down to frame the banner</span>
                  </div>
                </div>

                <div className="grp-crop-slider-row">
                  <span style={{ fontSize: "0.78rem", color: "var(--muted)" }}>Vertical band</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={posPct}
                    onChange={(e) => setOffsetY(Number(e.target.value) / 100)}
                    style={{ flex: 1 }}
                  />
                  <span style={{ fontSize: "0.78rem", color: "var(--muted)", minWidth: 34, textAlign: "right" }}>
                    {posPct}%
                  </span>
                </div>
              </>
            ) : (
              <div
                className="grp-banner-empty-drop"
                onClick={() => fileInputRef.current?.click()}
              >
                <ImagePlus size={20} style={{ color: "var(--muted)" }} />
                <span>Click to select a custom banner image from your PC</span>
              </div>
            )}
          </div>
        </div>

        <div className="grp-modal-foot">
          <button type="button" className="btn" onClick={onClose}>
            Cancel
          </button>
          <button type="button" className="btn primary" disabled={saving} onClick={handleSave}>
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ===== MATCH HISTORY CALENDAR (MATCHES LEFT, LARGER CALENDAR RIGHT) ===== */
function GroupMatchCalendar({ groupId, matches, onDeleteMatch }) {
  const byDay = useMemo(() => {
    const map = new Map();
    for (const m of matches) {
      const day = String(m.dateIso || "").slice(0, 10);
      if (!day) continue;
      if (!map.has(day)) map.set(day, []);
      map.get(day).push(m);
    }
    return map;
  }, [matches]);

  const latestMatchDay = useMemo(() => {
    if (matches.length > 0 && matches[0].dateIso) {
      return String(matches[0].dateIso).slice(0, 10);
    }
    return todayIso();
  }, [matches]);

  const initialDate = useMemo(() => {
    const d = new Date(`${latestMatchDay}T12:00:00`);
    return Number.isNaN(d.getTime()) ? new Date() : d;
  }, [latestMatchDay]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedDay, setSelectedDay] = useState(latestMatchDay);

  // Sync only when switching group (NOT when user clicks an empty day!)
  const prevGroupRef = useRef(groupId);
  useEffect(() => {
    if (prevGroupRef.current !== groupId) {
      prevGroupRef.current = groupId;
      const d = new Date(`${latestMatchDay}T12:00:00`);
      if (!Number.isNaN(d.getTime())) {
        setSelectedDay(latestMatchDay);
        setViewYear(d.getFullYear());
        setViewMonth(d.getMonth());
      }
    }
  }, [groupId, latestMatchDay]);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString("en-US", {
    month: "long",
    year: "numeric",
  });

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7; // Mon = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const arr = [];
    for (let i = 0; i < startOffset; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, "0")}-${String(d).padStart(
        2,
        "0"
      )}`;
      arr.push({ dayNum: d, iso, dayMatches: byDay.get(iso) || [] });
    }
    return arr;
  }, [viewYear, viewMonth, byDay]);

  const selectedMatches = byDay.get(selectedDay) || [];
  const todayStr = todayIso();

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function goToToday() {
    const d = new Date();
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDay(todayIso());
  }

  return (
    <div className="grp-cal-layout">
      {/* LEFT: MATCHES OF SELECTED DAY */}
      <div className="card-panel grp-cal-day-panel">
        <div className="grp-panel-head" style={{ marginBottom: 14 }}>
          <div>
            <h3 style={{ margin: 0 }}>{formatDayKey(selectedDay)}</h3>
            <div style={{ color: "var(--muted)", fontSize: "0.82rem", marginTop: 2 }}>
              {selectedMatches.length === 0
                ? "No matches recorded on this day"
                : `${selectedMatches.length} ${
                    selectedMatches.length === 1 ? "match" : "matches"
                  } played`}
            </div>
          </div>
        </div>

        {selectedMatches.length === 0 ? (
          <div style={{ color: "var(--muted)", fontSize: "0.9rem", padding: "18px 0" }}>
            No matches on this date. Click a highlighted day on the calendar to view its matches.
          </div>
        ) : (
          <div className="grp-lb-scroll" style={{ maxHeight: 460 }}>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {selectedMatches.map((m) => (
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
                        gap: 8,
                        flexShrink: 0,
                      }}
                    >
                      {m.resolvedFormat && m.resolvedFormat !== "Unspecified" && (
                        <span className="grp-format-pill subtle">{m.resolvedFormat}</span>
                      )}
                      <span
                        style={{
                          color: "var(--muted)",
                          fontSize: "0.8rem",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {m.players.length}p
                      </span>
                      <button
                        type="button"
                        className="qty-btn"
                        title="Delete match"
                        style={{ color: "#f87171" }}
                        onClick={() => onDeleteMatch(m.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>

                  {m.notes && (
                    <div style={{ color: "var(--muted)", fontSize: "0.8rem" }}>
                      Notes: {m.notes}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* RIGHT: LARGER CALENDAR */}
      <div className="card-panel grp-cal-panel">
        <div className="grp-cal-header">
          <button type="button" className="btn btn-compact" onClick={prevMonth}>
            <ChevronLeft size={15} />
          </button>
          <span className="grp-cal-month-label">{monthLabel}</span>
          <div style={{ display: "flex", gap: 6 }}>
            <button type="button" className="btn btn-compact" onClick={goToToday}>
              Today
            </button>
            <button type="button" className="btn btn-compact" onClick={nextMonth}>
              <ChevronRight size={15} />
            </button>
          </div>
        </div>

        <div className="grp-cal-weekdays">
          {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((wd) => (
            <div key={wd} className="grp-cal-wd">
              {wd}
            </div>
          ))}
        </div>

        <div className="grp-cal-grid">
          {cells.map((cell, idx) => {
            if (!cell) return <div key={`empty-${idx}`} className="grp-cal-cell empty" />;
            const count = cell.dayMatches.length;
            const isSelected = cell.iso === selectedDay;
            const isToday = cell.iso === todayStr;
            return (
              <button
                key={cell.iso}
                type="button"
                className={`grp-cal-cell ${count > 0 ? "has-matches" : ""} ${
                  isSelected ? "selected" : ""
                } ${isToday ? "today" : ""}`}
                onClick={() => setSelectedDay(cell.iso)}
              >
                <span className="grp-cal-day-num">{cell.dayNum}</span>
                {count > 0 && <span className="grp-cal-badge">{count}M</span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

export default function GroupsPage({ userId, onOpenProfile }) {
  // ---- GROUPS LIST STATE ----
  const [groups, setGroups] = useState([]);
  const [invitations, setInvitations] = useState([]);
  const [loadingGroups, setLoadingGroups] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  // ---- SELECTED GROUP DASHBOARD STATE ----
  const [selectedGroupId, setSelectedGroupId] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeSubTab, setActiveSubTab] = useState("leaderboards"); // leaderboards | history | h2h | members
  const [groupInfo, setGroupInfo] = useState(null);
  const [members, setMembers] = useState([]);
  const [groupDecks, setGroupDecks] = useState([]);
  const [matches, setMatches] = useState([]);
  const [pendingInvites, setPendingInvites] = useState([]);

  // Filters & internal modals
  const [formatFilter, setFormatFilter] = useState("ALL");
  const [playerCountFilter, setPlayerCountFilter] = useState("ALL");
  const [h2hPlayerId, setH2hPlayerId] = useState("");
  const [showNewMatch, setShowNewMatch] = useState(false);
  const [showGroupDecks, setShowGroupDecks] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showSettingsModal, setShowSettingsModal] = useState(false);

  // ---- LOAD GROUPS LIST + INVITATIONS ----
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
            groupName: gMap.get(inv.group_id) || "Group",
            inviterName: pMap.get(inv.inviter_id) || "Player",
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
        supabase.from("groups").select("*").in("id", gIds).order("name", { ascending: true }),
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

  // ---- LOAD SINGLE GROUP DETAIL ----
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
        supabase.from("groups").select("*").eq("id", gid).single(),
        supabase.from("group_members").select("user_id").eq("group_id", gid),
        supabase.from("group_decks").select("*").eq("group_id", gid).order("name", { ascending: true }),
        supabase
          .from("matches")
          .select("*")
          .eq("group_id", gid)
          .order("created_at", { ascending: false })
          .limit(300),
        supabase
          .from("group_invitations")
          .select("id, invitee_id, created_at")
          .eq("group_id", gid)
          .eq("status", "pending"),
      ]);

      // Resolve linked personal decks for ALL members via SECURITY DEFINER RPC
      let metaByGroupDeckId = new Map();
      const { data: rpcDecks, error: rpcErr } = await supabase.rpc(
        "get_group_linked_decks_meta",
        { p_group_id: gid }
      );
      if (!rpcErr && Array.isArray(rpcDecks)) {
        metaByGroupDeckId = new Map(rpcDecks.map((row) => [row.group_deck_id, row]));
      }

      const enrichedDecks = (deckRows || []).map((d) => {
        const meta = metaByGroupDeckId.get(d.id);
        const rawFmt = (d.format || meta?.format || "").trim();
        const rawOffset = d.bg_offset_y ?? meta?.bg_offset_y;
        return {
          ...d,
          resolvedFormat: rawFmt || "Unspecified",
          bg_image_url: d.bg_image_url || meta?.bg_image_url || "",
          bg_offset_y:
            rawOffset !== null && rawOffset !== undefined && !Number.isNaN(Number(rawOffset))
              ? Number(rawOffset)
              : 0.5,
        };
      });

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

      const decksMap = new Map(enrichedDecks.map((d) => [d.id, d]));

      const playersByMatch = new Map();
      for (const mp of mpRows) {
        if (!playersByMatch.has(mp.match_id)) playersByMatch.set(mp.match_id, []);
        const p = profMap.get(mp.user_id);
        const dk = decksMap.get(mp.group_deck_id);
        playersByMatch.get(mp.match_id).push({
          ...mp,
          nickname: (p?.nickname || "").trim() || String(mp.user_id || "").slice(0, 6),
          avatar_url: p?.avatar_url || "",
          deckName: dk?.name || "Deck",
          deckFormat: dk?.resolvedFormat || "Unspecified",
        });
      }

      const fullMatches = mList
        .map((m) => {
          const pls = (playersByMatch.get(m.id) || []).sort((a, b) => (a.seat || 99) - (b.seat || 99));
          let resolvedFormat = (m.format || "").trim();
          if (!resolvedFormat) {
            const fmtCounts = new Map();
            for (const pl of pls) {
              if (pl.deckFormat && pl.deckFormat !== "Unspecified") {
                fmtCounts.set(pl.deckFormat, (fmtCounts.get(pl.deckFormat) || 0) + 1);
              }
            }
            if (fmtCounts.size > 0) {
              resolvedFormat = [...fmtCounts.entries()].sort((a, b) => b[1] - a[1])[0][0];
            } else {
              resolvedFormat = "Unspecified";
            }
          }
          return {
            ...m,
            dateIso: m.played_on || m.created_at,
            resolvedFormat,
            players: pls,
          };
        })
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
      setGroupDecks(enrichedDecks);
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

  // ---- GROUPS LIST ACTIONS ----
  async function handleCreateGroup() {
    const name = window.prompt("New group name:");
    if (!name || !name.trim()) return;
    const clean = name.trim();
    const { data: gRow, error } = await supabase
      .from("groups")
      .insert({ name: clean, owner_id: userId })
      .select("id")
      .single();
    if (error) {
      window.alert(`Error creating group: ${error.message}`);
      return;
    }
    await supabase
      .from("group_members")
      .upsert({ group_id: gRow.id, user_id: userId }, { onConflict: "group_id,user_id" });
    loadMyGroups();
  }

  async function handleRenameGroup(g) {
    const next = window.prompt("New group name:", g.name);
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
      ? `Permanently delete the group "${g.name}"?`
      : `Leave the group "${g.name}"?\nYour matches and stats will remain saved if you decide to rejoin.`;
    if (!window.confirm(msg)) return;

    const { error } = await supabase.rpc("leave_group_safe", { p_group_id: g.id });
    if (error) {
      window.alert(`Error: ${error.message}`);
      return;
    }
    loadMyGroups();
  }

  async function handleRespondInvite(inv, accept) {
    if (accept) {
      const { error } = await supabase.rpc("accept_group_invitation", {
        p_invitation_id: inv.id,
      });
      if (error) {
        window.alert(`Error joining group: ${error.message}`);
        return;
      }
    } else {
      const { error } = await supabase
        .from("group_invitations")
        .update({ status: "declined" })
        .eq("id", inv.id);
      if (error) {
        window.alert(`Error declining invite: ${error.message}`);
        return;
      }
    }
    loadMyGroups();
  }

  // ---- GROUP DASHBOARD ACTIONS ----
  async function handleDeleteMatch(matchId) {
    if (!window.confirm("Delete this match from the group history?")) return;
    await supabase.from("match_players").delete().eq("match_id", matchId);
    const { error } = await supabase.from("matches").delete().eq("id", matchId);
    if (error) {
      window.alert(error.message);
      return;
    }
    loadGroupDetail(selectedGroupId);
  }

  async function handleRemoveMember(targetMember) {
    if (!window.confirm(`Remove ${targetMember.nickname} from the group?`)) return;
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

  function handlePlayerClick(targetUserId) {
    if (onOpenProfile && targetUserId) {
      onOpenProfile(targetUserId);
    }
  }

  // ---- AVAILABLE FORMATS & FILTERED MATCHES ----
  const availableFormats = useMemo(() => {
    const set = new Set();
    for (const m of matches) {
      if (m.resolvedFormat) set.add(m.resolvedFormat);
    }
    return Array.from(set).sort((a, b) => {
      if (a === "Unspecified") return 1;
      if (b === "Unspecified") return -1;
      return a.localeCompare(b);
    });
  }, [matches]);

  const filteredMatches = useMemo(() => {
    if (formatFilter === "ALL") return matches;
    return matches.filter((m) => m.resolvedFormat === formatFilter);
  }, [matches, formatFilter]);

  const historyMatches = useMemo(() => {
    if (playerCountFilter === "ALL") return filteredMatches;
    return filteredMatches.filter((m) => m.players.length === Number(playerCountFilter));
  }, [filteredMatches, playerCountFilter]);

  // ---- COMPUTED GROUP STATS (FILTERED BY FORMAT) ----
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
        streak: 0,
        streakLocked: false,
      });
    }

    for (const match of filteredMatches) {
      for (const pl of match.players) {
        if (!pMap.has(pl.user_id)) {
          pMap.set(pl.user_id, {
            user_id: pl.user_id,
            nickname: pl.nickname,
            avatar_url: pl.avatar_url,
            matches: 0,
            wins: 0,
            streak: 0,
            streakLocked: false,
          });
        }
        const ps = pMap.get(pl.user_id);
        ps.matches += 1;
        if (pl.is_winner) {
          ps.wins += 1;
          if (!ps.streakLocked) ps.streak += 1;
        } else {
          ps.streakLocked = true;
        }

        if (pl.group_deck_id) {
          if (!dMap.has(pl.group_deck_id)) {
            const dk = deckById.get(pl.group_deck_id);
            const ownerId = dk?.owner_id ?? dk?.user_id ?? pl.user_id;
            const ownerName = memberById.get(ownerId)?.nickname || pl.nickname;
            dMap.set(pl.group_deck_id, {
              id: pl.group_deck_id,
              name: dk?.name || pl.deckName || "Deck",
              format: dk?.resolvedFormat || "Unspecified",
              bg_image_url: dk?.bg_image_url || "",
              bg_offset_y: dk?.bg_offset_y ?? 0.5,
              ownerName,
              archived: Boolean(dk?.archived_at),
              matches: 0,
              wins: 0,
              streak: 0,
              streakLocked: false,
            });
          }
          const ds = dMap.get(pl.group_deck_id);
          ds.matches += 1;
          if (pl.is_winner) {
            ds.wins += 1;
            if (!ds.streakLocked) ds.streak += 1;
          } else {
            ds.streakLocked = true;
          }
        }
      }
    }

    const playerLeaderboard = Array.from(pMap.values())
      .filter((p) => formatFilter === "ALL" || p.matches > 0)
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
  }, [members, groupDecks, filteredMatches, formatFilter]);

  // Head-to-Head (H2H) for selected player
  const h2hRows = useMemo(() => {
    if (!h2hPlayerId) return [];
    const oppMap = new Map();
    for (const match of filteredMatches) {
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
  }, [filteredMatches, h2hPlayerId]);

  // Cumulative winrate trend over time for the selected H2H player
  const h2hTrendData = useMemo(() => {
    if (!h2hPlayerId) return [];
    const byDay = new Map();

    for (const m of filteredMatches) {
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
          date: day.slice(5).replace("-", "/"),
          winrate: Number(((cumWins / cumGames) * 100).toFixed(1)),
          games: cumGames,
          wins: cumWins,
        };
      });
  }, [filteredMatches, h2hPlayerId]);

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
  // RENDER 1: GROUPS LIST
  // =========================================================================
  if (!selectedGroupId) {
    return (
      <div>
        <div className="toolbar-row" style={{ justifyContent: "space-between", marginBottom: 16 }}>
          <div>
            <h2 style={{ fontSize: "1.5rem", marginBottom: 2 }}>Groups &amp; Matches</h2>
            <p style={{ color: "var(--muted)", fontSize: "0.86rem", margin: 0 }}>
              Track pods, leaderboards, and head-to-head stats with your playgroups.
            </p>
          </div>
          <button type="button" className="btn primary" onClick={handleCreateGroup}>
            <Plus size={16} /> New Group
          </button>
        </div>

        <div className="kpi-grid" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
          <div className="kpi-box">
            <div className="kpi-label">Active Groups</div>
            <div className="kpi-val">{groups.length}</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Total Matches</div>
            <div className="kpi-val">{totalMatchesAllGroups}</div>
          </div>
          <div className="kpi-box">
            <div className="kpi-label">Groups Created by You</div>
            <div className="kpi-val">{ownedGroupsCount}</div>
          </div>
        </div>

        {invitations.length > 0 && (
          <div className="invites-banner">
            <div style={{ fontWeight: 700, fontSize: "0.92rem", color: "#93c5fd", marginBottom: 8 }}>
              Group invitations received ({invitations.length})
            </div>
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {invitations.map((inv) => (
                <div key={inv.id} className="invite-row">
                  <div>
                    <strong>{inv.groupName}</strong>
                    <span style={{ color: "var(--muted)", fontSize: "0.84rem", marginLeft: 8 }}>
                      invited by {inv.inviterName}
                    </span>
                  </div>
                  <div style={{ display: "flex", gap: 8 }}>
                    <button
                      type="button"
                      className="btn primary btn-compact"
                      onClick={() => handleRespondInvite(inv, true)}
                    >
                      <Check size={14} /> Accept
                    </button>
                    <button
                      type="button"
                      className="btn btn-compact"
                      onClick={() => handleRespondInvite(inv, false)}
                    >
                      <X size={14} /> Decline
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
            placeholder="Search group..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
          />
        </div>

        {loadingGroups ? (
          <p style={{ color: "var(--muted)" }}>Loading groups...</p>
        ) : filteredGroups.length === 0 ? (
          <div className="card-panel" style={{ color: "var(--muted)" }}>
            {groups.length === 0
              ? "You're not part of any group yet. Click '+ New Group' to create one."
              : "No groups match your search."}
          </div>
        ) : (
          <div className="groups-cards-grid">
            {filteredGroups.map((g) => (
              <div
                key={g.id}
                className="group-grid-card grp-card-rich"
                onClick={() => {
                  setFormatFilter("ALL");
                  setPlayerCountFilter("ALL");
                  setActiveSubTab("leaderboards");
                  setSelectedGroupId(g.id);
                }}
              >
                <div className="folder-btn-top">
                  <span className={`role-pill ${g.isOwner ? "owner" : ""}`}>
                    {g.isOwner ? "Owner" : "Member"}
                  </span>
                  <div style={{ display: "flex", gap: 6 }} onClick={(e) => e.stopPropagation()}>
                    {g.isOwner && (
                      <button
                        type="button"
                        className="qty-btn"
                        title="Rename group"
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
                      <span>{g.membersCount <= 1 ? "Delete" : "Leave"}</span>
                    </button>
                  </div>
                </div>

                <div className="group-grid-title">{g.name}</div>

                <div className="grp-card-meta-pills">
                  <span className="grp-meta-pill">
                    <Users size={12} /> {g.membersCount} {g.membersCount === 1 ? "member" : "members"}
                  </span>
                  <span className="grp-meta-pill">
                    <Swords size={12} /> {g.matchesCount} {g.matchesCount === 1 ? "match" : "matches"}
                  </span>
                  {g.lastMatch && (
                    <span className="grp-meta-pill muted">Last: {formatShortDate(g.lastMatch)}</span>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    );
  }

  // =========================================================================
  // RENDER 2: GROUP DASHBOARD
  // =========================================================================
  const isOwner = String(groupInfo?.owner_id || "") === String(userId);
  const memberIdsSet = new Set(members.map((m) => m.user_id));
  const customBannerUrl = groupInfo?.banner_url || "";
  const bannerPosY = Math.round(
    (groupInfo?.banner_offset_y !== null && groupInfo?.banner_offset_y !== undefined
      ? Number(groupInfo.banner_offset_y)
      : 0.5) * 100
  );

  return (
    <div>
      {/* Hero Banner Header */}
      <div className="grp-hero-banner">
        {customBannerUrl && (
          <img
            src={customBannerUrl}
            alt=""
            className="grp-hero-bg"
            style={{ objectPosition: `center ${bannerPosY}%` }}
          />
        )}
        <div className={`grp-hero-overlay ${customBannerUrl ? "has-img" : ""}`} />

        <div className="grp-hero-content">
          <div style={{ display: "flex", alignItems: "center", gap: 14, flexWrap: "wrap" }}>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setSelectedGroupId(null);
                setFormatFilter("ALL");
                setPlayerCountFilter("ALL");
                loadMyGroups();
              }}
            >
              <ArrowLeft size={16} /> Groups
            </button>

            <div>
              <button
                type="button"
                className="grp-title-edit-btn"
                onClick={() => setShowSettingsModal(true)}
                title="Edit group name and banner"
              >
                <span>{groupInfo?.name || "Group"}</span>
                <Pencil size={15} className="grp-title-edit-icon" />
              </button>
              <div className="grp-avatar-stack-row">
                <div className="grp-avatar-stack">
                  {members.slice(0, 6).map((m) => (
                    <AvatarBadge
                      key={m.user_id}
                      name={m.nickname}
                      url={m.avatar_url}
                      size={24}
                      style={{ border: "2px solid #161b26", marginLeft: -6 }}
                    />
                  ))}
                </div>
                <span style={{ color: "#cbd5e1", fontSize: "0.82rem", textShadow: "0 1px 4px rgba(0,0,0,0.8)" }}>
                  {members.length > 0
                    ? members.map((m) => m.nickname).join(" • ")
                    : "Loading members..."}
                </span>
              </div>
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button type="button" className="btn" onClick={() => setShowGroupDecks(true)}>
              <Layers size={15} /> My Decks
            </button>
            <button type="button" className="btn" onClick={() => setShowInviteModal(true)}>
              <UserPlus size={15} /> Invite
            </button>
            <button type="button" className="btn primary" onClick={() => setShowNewMatch(true)}>
              <Plus size={16} /> New Match
            </button>
          </div>
        </div>
      </div>

      {/* 4 Neutral KPIs */}
      <div className="kpi-grid">
        <div className="kpi-box">
          <div className="kpi-label">Matches Played</div>
          <div className="kpi-val">{filteredMatches.length}</div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Members</div>
          <div className="kpi-val">{members.length}</div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Top Player</div>
          <div className="kpi-val" style={{ fontSize: "1.12rem" }}>
            {groupStats.topPlayer
              ? `${groupStats.topPlayer.nickname} (${groupStats.topPlayer.wr.toFixed(0)}%)`
              : "—"}
          </div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Top Deck</div>
          <div className="kpi-val" style={{ fontSize: "1.12rem" }}>
            {groupStats.topDeck
              ? `${groupStats.topDeck.name} (${groupStats.topDeck.wins}W)`
              : "—"}
          </div>
        </div>
      </div>

      {/* Sub-tabs + Right-aligned Filters (no filter icon) */}
      <div
        className="toolbar-row"
        style={{
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 16,
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <div className="seg-toggle">
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "leaderboards" ? "active" : ""}`}
            onClick={() => setActiveSubTab("leaderboards")}
          >
            <Trophy size={14} /> Leaderboards
          </button>
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "history" ? "active" : ""}`}
            onClick={() => setActiveSubTab("history")}
          >
            Match History ({filteredMatches.length})
          </button>
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "h2h" ? "active" : ""}`}
            onClick={() => setActiveSubTab("h2h")}
          >
            <Swords size={14} /> Head-to-Head
          </button>
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "members" ? "active" : ""}`}
            onClick={() => setActiveSubTab("members")}
          >
            <Users size={14} /> Members ({members.length})
          </button>
        </div>

        <div className="grp-format-filter-wrap">
          {activeSubTab === "history" && (
            <select
              className="select-input"
              value={playerCountFilter}
              onChange={(e) => setPlayerCountFilter(e.target.value)}
              aria-label="Filter by pod size"
            >
              <option value="ALL">All pods</option>
              <option value="2">2 players (1v1)</option>
              <option value="3">3 players</option>
              <option value="4">4 players</option>
              <option value="5">5 players</option>
            </select>
          )}

          <select
            className="select-input"
            value={formatFilter}
            onChange={(e) => setFormatFilter(e.target.value)}
            aria-label="Filter by format"
          >
            <option value="ALL">All Formats</option>
            {availableFormats.map((fmt) => (
              <option key={fmt} value={fmt}>
                {fmt}
              </option>
            ))}
          </select>
        </div>
      </div>

      {detailLoading ? (
        <p style={{ color: "var(--muted)" }}>Loading group data...</p>
      ) : activeSubTab === "leaderboards" ? (
        /* TAB 1: LEADERBOARDS (WITH INTERNAL SCROLLBAR) */
        <div className="grp-two-col">
          {/* Player Leaderboard */}
          <div className="card-panel">
            <div className="grp-panel-head">
              <h3>Player Leaderboard</h3>
              {formatFilter !== "ALL" && <span className="grp-format-pill">{formatFilter}</span>}
            </div>
            {groupStats.playerLeaderboard.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>No matches recorded for this format.</p>
            ) : (
              <div className="grp-lb-scroll">
                <div className="lb-list">
                  {groupStats.playerLeaderboard.map((p, idx) => {
                    const wrColor = getWinrateColor(p.wr);
                    return (
                      <div key={p.user_id} className={`lb-row grp-lb-card rank-tier-${idx + 1}`}>
                        <span className={`lb-rank rank-${idx + 1}`}>#{idx + 1}</span>
                        <button
                          type="button"
                          className="grp-player-link-avatar"
                          onClick={() => handlePlayerClick(p.user_id)}
                          title={`Open ${p.nickname}'s profile`}
                        >
                          <AvatarBadge name={p.nickname} url={p.avatar_url} size={34} />
                        </button>
                        <div style={{ flex: 1, minWidth: 0 }}>
                          <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                            <button
                              type="button"
                              className="grp-player-link"
                              onClick={() => handlePlayerClick(p.user_id)}
                            >
                              {p.nickname}
                            </button>
                            {p.streak >= 2 && (
                              <span className="grp-streak-badge" title={`${p.streak} win streak`}>
                                <Flame size={11} /> {p.streak}W
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: "0.78rem", color: "var(--muted)", marginBottom: 4 }}>
                            {p.wins}W / {p.matches}M
                          </div>
                          <div className="grp-wr-track">
                            <div
                              className="grp-wr-fill"
                              style={{ width: `${Math.min(100, Math.round(p.wr))}%`, background: wrColor }}
                            />
                          </div>
                        </div>
                        <strong style={{ color: wrColor, fontSize: "0.98rem", minWidth: 52, textAlign: "right" }}>
                          {p.wr.toFixed(1)}%
                        </strong>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Deck Leaderboard */}
          <div className="card-panel">
            <div className="grp-panel-head">
              <h3>Deck Leaderboard</h3>
              {formatFilter !== "ALL" && <span className="grp-format-pill">{formatFilter}</span>}
            </div>
            {groupStats.deckLeaderboard.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>No deck stats for this format.</p>
            ) : (
              <div className="grp-lb-scroll">
                <div className="lb-list">
                  {groupStats.deckLeaderboard.map((d, idx) => {
                    const wrColor = getWinrateColor(d.wr);
                    const posY = Math.round((d.bg_offset_y ?? 0.5) * 100);
                    return (
                      <div key={d.id} className={`lb-row grp-lb-card grp-lb-deck-card rank-tier-${idx + 1}`}>
                        {d.bg_image_url && (
                          <>
                            <img
                              src={d.bg_image_url}
                              alt=""
                              className="grp-lb-deck-bg"
                              style={{ objectPosition: `center ${posY}%` }}
                            />
                            <div className="grp-lb-deck-fade" />
                          </>
                        )}
                        <span className={`lb-rank rank-${idx + 1}`} style={{ position: "relative", zIndex: 1 }}>
                          #{idx + 1}
                        </span>
                        <div style={{ flex: 1, minWidth: 0, position: "relative", zIndex: 1 }}>
                          <div
                            style={{
                              fontWeight: 700,
                              fontSize: "0.95rem",
                              display: "flex",
                              gap: 6,
                              alignItems: "center",
                              flexWrap: "wrap",
                            }}
                          >
                            <span>{d.name}</span>
                            {d.format && d.format !== "Unspecified" && (
                              <span className="grp-format-pill subtle">{d.format}</span>
                            )}
                            {d.streak >= 2 && (
                              <span className="grp-streak-badge" title={`${d.streak} win streak`}>
                                <Flame size={11} /> {d.streak}W
                              </span>
                            )}
                            {d.archived && <span className="set-badge">Archived</span>}
                          </div>
                          <div style={{ fontSize: "0.78rem", color: "#cbd5e1", marginBottom: 4 }}>
                            {d.ownerName} · {d.wins}W / {d.matches}M
                          </div>
                          <div className="grp-wr-track">
                            <div
                              className="grp-wr-fill"
                              style={{ width: `${Math.min(100, Math.round(d.wr))}%`, background: wrColor }}
                            />
                          </div>
                        </div>
                        <strong
                          className="grp-lb-wr-pill"
                          style={{
                            color: wrColor,
                            fontSize: "0.95rem",
                            minWidth: 56,
                            textAlign: "right",
                            position: "relative",
                            zIndex: 1,
                          }}
                        >
                          {d.wr.toFixed(1)}%
                        </strong>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>
      ) : activeSubTab === "history" ? (
        /* TAB 2: MATCH HISTORY (MATCHES LEFT, CALENDAR RIGHT) */
        <GroupMatchCalendar
          groupId={selectedGroupId}
          matches={historyMatches}
          onDeleteMatch={handleDeleteMatch}
        />
      ) : activeSubTab === "h2h" ? (
        /* TAB 3: HEAD-TO-HEAD + WINRATE TREND CHART */
        <div className="card-panel">
          <div className="toolbar-row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <h3>Head-to-Head</h3>
              {formatFilter !== "ALL" && <span className="grp-format-pill">{formatFilter}</span>}
            </div>
            <select
              className="select-input"
              value={h2hPlayerId}
              onChange={(e) => setH2hPlayerId(e.target.value)}
            >
              {members.map((m) => (
                <option key={m.user_id} value={m.user_id}>
                  Player: {m.nickname}
                </option>
              ))}
            </select>
          </div>

          {h2hRows.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>No head-to-head matches recorded for this filter.</p>
          ) : (
            <div className="col-table-wrap">
              <table className="col-table">
                <thead>
                  <tr>
                    <th>Opponent</th>
                    <th className="col-th-center">Matches Together</th>
                    <th className="col-th-center">Wins</th>
                    <th className="col-th-center">Opponent Wins</th>
                    <th className="col-th-right">Winrate in Shared Pods</th>
                  </tr>
                </thead>
                <tbody>
                  {h2hRows.map((r) => (
                    <tr key={r.user_id} className="col-tr">
                      <td>
                        <div style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
                          <AvatarBadge name={r.nickname} url={r.avatar_url} size={26} />
                          <button
                            type="button"
                            className="grp-player-link"
                            onClick={() => handlePlayerClick(r.user_id)}
                          >
                            {r.nickname}
                          </button>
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
            <h4 style={{ marginBottom: 10, fontSize: "0.98rem" }}>Group Winrate Trend</h4>
            {h2hTrendData.length === 0 ? (
              <p style={{ color: "var(--muted)", fontSize: "0.88rem" }}>
                No matches available to plot trend.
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
                        `${val}% (${item.payload.wins}W / ${item.payload.games}M)`,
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
        /* TAB 4: MEMBERS & PENDING INVITATIONS */
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <div className="card-panel">
            <h3 style={{ marginBottom: 12 }}>Group Members</h3>
            <div className="lb-list">
              {members.map((m) => {
                const st = groupStats.playerLeaderboard.find((p) => p.user_id === m.user_id);
                return (
                  <div key={m.user_id} className="lb-row">
                    <button
                      type="button"
                      className="grp-player-link-avatar"
                      onClick={() => handlePlayerClick(m.user_id)}
                      title={`Open ${m.nickname}'s profile`}
                    >
                      <AvatarBadge name={m.nickname} url={m.avatar_url} size={34} />
                    </button>
                    <div style={{ flex: 1 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                        <button
                          type="button"
                          className="grp-player-link"
                          onClick={() => handlePlayerClick(m.user_id)}
                        >
                          {m.nickname}
                        </button>
                        {m.isOwner && (
                          <span className="role-pill owner" style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                            <Crown size={11} /> Owner
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
                        {st ? `${st.wins} wins out of ${st.matches} matches (${st.wr.toFixed(1)}%)` : "0 matches"}
                      </div>
                    </div>

                    {isOwner && !m.isOwner && (
                      <button
                        type="button"
                        className="btn btn-compact"
                        style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.35)" }}
                        onClick={() => handleRemoveMember(m)}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {pendingInvites.length > 0 && (
            <div className="card-panel">
              <h3 style={{ marginBottom: 10 }}>Pending Invitations ({pendingInvites.length})</h3>
              <div className="lb-list">
                {pendingInvites.map((inv) => (
                  <div key={inv.id} className="lb-row">
                    <span style={{ flex: 1, fontWeight: 600 }}>{inv.nickname}</span>
                    <span style={{ color: "var(--muted)", fontSize: "0.82rem" }}>
                      Sent on {formatShortDate(inv.created_at)}
                    </span>
                    {isOwner && (
                      <button
                        type="button"
                        className="btn btn-compact"
                        onClick={() => handleCancelInvite(inv.id)}
                      >
                        Cancel
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODALS */}
      {showSettingsModal && groupInfo && (
        <GroupSettingsModal
          groupInfo={groupInfo}
          isOwner={isOwner}
          onClose={() => setShowSettingsModal(false)}
          onSaved={(updated) => {
            setGroupInfo((prev) => (prev ? { ...prev, ...updated } : prev));
          }}
        />
      )}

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