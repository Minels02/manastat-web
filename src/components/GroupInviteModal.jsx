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
        setStatus({ msg: `No user found with "${q}".`, type: "err" });
        return;
      }

      if (existingMemberIds.has(targetUid)) {
        setStatus({ msg: "This user is already a member of the group.", type: "err" });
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

      setStatus({ msg: "Invitation sent! The user can accept it in their Groups section.", type: "ok" });
      setIdentifier("");
      setSuggestions([]);
      onInvited?.();
    } catch (err) {
      setStatus({ msg: err.message || "Error sending invitation.", type: "err" });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={() => !sending && onClose()}>
      <div className="modal-box" style={{ maxWidth: 480 }} onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Invite Member to Group</h3>
          <button type="button" className="modal-close-inline" onClick={() => !sending && onClose()}>
            <X size={18} />
          </button>
        </div>

        <p style={{ color: "var(--muted)", fontSize: "0.86rem" }}>
          Enter the <strong>username</strong> or <strong>email</strong> of the ManaStat account to invite.
        </p>

        <div style={{ display: "flex", gap: 8 }}>
          <input
            className="input"
            autoFocus
            placeholder="Username or email@example.com"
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
            <UserPlus size={15} /> Invite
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
            Close
          </button>
        </div>
      </div>
    </div>
  );
}