import { useEffect, useState } from "react";
import { Trophy, X } from "lucide-react";
import { supabase } from "../lib/supabase";

function getDecksForMember(userId, activeGroupDecks) {
  const owned = activeGroupDecks.filter((d) => {
    const owner = d.owner_id ?? d.user_id ?? null;
    return owner && String(owner) === String(userId);
  });
  if (owned.length) return owned;
  return activeGroupDecks.filter((d) => !(d.owner_id ?? d.user_id));
}

export default function GroupNewMatchModal({
  groupId,
  currentUserId,
  members,
  groupDecks,
  onClose,
  onSaved,
}) {
  const activeDecks = groupDecks.filter((d) => !d.archived_at);

  const [participants, setParticipants] = useState(() => {
    const init = {};
    for (const m of members) {
      const mDecks = getDecksForMember(m.user_id, activeDecks);
      init[m.user_id] = {
        included: true,
        deckId: mDecks[0]?.id || "",
      };
    }
    return init;
  });

  const [winnerId, setWinnerId] = useState(members[0]?.user_id || "");
  const [notes, setNotes] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  function toggleParticipant(uid) {
    setParticipants((prev) => {
      const nextIncluded = !prev[uid]?.included;
      const updated = {
        ...prev,
        [uid]: { ...prev[uid], included: nextIncluded },
      };
      if (!nextIncluded && winnerId === uid) {
        const firstOther = members.find((m) => m.user_id !== uid && updated[m.user_id]?.included);
        setWinnerId(firstOther?.user_id || "");
      } else if (nextIncluded && !winnerId) {
        setWinnerId(uid);
      }
      return updated;
    });
  }

  function setMemberDeck(uid, deckId) {
    setParticipants((prev) => ({
      ...prev,
      [uid]: { ...prev[uid], deckId },
    }));
  }

  async function handleSave() {
    setError("");
    const activePlayers = members.filter((m) => participants[m.user_id]?.included);
    if (activePlayers.length < 2) {
      setError("Seleziona almeno 2 partecipanti.");
      return;
    }

    const rows = [];
    for (let i = 0; i < activePlayers.length; i++) {
      const m = activePlayers[i];
      const deckId = participants[m.user_id]?.deckId || "";
      if (!deckId) {
        setError(`Seleziona un mazzo per ${m.nickname}.`);
        return;
      }
      rows.push({
        user_id: m.user_id,
        group_deck_id: deckId,
        is_winner: m.user_id === winnerId,
        seat: i + 1,
      });
    }

    if (!winnerId || !rows.some((r) => r.is_winner)) {
      setError("Seleziona il vincitore della partita.");
      return;
    }

    setSaving(true);
    try {
      const { data: matchRow, error: mErr } = await supabase
        .from("matches")
        .insert({
          group_id: groupId,
          played_on: new Date().toISOString(),
          created_by: currentUserId,
          notes: notes.trim() || null,
        })
        .select("id")
        .single();

      if (mErr) throw mErr;

      const payload = rows.map((r) => ({ ...r, match_id: matchRow.id }));
      const { error: mpErr } = await supabase.from("match_players").insert(payload);
      if (mpErr) throw mpErr;

      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message || "Errore durante il salvataggio della partita.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={() => !saving && onClose()}>
      <div className="modal-box modal-import" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Nuova Partita di Gruppo</h3>
          <button type="button" className="modal-close-inline" onClick={() => !saving && onClose()}>
            <X size={18} />
          </button>
        </div>

        <p style={{ color: "var(--muted)", fontSize: "0.86rem" }}>
          Spunta i giocatori presenti al tavolo, scegli il mazzo usato e indica chi ha vinto.
        </p>

        <div className="match-players-form">
          {members.map((m) => {
            const st = participants[m.user_id] || { included: false, deckId: "" };
            const mDecks = getDecksForMember(m.user_id, activeDecks);
            const isWin = winnerId === m.user_id && st.included;

            return (
              <div
                key={m.user_id}
                className={`match-player-row ${st.included ? "" : "excluded"} ${isWin ? "is-winner" : ""}`}
              >
                <label className="match-player-check">
                  <input
                    type="checkbox"
                    checked={st.included}
                    onChange={() => toggleParticipant(m.user_id)}
                  />
                  <strong>{m.nickname}</strong>
                </label>

                <select
                  className="select-input"
                  style={{ flex: 1, minWidth: 160, padding: "7px 10px", fontSize: "0.85rem" }}
                  disabled={!st.included}
                  value={st.deckId}
                  onChange={(e) => setMemberDeck(m.user_id, e.target.value)}
                >
                  <option value="">— Seleziona mazzo —</option>
                  {mDecks.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name}
                    </option>
                  ))}
                </select>

                <label className={`winner-pill ${isWin ? "active" : ""}`}>
                  <input
                    type="radio"
                    name="match-winner"
                    disabled={!st.included}
                    checked={isWin}
                    onChange={() => setWinnerId(m.user_id)}
                  />
                  <Trophy size={13} />
                  <span>Vincitore</span>
                </label>
              </div>
            );
          })}
        </div>

        <div className="detail-field">
          <label>Note (opzionali)</label>
          <input
            className="input"
            placeholder="Es. pod da 4, combo al turno 6..."
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            disabled={saving}
          />
        </div>

        {error && <p className="status-msg err">{error}</p>}

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={saving}>
            Annulla
          </button>
          <button type="button" className="btn primary" onClick={handleSave} disabled={saving}>
            {saving ? "Salvataggio..." : "Salva Partita"}
          </button>
        </div>
      </div>
    </div>
  );
}