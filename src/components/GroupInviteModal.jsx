import { useEffect, useState } from "react";
import { UserPlus, X } from "lucide-react";
import { supabase } from "../lib/supabase";

export default function GroupInviteModal({
  groupId,
  currentUserId,
  existingMemberIds,
  onClose,
  onInvited,
}) {
  const [identifier, setIdentifier] = useState("");
  const [suggestions, setSuggestions] = useState([]);
  const [sending, setSending] = useState(false);
  const [status, setStatus] = useState({ msg: "", type: "" });

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !sending) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, sending]);

  useEffect(() => {
    const q = identifier.trim();
    if (q.length < 2 || q.includes("@")) {
      setSuggestions([]);
      return;
    }
    let cancelled = false;
    const timer = setTimeout(async () => {
      const { data } = await supabase
        .from("profiles")
        .select("id, nickname")
        .ilike("nickname", `%${q}%`)
        .limit(8);
      if (!cancelled) {
        const filtered = (data || []).filter((p) => !existingMemberIds.has(p.id));
        setSuggestions(filtered);
      }
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [identifier, existingMemberIds]);

  async function sendInvite(targetQuery = identifier) {
    const q = String(targetQuery || "").trim();
    if (!q) return;

    setSending(true);
    setStatus({ msg: "", type: "" });
    try {
      let targetUid = null;

      if (q.includes("@")) {
        const { data: rpcData } = await supabase.rpc("get_user_id_by_email", {
          email_in: q.toLowerCase(),
        });
        if (Array.isArray(rpcData) && rpcData[0]?.id) {
          targetUid = rpcData[0].id;
        }
      }

      if (!targetUid) {
        const { data: profData } = await supabase
          .from("profiles")
          .select("id, nickname")
          .ilike("nickname", q)
          .limit(1);
        if (profData && profData[0]?.id) {
          targetUid = profData[0].id;
        }
      }

      if (!targetUid) {
        setStatus({ msg: `Nessun utente trovato con "${q}".`, type: "err" });
        return;
      }

      if (existingMemberIds.has(targetUid)) {
        setStatus({ msg: "Questo utente fa già parte del gruppo.", type: "err" });
        return;
      }

      const { error } = await supabase.from("group_invitations").upsert(
        {
          group_id: groupId,
          inviter_id: currentUserId,
          invitee_id: targetUid,
          status: "pending",
        },
        { onConflict: "group_id,invitee_id" }
      );

      if (error) throw error;

      setStatus({ msg: "Invito inviato! L'utente potrà accettarlo nella sua sezione Gruppi.", type: "ok" });
      setIdentifier("");
      setSuggestions([]);
      onInvited?.();
    } catch (err) {
      setStatus({ msg: err.message || "Errore durante l'invio dell'invito.", type: "err" });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={() => !sending && onClose()}>
      <div className="modal-box" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Invita Membro nel Gruppo</h3>
          <button type="button" className="modal-close-inline" onClick={() => !sending && onClose()}>
            <X size={18} />
          </button>
        </div>

        <p style={{ color: "var(--muted)", fontSize: "0.86rem" }}>
          Inserisci lo <strong>username</strong> oppure l'<strong>email</strong> dell'account ManaStat da invitare.
        </p>

        <div style={{ display: "flex", gap: 8 }}>
          <input
            className="input"
            autoFocus
            placeholder="Username o email@esempio.com"
            value={identifier}
            disabled={sending}
            onChange={(e) => setIdentifier(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && identifier.trim()) sendInvite();
            }}
          />
          <button
            type="button"
            className="btn primary"
            disabled={sending || !identifier.trim()}
            onClick={() => sendInvite()}
          >
            <UserPlus size={15} /> Invita
          </button>
        </div>

        {suggestions.length > 0 && (
          <div className="picker-list" style={{ maxHeight: 170 }}>
            {suggestions.map((s) => (
              <button
                key={s.id}
                type="button"
                className="picker-item"
                onClick={() => {
                  setIdentifier(s.nickname);
                  sendInvite(s.nickname);
                }}
              >
                {s.nickname}
              </button>
            ))}
          </div>
        )}

        {status.msg && <p className={`status-msg ${status.type}`}>{status.msg}</p>}

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={sending}>
            Chiudi
          </button>
        </div>
      </div>
    </div>
  );
}