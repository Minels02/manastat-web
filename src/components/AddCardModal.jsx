import { useEffect, useMemo, useState } from "react";
import { X } from "lucide-react";
import { supabase } from "../lib/supabase";
import { extractCardImages, parseEurPrice, scryfallToCollectionRow } from "../lib/scryfall";

export default function AddCardModal({ userId, onClose, onSaved }) {
  const [searchText, setSearchText] = useState("");
  const [names, setNames] = useState([]);
  const [selectedName, setSelectedName] = useState("");
  const [prints, setPrints] = useState([]);
  const [setFilter, setSetFilter] = useState("");
  const [selectedPrint, setSelectedPrint] = useState(null);
  const [isFoil, setIsFoil] = useState(false);
  const [qty, setQty] = useState(1);
  const [loadingNames, setLoadingNames] = useState(false);
  const [loadingPrints, setLoadingPrints] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // 1. Ricerca nomi su Scryfall (debounce 300ms)
  useEffect(() => {
    const q = searchText.trim();
    if (q.length < 2) {
      setNames([]);
      return;
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      setLoadingNames(true);
      setError("");
      try {
        const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=cards`;
        const resp = await fetch(url);
        if (!resp.ok) {
          if (!cancelled) setNames([]);
          return;
        }
        const json = await resp.json();
        const uniqueNames = [];
        const seen = new Set();
        for (const c of (json.data || []).slice(0, 35)) {
          const n = String(c.name || "").trim();
          if (n && !seen.has(n)) {
            seen.add(n);
            uniqueNames.push(n);
          }
        }
        if (!cancelled) {
          setNames(uniqueNames);
          if (uniqueNames.length > 0) setSelectedName(uniqueNames[0]);
        }
      } catch {
        if (!cancelled) setNames([]);
      } finally {
        if (!cancelled) setLoadingNames(false);
      }
    }, 300);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [searchText]);

  // 2. Carica tutte le stampe della carta selezionata
  useEffect(() => {
    if (!selectedName) {
      setPrints([]);
      setSelectedPrint(null);
      return;
    }

    let cancelled = false;
    async function loadPrints() {
      setLoadingPrints(true);
      setSetFilter("");
      try {
        const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(`!"${selectedName}"`)}&unique=prints&order=released&dir=desc`;
        const resp = await fetch(url);
        if (!resp.ok) {
          if (!cancelled) {
            setPrints([]);
            setSelectedPrint(null);
          }
          return;
        }
        const json = await resp.json();
        const data = json.data || [];
        if (!cancelled) {
          setPrints(data);
          setSelectedPrint(data[0] || null);
        }
      } catch {
        if (!cancelled) {
          setPrints([]);
          setSelectedPrint(null);
        }
      } finally {
        if (!cancelled) setLoadingPrints(false);
      }
    }

    loadPrints();
    return () => {
      cancelled = true;
    };
  }, [selectedName]);

  // Adegua il flag Foil alle finiture disponibili per quella stampa
  useEffect(() => {
    if (!selectedPrint) return;
    const finishes = selectedPrint.finishes || [];
    if (finishes.length === 1 && (finishes[0] === "foil" || finishes[0] === "etched")) {
      setIsFoil(true);
    } else if (finishes.includes("nonfoil") && !finishes.includes("foil") && !finishes.includes("etched")) {
      setIsFoil(false);
    }
  }, [selectedPrint]);

  const filteredPrints = useMemo(() => {
    const f = setFilter.trim().toLowerCase();
    if (!f) return prints;
    return prints.filter((p) => {
      const hay = `[${p.set || ""}] ${p.set_name || ""} #${p.collector_number || ""}`.toLowerCase();
      return hay.includes(f);
    });
  }, [prints, setFilter]);

  async function handleConfirm() {
    if (!selectedPrint || !userId) return;
    setSaving(true);
    setError("");

    try {
      const row = scryfallToCollectionRow(selectedPrint, userId, isFoil, qty);
      const { data: existing, error: selErr } = await supabase
        .from("user_collection")
        .select("id, quantity")
        .eq("user_id", userId)
        .eq("scryfall_id", row.scryfall_id)
        .eq("foil", row.foil)
        .maybeSingle();

      if (selErr) throw selErr;

      if (existing) {
        const { error: updErr } = await supabase
          .from("user_collection")
          .update({
            quantity: Math.max(1, Number(existing.quantity || 0)) + row.quantity,
            price_eur: row.price_eur,
            price_eur_foil: row.price_eur_foil,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id)
          .eq("user_id", userId);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from("user_collection").insert(row);
        if (insErr) throw insErr;
      }

      onSaved?.();
      onClose();
    } catch (err) {
      setError(err.message || "Errore durante il salvataggio.");
    } finally {
      setSaving(false);
    }
  }

  const previewImg = selectedPrint ? extractCardImages(selectedPrint).normalUrl : "";
  const eur = parseEurPrice(selectedPrint?.prices?.eur);
  const eurFoil = parseEurPrice(selectedPrint?.prices?.eur_foil);

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-box modal-add-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Aggiungi carta alla collezione</h3>
          <button type="button" className="modal-close-inline" onClick={onClose} title="Chiudi">
            <X size={18} />
          </button>
        </div>

        <input
          className="input"
          autoFocus
          placeholder="Digita il nome della carta (es. Sol Ring, Rhystic Study, Lightning Bolt)..."
          value={searchText}
          onChange={(e) => setSearchText(e.target.value)}
        />

        <div className="add-card-grid">
          {/* Colonna 1: Risultati carte */}
          <div className="add-col">
            <div className="add-col-title">1. Seleziona Carta</div>
            <div className="picker-list">
              {loadingNames ? (
                <div className="picker-empty">Ricerca su Scryfall...</div>
              ) : names.length === 0 ? (
                <div className="picker-empty">Digita almeno 2 caratteri</div>
              ) : (
                names.map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`picker-item ${selectedName === n ? "active" : ""}`}
                    onClick={() => setSelectedName(n)}
                  >
                    {n}
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Colonna 2: Stampe / Espansioni */}
          <div className="add-col">
            <div className="add-col-title">2. Espansione / Stampa</div>
            <input
              className="input"
              style={{ padding: "7px 10px", fontSize: "0.85rem" }}
              placeholder="Filtra set o codice (es. CMM, BLB)..."
              value={setFilter}
              onChange={(e) => setSetFilter(e.target.value)}
            />
            <div className="picker-list">
              {loadingPrints ? (
                <div className="picker-empty">Caricamento espansioni...</div>
              ) : filteredPrints.length === 0 ? (
                <div className="picker-empty">Nessuna stampa trovata</div>
              ) : (
                filteredPrints.map((p) => {
                  const scode = String(p.set || "").toUpperCase();
                  const label = `[${scode}] ${p.set_name || scode} (#${p.collector_number || ""})`;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`picker-item ${selectedPrint?.id === p.id ? "active" : ""}`}
                      onClick={() => setSelectedPrint(p)}
                    >
                      {label}
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Colonna 3: Anteprima + Opzioni */}
          <div className="add-col add-preview-col">
            <div className={`detail-art-box ${isFoil ? "foil-sheen" : ""}`} style={{ maxWidth: 210, margin: "0 auto" }}>
              {previewImg ? (
                <img src={previewImg} alt={selectedPrint?.name || ""} />
              ) : (
                <div className="picker-empty" style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center" }}>
                  Nessuna stampa selezionata
                </div>
              )}
              {isFoil && previewImg && <span className="foil-badge">FOIL</span>}
            </div>

            <div style={{ textAlign: "center", fontSize: "0.82rem", color: "var(--muted)" }}>
              EUR: <strong style={{ color: "#7ee787" }}>{eur !== null ? `€ ${eur.toFixed(2)}` : "—"}</strong>
              {" · "}
              Foil: <strong style={{ color: "#ffd166" }}>{eurFoil !== null ? `€ ${eurFoil.toFixed(2)}` : "—"}</strong>
            </div>

            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
              <label style={{ display: "inline-flex", alignItems: "center", gap: 6, color: "#ffd166", fontWeight: 700, cursor: "pointer" }}>
                <input type="checkbox" checked={isFoil} onChange={(e) => setIsFoil(e.target.checked)} />
                Foil
              </label>

              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ fontSize: "0.85rem", color: "var(--muted)" }}>Qtà:</span>
                <button type="button" className="qty-btn" onClick={() => setQty((q) => Math.max(1, q - 1))}>−</button>
                <strong style={{ minWidth: 24, textAlign: "center" }}>{qty}</strong>
                <button type="button" className="qty-btn" onClick={() => setQty((q) => q + 1)}>+</button>
              </div>
            </div>
          </div>
        </div>

        {error && <p className="status-msg err">{error}</p>}

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={saving}>Annulla</button>
          <button
            type="button"
            className="btn primary"
            disabled={!selectedPrint || saving}
            onClick={handleConfirm}
          >
            {saving ? "Salvataggio..." : "+ Aggiungi alla collezione"}
          </button>
        </div>
      </div>
    </div>
  );
}