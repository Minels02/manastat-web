import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";

export default function BinderCardsModal({
  binder,
  allItems,
  initialItemIds,
  onClose,
  onSave,
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(() => new Set(initialItemIds || []));
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !saving) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, saving]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return allItems
      .filter((it) => {
        if (!q) return true;
        const hay = `${it.name || ""} ${it.set_code || ""} ${it.set_name || ""}`.toLowerCase();
        return hay.includes(q);
      })
      .sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
  }, [allItems, query]);

  function toggleId(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function handleConfirm() {
    setSaving(true);
    try {
      await onSave(binder.id, Array.from(selected));
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="modal-backdrop" onClick={() => !saving && onClose()}>
      <div className="modal-box modal-import" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Carte nel binder: {binder.name}</h3>
          <button type="button" className="modal-close-inline" onClick={() => !saving && onClose()}>
            <X size={18} />
          </button>
        </div>

        <input
          className="input"
          autoFocus
          placeholder="Cerca carte nella tua collezione..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        <div style={{ fontSize: "0.84rem", color: "var(--muted)" }}>
          Selezionate: <strong>{selected.size}</strong> stampe
        </div>

        <div className="binder-picker-list">
          {filtered.length === 0 ? (
            <div className="picker-empty">Nessuna carta trovata.</div>
          ) : (
            filtered.map((it) => {
              const checked = selected.has(it.id);
              return (
                <label key={it.id} className={`binder-picker-row ${checked ? "checked" : ""}`}>
                  <input
                    type="checkbox"
                    checked={checked}
                    onChange={() => toggleId(it.id)}
                  />
                  <span style={{ flex: 1, fontWeight: 600, fontSize: "0.88rem" }}>{it.name}</span>
                  <span className="set-badge">{String(it.set_code || "").toUpperCase()}</span>
                  {it.foil && <span className="foil-pill">FOIL</span>}
                  <span style={{ color: "var(--muted)", fontSize: "0.8rem", minWidth: 28, textAlign: "right" }}>
                    {Math.max(1, Number(it.quantity || 1))}x
                  </span>
                </label>
              );
            })
          )}
        </div>

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={saving}>Annulla</button>
          <button type="button" className="btn primary" onClick={handleConfirm} disabled={saving}>
            {saving ? "Salvataggio..." : "Salva nel Binder"}
          </button>
        </div>
      </div>
    </div>
  );
}