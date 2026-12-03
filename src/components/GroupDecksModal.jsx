import { useEffect, useState } from "react";
import { Pencil, Plus, Trash2, X } from "lucide-react";
import { supabase } from "../lib/supabase";

export default function GroupDecksModal({
  groupId,
  userId,
  groupDecks,
  deckStatsMap,
  onClose,
  onChanged,
}) {
  const [personalDecks, setPersonalDecks] = useState([]);
  const [loadingPersonal, setLoadingPersonal] = useState(true);
  const [customName, setCustomName] = useState("");
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState({ msg: "", type: "" });

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !busy) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, busy]);

  useEffect(() => {
    let cancelled = false;
    async function loadMine() {
      setLoadingPersonal(true);
      const { data } = await supabase
        .from("decks")
        .select("id, name, format, type")
        .eq("owner_id", userId)
        .order("name", { ascending: true });
      if (!cancelled) {
        setPersonalDecks(data || []);
        setLoadingPersonal(false);
      }
    }
    loadMine();
    return () => { cancelled = true; };
  }, [userId]);

  const myActiveGroupDecks = groupDecks.filter((d) => {
    const owner = d.owner_id ?? d.user_id ?? null;
    return String(owner) === String(userId) && !d.archived_at;
  });

  const myArchivedGroupDecks = groupDecks.filter((d) => {
    const owner = d.owner_id ?? d.user_id ?? null;
    return String(owner) === String(userId) && Boolean(d.archived_at);
  });

  const activeNamesLower = new Set(myActiveGroupDecks.map((d) => String(d.name || "").trim().toLowerCase()));

  async function addDeckToGroup(name, personalDeckId = null) {
    const clean = String(name || "").trim();
    if (!clean) return;
    setStatus({ msg: "", type: "" });

    if (activeNamesLower.has(clean.toLowerCase())) {
      setStatus({ msg: `You already have an active deck named "${clean}" in this group.`, type: "err" });
      return;
    }

    // Check if an archived deck with the same name exists
    const archivedMatch = myArchivedGroupDecks.find(
      (d) => String(d.name || "").trim().toLowerCase() === clean.toLowerCase()
    );

    setBusy(true);
    try {
      if (archivedMatch) {
        const restore = window.confirm(
          `You previously had a deck named "${archivedMatch.name}" in this group with saved stats.\n\nDo you want to relink the old stats? (Click Cancel to choose a different name)`
        );
        if (!restore) {
          setBusy(false);
          return;
        }
        const upd = { archived_at: null, name: clean };
        if (personalDeckId) upd.deck_id = personalDeckId;
        const { error } = await supabase
          .from("group_decks")
          .update(upd)
          .eq("id", archivedMatch.id);
        if (error) throw error;
        setStatus({ msg: `Deck "${clean}" restored with previous stats!`, type: "ok" });
      } else {
        const payload = { group_id: groupId, owner_id: userId, name: clean };
        if (personalDeckId) payload.deck_id = personalDeckId;
        const { error } = await supabase.from("group_decks").insert(payload);
        if (error) throw error;
        setStatus({ msg: `Deck "${clean}" added to the group.`, type: "ok" });
      }

      setCustomName("");
      await onChanged?.();
    } catch (err) {
      setStatus({ msg: err.message || "Error adding deck.", type: "err" });
    } finally {
      setBusy(false);
    }
  }

  async function renameGroupDeck(deck) {
    const next = window.prompt("New deck name in the group:", deck.name);
    if (!next || !next.trim() || next.trim() === deck.name) return;
    setBusy(true);
    try {
      const { error } = await supabase
        .from("group_decks")
        .update({ name: next.trim() })
        .eq("id", deck.id);
      if (error) throw error;
      await onChanged?.();
    } catch (err) {
      setStatus({ msg: err.message, type: "err" });
    } finally {
      setBusy(false);
    }
  }

  async function removeOrArchiveGroupDeck(deck) {
    if (!window.confirm(`Remove "${deck.name}" from your active group decks?`)) return;
    setBusy(true);
    setStatus({ msg: "", type: "" });
    try {
      const { data: usedRows, error: checkErr } = await supabase
        .from("match_players")
        .select("match_id")
        .eq("group_deck_id", deck.id)
        .limit(1);

      if (checkErr) throw checkErr;

      if (usedRows && usedRows.length > 0) {
        const { error: archErr } = await supabase
          .from("group_decks")
          .update({ archived_at: new Date().toISOString() })
          .eq("id", deck.id);
        if (archErr) throw archErr;
        setStatus({
          msg: `"${deck.name}" archived: removed from selectors, but stats remain on the leaderboard.`,
          type: "ok",
        });
      } else {
        const { error: delErr } = await supabase
          .from("group_decks")
          .delete()
          .eq("id", deck.id);
        if (delErr) throw delErr;
        setStatus({ msg: `"${deck.name}" deleted.`, type: "ok" });
      }

      await onChanged?.();
    } catch (err) {
      setStatus({ msg: err.message, type: "err" });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={() => !busy && onClose()}>
      <div className="modal-box modal-add-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>My Group Decks</h3>
          <button type="button" className="modal-close-inline" onClick={() => !busy && onClose()}>
            <X size={18} />
          </button>
        </div>

        <div className="gdecks-grid">
          {/* Left: decks already in group */}
          <div className="add-col">
            <div className="add-col-title">Active decks in group ({myActiveGroupDecks.length})</div>
            <div className="picker-list" style={{ maxHeight: 360 }}>
              {myActiveGroupDecks.length === 0 ? (
                <div className="picker-empty">You haven&apos;t added any decks to this group yet.</div>
              ) : (
                myActiveGroupDecks.map((d) => {
                  const st = deckStatsMap.get(d.id) || { matches: 0, wins: 0 };
                  const wr = st.matches > 0 ? ((st.wins / st.matches) * 100).toFixed(0) : "0";
                  return (
                    <div key={d.id} className="gdeck-item-row">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 700, fontSize: "0.9rem" }}>{d.name}</div>
                        <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                          {st.matches} matches · {st.wins} wins ({wr}%)
                        </div>
                      </div>
                      <button
                        type="button"
                        className="qty-btn"
                        title="Rename"
                        disabled={busy}
                        onClick={() => renameGroupDeck(d)}
                      >
                        <Pencil size={13} />
                      </button>
                      <button
                        type="button"
                        className="qty-btn"
                        title="Remove / Archive"
                        disabled={busy}
                        onClick={() => removeOrArchiveGroupDeck(d)}
                        style={{ color: "#f87171" }}
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Right: personal decks + custom name */}
          <div className="add-col">
            <div className="add-col-title">Add from your personal decks</div>
            <div className="picker-list" style={{ maxHeight: 245 }}>
              {loadingPersonal ? (
                <div className="picker-empty">Loading personal decks...</div>
              ) : personalDecks.length === 0 ? (
                <div className="picker-empty">No personal decks found.</div>
              ) : (
                personalDecks.map((pd) => {
                  const alreadyIn = activeNamesLower.has(String(pd.name || "").trim().toLowerCase());
                  return (
                    <div key={pd.id} className="gdeck-item-row">
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>{pd.name}</div>
                        <div style={{ fontSize: "0.76rem", color: "var(--muted)" }}>
                          {pd.format || pd.type || "Deck"}
                        </div>
                      </div>
                      {alreadyIn ? (
                        <span className="set-badge">In group</span>
                      ) : (
                        <button
                          type="button"
                          className="btn btn-compact primary"
                          disabled={busy}
                          onClick={() => addDeckToGroup(pd.name, pd.id)}
                        >
                          <Plus size={13} /> Add
                        </button>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            <div className="custom-deck-box">
              <div className="add-col-title" style={{ marginBottom: 4 }}>
                Or enter a custom name
              </div>
              <div style={{ display: "flex", gap: 8 }}>
                <input
                  className="input"
                  style={{ padding: "7px 10px", fontSize: "0.86rem" }}
                  placeholder="e.g. Bloomburrow Precon..."
                  value={customName}
                  disabled={busy}
                  onChange={(e) => setCustomName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && customName.trim()) addDeckToGroup(customName);
                  }}
                />
                <button
                  type="button"
                  className="btn primary btn-compact"
                  disabled={busy || !customName.trim()}
                  onClick={() => addDeckToGroup(customName)}
                >
                  Add
                </button>
              </div>
            </div>
          </div>
        </div>

        {status.msg && <p className={`status-msg ${status.type}`}>{status.msg}</p>}

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={busy}>
            Close
          </button>
        </div>
      </div>
    </div>
  );
}