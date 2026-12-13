import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

const COLOR_OPTIONS = [
  { code: "w", label: "White", sym: "W" },
  { code: "u", label: "Blue", sym: "U" },
  { code: "b", label: "Black", sym: "B" },
  { code: "r", label: "Red", sym: "R" },
  { code: "g", label: "Green", sym: "G" },
  { code: "c", label: "Colorless", sym: "C" },
];

const LEGALITY_FORMATS = [
  "standard",
  "pioneer",
  "modern",
  "legacy",
  "vintage",
  "commander",
  "pauper",
  "brawl",
];

function extractScryfallPrice(sc, foil = false) {
  if (!sc?.prices) return null;
  const raw = foil
    ? sc.prices.eur_foil || sc.prices.eur
    : sc.prices.eur || sc.prices.eur_foil;
  const num = parseFloat(raw);
  return Number.isFinite(num) ? num : null;
}

function getCardImageUrl(card, faceIdx = 0) {
  if (!card) return "";
  if (Array.isArray(card.card_faces) && card.card_faces[faceIdx]?.image_uris?.normal) {
    return card.card_faces[faceIdx].image_uris.normal;
  }
  return (
    card.image_uris?.normal ||
    card.image_uris?.large ||
    card.card_faces?.[0]?.image_uris?.normal ||
    ""
  );
}

function getManaCostString(card) {
  if (!card) return "";
  if (card.mana_cost) return card.mana_cost;
  if (Array.isArray(card.card_faces)) {
    return card.card_faces
      .map((f) => f.mana_cost)
      .filter(Boolean)
      .join(" // ");
  }
  return "";
}

function getOracleTextString(card) {
  if (!card) return "";
  if (card.oracle_text) return card.oracle_text;
  if (Array.isArray(card.card_faces)) {
    return card.card_faces
      .map((f) => `${f.name}:\n${f.oracle_text || ""}`)
      .join("\n---\n");
  }
  return "";
}

function getFlavorTextString(card) {
  if (!card) return "";
  if (card.flavor_text) return card.flavor_text;
  if (Array.isArray(card.card_faces)) {
    return card.card_faces
      .map((f) => f.flavor_text)
      .filter(Boolean)
      .join("\n");
  }
  return "";
}

function ManaSymbols({ cost, size = 16 }) {
  if (!cost) return null;
  const parts = String(cost).split("//");
  return (
    <span className="ms-mana-icons">
      {parts.map((part, pIdx) => {
        const tokens = part.match(/\{[^}]+\}/g) || [];
        return (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <span className="ms-mana-sep">//</span>}
            {tokens.map((tok, i) => {
              const sym = tok.slice(1, -1).replace(/\//g, "").toUpperCase();
              return (
                <img
                  key={`${pIdx}-${sym}-${i}`}
                  src={`https://svgs.scryfall.io/card-symbols/${encodeURIComponent(sym)}.svg`}
                  alt={tok}
                  width={size}
                  height={size}
                  className="ms-mana-svg"
                  loading="lazy"
                />
              );
            })}
          </React.Fragment>
        );
      })}
    </span>
  );
}

/* ===== MODAL 1: ADD TO COLLECTION ===== */
function AddToCollectionModal({ card, currentUserId, onClose, onSuccess }) {
  const [finish, setFinish] = useState("nonfoil");
  const [binderId, setBinderId] = useState("");
  const [qty, setQty] = useState(1);
  const [binders, setBinders] = useState([]);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ text: "", type: "" });

  useEffect(() => {
    let cancelled = false;
    async function loadBinders() {
      if (!currentUserId) return;
      const { data } = await supabase
        .from("user_binders")
        .select("id, name")
        .eq("user_id", currentUserId)
        .order("created_at", { ascending: true });
      if (!cancelled && Array.isArray(data)) setBinders(data);
    }
    loadBinders();
    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  async function handleAdd(e) {
    e.preventDefault();
    if (!card || !currentUserId) return;

    const isFoil = finish === "foil";
    const cleanQty = Math.max(1, parseInt(qty, 10) || 1);
    const imgUrl = getCardImageUrl(card, 0);
    const priceEur = card.prices?.eur ? parseFloat(card.prices.eur) : null;
    const priceEurFoil = card.prices?.eur_foil ? parseFloat(card.prices.eur_foil) : null;

    setSaving(true);
    setStatus({ text: `Adding ${cleanQty}x ${card.name}...`, type: "" });

    try {
      const { data: existing, error: selErr } = await supabase
        .from("user_collection")
        .select("id, quantity")
        .eq("user_id", currentUserId)
        .eq("scryfall_id", card.id)
        .eq("foil", isFoil)
        .maybeSingle();

      if (selErr) throw selErr;

      let colItemId = null;
      if (existing) {
        const { error: updErr } = await supabase
          .from("user_collection")
          .update({
            quantity: Math.max(1, Number(existing.quantity || 0)) + cleanQty,
            price_eur: Number.isFinite(priceEur) ? priceEur : null,
            price_eur_foil: Number.isFinite(priceEurFoil) ? priceEurFoil : null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id)
          .eq("user_id", currentUserId);
        if (updErr) throw updErr;
        colItemId = existing.id;
      } else {
        const payload = {
          user_id: currentUserId,
          scryfall_id: card.id,
          name: card.name || "",
          set_code: String(card.set || "").toUpperCase(),
          set_name: card.set_name || "",
          collector_number: String(card.collector_number || ""),
          type_line: card.type_line || "",
          rarity: card.rarity || "",
          colors: Array.isArray(card.colors)
            ? card.colors
            : Array.isArray(card.color_identity)
            ? card.color_identity
            : [],
          mana_cost: getManaCostString(card),
          oracle_text: getOracleTextString(card),
          image_url: imgUrl,
          card_image_url: imgUrl,
          foil: isFoil,
          quantity: cleanQty,
          condition: "NM",
          language: "EN",
          price_eur: Number.isFinite(priceEur) ? priceEur : null,
          price_eur_foil: Number.isFinite(priceEurFoil) ? priceEurFoil : null,
          updated_at: new Date().toISOString(),
        };

        const { data: inserted, error: insErr } = await supabase
          .from("user_collection")
          .insert(payload)
          .select("id")
          .single();
        if (insErr) throw insErr;
        colItemId = inserted?.id || null;
      }

      if (binderId && colItemId) {
        await supabase
          .from("user_binder_items")
          .upsert({ binder_id: binderId, collection_item_id: colItemId });
      }

      const bName = binders.find((b) => String(b.id) === String(binderId))?.name;
      const msg = `Added ${cleanQty}x ${card.name}${isFoil ? " (Foil)" : ""} to Collection${
        bName ? ` & "${bName}"` : ""
      }!`;
      setStatus({ text: msg, type: "ok" });
      onSuccess?.(msg);
      setTimeout(() => onClose(), 650);
    } catch (err) {
      setStatus({ text: err.message || "Failed to add card.", type: "err" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ms-modal-backdrop" onClick={onClose}>
      <div className="ms-modal" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="ms-modal-header">
          <div>
            <h3>Add to Collection</h3>
            <p className="ms-muted">
              {card.name} ({String(card.set || "").toUpperCase()} #{card.collector_number || ""})
            </p>
          </div>
          <button type="button" className="ms-icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={handleAdd} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="ms-form-field">
              <label>Finish</label>
              <select
                className="ms-select"
                value={finish}
                onChange={(e) => setFinish(e.target.value)}
              >
                <option value="nonfoil">Non-Foil</option>
                <option value="foil">✨ Foil</option>
              </select>
            </div>

            <div className="ms-form-field">
              <label>Binder</label>
              <select
                className="ms-select"
                value={binderId}
                onChange={(e) => setBinderId(e.target.value)}
              >
                <option value="">No Binder</option>
                {binders.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="ms-form-field">
            <label>Quantity</label>
            <input
              type="number"
              min="1"
              className="ms-input"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </div>

          {status.text && <p className={`status-msg ${status.type}`}>{status.text}</p>}

          <div className="ms-modal-footer">
            <button type="button" className="ms-btn-ghost" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="ms-btn-primary" disabled={saving}>
              {saving ? "Adding..." : "Add to Collection"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ===== MODAL 2: ADD TO DECK ===== */
function AddToDeckModal({ card, currentUserId, onClose, onSuccess }) {
  const [decks, setDecks] = useState([]);
  const [deckId, setDeckId] = useState("");
  const [qty, setQty] = useState(1);
  const [loadingDecks, setLoadingDecks] = useState(true);
  const [saving, setSaving] = useState(false);
  const [status, setStatus] = useState({ text: "", type: "" });

  useEffect(() => {
    let cancelled = false;
    async function loadDecks() {
      if (!currentUserId) return;
      setLoadingDecks(true);
      const { data } = await supabase
        .from("decks")
        .select("id, name, type, cards_json")
        .eq("owner_id", currentUserId)
        .order("name", { ascending: true });
      if (!cancelled) {
        setDecks(data || []);
        setLoadingDecks(false);
      }
    }
    loadDecks();
    return () => {
      cancelled = true;
    };
  }, [currentUserId]);

  async function handleAdd(e) {
    e.preventDefault();
    if (!card || !currentUserId) return;
    if (!deckId) {
      setStatus({ text: "Select a deck first.", type: "err" });
      return;
    }

    const targetDeck = decks.find((d) => String(d.id) === String(deckId));
    if (!targetDeck) return;

    const cleanQty = Math.max(1, parseInt(qty, 10) || 1);
    const imgUrl = getCardImageUrl(card, 0);
    const manaCost = getManaCostString(card);
    const oracleText = getOracleTextString(card);
    const unitPrice = extractScryfallPrice(card, false) ?? 0;

    setSaving(true);
    setStatus({ text: `Adding ${cleanQty}x ${card.name} to "${targetDeck.name}"...`, type: "" });

    try {
      const { data: existingRows, error: selErr } = await supabase
        .from("deck_cards")
        .select("id, name, quantity, scryfall_id")
        .eq("deck_id", targetDeck.id);

      if (selErr) throw selErr;

      const existing = (existingRows || []).find(
        (c) =>
          (card.id && c.scryfall_id === card.id) ||
          String(c.name || "").toLowerCase() === String(card.name || "").toLowerCase()
      );

      if (existing) {
        const nextQty = Math.max(1, Number(existing.quantity || 1)) + cleanQty;
        const { error: updErr } = await supabase
          .from("deck_cards")
          .update({ quantity: nextQty })
          .eq("id", existing.id);
        if (updErr) throw updErr;
      } else {
        const { error: insErr } = await supabase.from("deck_cards").insert({
          deck_id: targetDeck.id,
          scryfall_id: card.id || "",
          name: card.name || "",
          type_line: card.type_line || "",
          oracle_text: oracleText,
          mana_cost: manaCost,
          image_url: imgUrl,
          quantity: cleanQty,
          is_commander: false,
        });
        if (insErr) throw insErr;
      }

      // Sync decks.cards_json so DeckDetailPage stays consistent
      const prevJson = Array.isArray(targetDeck.cards_json) ? [...targetDeck.cards_json] : [];
      const jsonIdx = prevJson.findIndex(
        (c) =>
          (card.id && c.scryfall_id === card.id) ||
          String(c.name || "").toLowerCase() === String(card.name || "").toLowerCase()
      );
      if (jsonIdx >= 0) {
        prevJson[jsonIdx] = {
          ...prevJson[jsonIdx],
          quantity: Math.max(1, Number(prevJson[jsonIdx].quantity || 1)) + cleanQty,
        };
      } else {
        prevJson.push({
          name: card.name || "",
          quantity: cleanQty,
          type_line: card.type_line || "",
          mana_cost: manaCost,
          oracle_text: oracleText,
          image_url: imgUrl,
          scryfall_id: card.id || "",
          is_commander: false,
          color_identity: Array.isArray(card.color_identity) ? card.color_identity : [],
          foil: false,
          is_proxy: false,
          price_eur: unitPrice,
          set: String(card.set || "").toLowerCase(),
          set_name: card.set_name || "",
          collector_number: String(card.collector_number || ""),
        });
      }

      await supabase
        .from("decks")
        .update({ cards_json: prevJson })
        .eq("id", targetDeck.id)
        .eq("owner_id", currentUserId);

      const msg = `Added ${cleanQty}x ${card.name} to "${targetDeck.name}"!`;
      setStatus({ text: msg, type: "ok" });
      onSuccess?.(msg);
      setTimeout(() => onClose(), 650);
    } catch (err) {
      setStatus({ text: err.message || "Failed to add card to deck.", type: "err" });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ms-modal-backdrop" onClick={onClose}>
      <div className="ms-modal" style={{ maxWidth: 440 }} onClick={(e) => e.stopPropagation()}>
        <div className="ms-modal-header">
          <div>
            <h3>Add to Deck</h3>
            <p className="ms-muted">
              {card.name} ({String(card.set || "").toUpperCase()} #{card.collector_number || ""})
            </p>
          </div>
          <button type="button" className="ms-icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={handleAdd} style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <div className="ms-form-field">
            <label>Deck</label>
            <select
              className="ms-select"
              value={deckId}
              onChange={(e) => setDeckId(e.target.value)}
              disabled={loadingDecks}
            >
              <option value="">
                {loadingDecks
                  ? "Loading decks..."
                  : decks.length
                  ? "— Select deck —"
                  : "No decks found"}
              </option>
              {decks.map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name || "Untitled"} ({d.type || "Other"})
                </option>
              ))}
            </select>
          </div>

          <div className="ms-form-field">
            <label>Quantity</label>
            <input
              type="number"
              min="1"
              className="ms-input"
              value={qty}
              onChange={(e) => setQty(e.target.value)}
            />
          </div>

          {status.text && <p className={`status-msg ${status.type}`}>{status.text}</p>}

          <div className="ms-modal-footer">
            <button type="button" className="ms-btn-ghost" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="ms-btn-primary" disabled={saving || !decks.length}>
              {saving ? "Adding..." : "Add to Deck"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

/* ===== FULL-PAGE CARD DETAIL VIEW ===== */
function CardDetailFullPage({ initialCard, currentUserId, onBack }) {
  const [card, setCard] = useState(initialCard);
  const [faceIdx, setFaceIdx] = useState(0);
  const [prints, setPrints] = useState([]);
  const [loadingPrints, setLoadingPrints] = useState(true);
  const [showColModal, setShowColModal] = useState(false);
  const [showDeckModal, setShowDeckModal] = useState(false);
  const [toast, setToast] = useState("");

  useEffect(() => {
    setCard(initialCard);
    setFaceIdx(0);
    window.scrollTo({ top: 0, behavior: "instant" });

    let cancelled = false;
    async function fetchPrintings() {
      if (!initialCard) return;
      setLoadingPrints(true);
      try {
        const uri = initialCard.prints_search_uri
          ? initialCard.prints_search_uri
          : `https://api.scryfall.com/cards/search?q=${encodeURIComponent(
              `!"${initialCard.name}"`
            )}&unique=prints&order=released&dir=desc`;
        const resp = await fetch(uri);
        if (!resp.ok) throw new Error("Failed");
        const json = await resp.json();
        if (!cancelled) setPrints(json.data || []);
      } catch {
        if (!cancelled) setPrints([]);
      } finally {
        if (!cancelled) setLoadingPrints(false);
      }
    }
    fetchPrintings();
    return () => {
      cancelled = true;
    };
  }, [initialCard]);

  function showToastMsg(msg) {
    setToast(msg);
    setTimeout(() => setToast(""), 3200);
  }

  const isDfc =
    Array.isArray(card?.card_faces) &&
    card.card_faces.length >= 2 &&
    Boolean(card.card_faces[0]?.image_uris?.normal);
  const imgUrl = getCardImageUrl(card, faceIdx);
  const setCode = String(card?.set || "").toUpperCase();
  const manaCost = getManaCostString(card);
  const oracleText = getOracleTextString(card);
  const flavorText = getFlavorTextString(card);
  const prices = card?.prices || {};
  const cardmarketUrl =
    card?.purchase_uris?.cardmarket ||
    `https://www.cardmarket.com/en/Magic/Products/Search?searchString=${encodeURIComponent(
      card?.name || ""
    )}`;
  const rarityLabel = card?.rarity
    ? card.rarity.charAt(0).toUpperCase() + card.rarity.slice(1)
    : "—";

  return (
    <div className="ms-page">
      <div className="ms-detail-topbar">
        <button type="button" className="ms-btn-ghost" onClick={onBack}>
          ← Back to Cards
        </button>
        <span className="ms-format-badge">
          {setCode} #{card?.collector_number || "—"}
        </span>
      </div>

      <div className="ms-panel ms-card-page-shell">
        <div className="ms-card-page-top">
          {/* Sinistra: Immagine + Colonna bottoni icona a destra */}
          <div className="ms-card-page-media">
            <div className="ms-card-page-img-stage">
              {imgUrl ? (
                <img src={imgUrl} alt={card?.name} className="ms-card-page-img" />
              ) : (
                <div className="ms-hover-placeholder">{card?.name}</div>
              )}
              {isDfc && (
                <button
                  type="button"
                  className="ms-card-flip-btn"
                  onClick={() => setFaceIdx((f) => (f === 0 ? 1 : 0))}
                >
                  ↻ Flip
                </button>
              )}
            </div>

            <div className="ms-card-side-actions">
              <button
                type="button"
                className="ms-card-icon-action-btn"
                title="Add to Collection"
                onClick={() => setShowColModal(true)}
              >
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="3" y="3" width="7" height="7" rx="1.5" />
                  <rect x="14" y="3" width="7" height="7" rx="1.5" />
                  <rect x="3" y="14" width="7" height="7" rx="1.5" />
                  <path d="M17.5 14v7M14 17.5h7" stroke="#4ade80" strokeWidth="2.4" />
                </svg>
                <span>Collection</span>
              </button>

              <button
                type="button"
                className="ms-card-icon-action-btn"
                title="Add to Deck"
                onClick={() => setShowDeckModal(true)}
              >
                <svg
                  width="24"
                  height="24"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.9"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                >
                  <rect x="4" y="3" width="12" height="16" rx="2" />
                  <path d="M8 3V2a1 1 0 0 1 1-1h10a2 2 0 0 1 2 2v12" />
                  <path d="M17.5 15v6M14.5 18h6" stroke="#60a5fa" strokeWidth="2.4" />
                </svg>
                <span>Deck</span>
              </button>
            </div>
          </div>

          {/* Destra: Dettagli carta */}
          <div className="ms-card-page-info">
            <div className="ms-card-modal-title-row">
              <h2 style={{ margin: 0, fontSize: "1.55rem" }}>{card?.name}</h2>
              <ManaSymbols cost={manaCost} size={19} />
            </div>

            <p style={{ color: "#cbd5e1", margin: 0, fontSize: "0.95rem" }}>
              {card?.type_line || ""}
            </p>
            <p className="ms-muted">
              {card?.set_name || setCode} · #{card?.collector_number || "—"}
            </p>

            {/* Prezzi */}
            <div className="ms-card-prices-3">
              <div className="price-chip">
                <span>EUR</span>
                <strong>{prices.eur ? `€ ${Number(prices.eur).toFixed(2)}` : "—"}</strong>
              </div>
              <div className="price-chip foil">
                <span>EUR Foil</span>
                <strong>
                  {prices.eur_foil ? `€ ${Number(prices.eur_foil).toFixed(2)}` : "—"}
                </strong>
              </div>
              <div className="price-chip">
                <span>USD</span>
                <strong>{prices.usd ? `$ ${Number(prices.usd).toFixed(2)}` : "—"}</strong>
              </div>
            </div>

            <a
              href={cardmarketUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-cardmarket"
              style={{ maxWidth: 260 }}
            >
              Open on Cardmarket ↗
            </a>

            {/* Oracle & Flavor */}
            <div className="ms-oracle-box">
              <p className="ms-oracle-text">{oracleText || "No oracle text."}</p>
              {(card?.power || card?.loyalty) && (
                <div className="ms-card-pt">
                  {card.power ? `${card.power}/${card.toughness}` : `Loyalty: ${card.loyalty}`}
                </div>
              )}
              {flavorText && <p className="ms-card-flavor-txt">{flavorText}</p>}
            </div>

            {/* Extra info */}
            <div className="ms-card-extra-grid">
              <div className="ms-card-extra-item">
                <span>Artist</span>
                <strong>{card?.artist || "—"}</strong>
              </div>
              <div className="ms-card-extra-item">
                <span>Rarity</span>
                <strong>{rarityLabel}</strong>
              </div>
              <div className="ms-card-extra-item">
                <span>Released</span>
                <strong>{card?.released_at || "—"}</strong>
              </div>
              <div className="ms-card-extra-item">
                <span>Collector #</span>
                <strong>{card?.collector_number || "—"}</strong>
              </div>
            </div>
          </div>
        </div>

        {/* All Printings + Legality */}
        <div className="ms-card-page-bottom-grid">
          <div className="ms-card-page-section">
            <div className="ms-section-mini-label">
              All Printings {!loadingPrints && `(${prints.length})`}
            </div>
            {loadingPrints ? (
              <p className="ms-muted">Loading all printings from Scryfall...</p>
            ) : prints.length === 0 ? (
              <p className="ms-muted">No other printings found.</p>
            ) : (
              <div className="ms-prints-list">
                {prints.map((p) => {
                  const pCode = String(p.set || "").toLowerCase();
                  const eur = p.prices?.eur
                    ? `€ ${Number(p.prices.eur).toFixed(2)}`
                    : p.prices?.eur_foil
                    ? `✨ € ${Number(p.prices.eur_foil).toFixed(2)}`
                    : "—";
                  const isActive = p.id === card?.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`ms-print-row ${isActive ? "active" : ""}`}
                      onClick={() => {
                        setCard(p);
                        setFaceIdx(0);
                        window.scrollTo({ top: 0, behavior: "smooth" });
                      }}
                    >
                      <div className="ms-print-left">
                        <img
                          className="set-symbol-icon"
                          src={`https://svgs.scryfall.io/sets/${encodeURIComponent(pCode)}.svg`}
                          alt=""
                          onError={(e) => {
                            e.currentTarget.style.display = "none";
                          }}
                        />
                        <div style={{ minWidth: 0 }}>
                          <div className="ms-print-name">
                            {p.set_name || pCode.toUpperCase()}
                          </div>
                          <div className="ms-print-sub">
                            {pCode.toUpperCase()} #{p.collector_number || ""} ·{" "}
                            {p.released_at || ""}
                          </div>
                        </div>
                      </div>
                      <span className="ms-print-price">{eur}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="ms-card-page-section">
            <div className="ms-section-mini-label">Legality</div>
            <div className="ms-legalities-grid">
              {LEGALITY_FORMATS.map((fmt) => {
                const st = card?.legalities?.[fmt] || "not_legal";
                const label = st.replace(/_/g, " ");
                return (
                  <div key={fmt} className="ms-leg-pill">
                    <span>{fmt.charAt(0).toUpperCase() + fmt.slice(1)}</span>
                    <span className={`ms-leg-badge ${st}`}>{label}</span>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      </div>

      {showColModal && (
        <AddToCollectionModal
          card={card}
          currentUserId={currentUserId}
          onClose={() => setShowColModal(false)}
          onSuccess={showToastMsg}
        />
      )}

      {showDeckModal && (
        <AddToDeckModal
          card={card}
          currentUserId={currentUserId}
          onClose={() => setShowDeckModal(false)}
          onSuccess={showToastMsg}
        />
      )}

      {toast && <div className="live-toast">{toast}</div>}
    </div>
  );
}

/* ===== MAIN CARDS SEARCH TAB ===== */
export default function ExploreCardsTab({ currentUserId, onViewingCardChange }) {
  const [nameQuery, setNameQuery] = useState("");
  const [selectedColors, setSelectedColors] = useState([]);
  const [cardType, setCardType] = useState("");
  const [rarity, setRarity] = useState("");
  const [cmcOp, setCmcOp] = useState("=");
  const [cmcVal, setCmcVal] = useState("");
  const [setCode, setSetCode] = useState("");
  const [keywords, setKeywords] = useState("");

  const [filtersOpen, setFiltersOpen] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [results, setResults] = useState([]);
  const [nextPage, setNextPage] = useState(null);
  const [hasSearched, setHasSearched] = useState(false);
  const [selectedCard, setSelectedCard] = useState(null);

  useEffect(() => {
    onViewingCardChange?.(Boolean(selectedCard));
    return () => onViewingCardChange?.(false);
  }, [selectedCard, onViewingCardChange]);

  const hasActiveFilters = Boolean(
    selectedColors.length > 0 ||
      cardType ||
      rarity ||
      cmcVal.trim() ||
      setCode.trim() ||
      keywords.trim()
  );

  function toggleColor(code) {
    setSelectedColors((prev) =>
      prev.includes(code) ? prev.filter((c) => c !== code) : [...prev, code]
    );
  }

  function buildScryfallQuery() {
    const parts = [];
    if (nameQuery.trim()) parts.push(nameQuery.trim());
    if (cardType) parts.push(`t:${cardType}`);

    if (selectedColors.length > 0) {
      if (selectedColors.includes("c") && selectedColors.length === 1) {
        parts.push("c:c");
      } else {
        const cols = selectedColors.filter((c) => c !== "c").join("");
        if (cols) parts.push(`c:${cols}`);
      }
    }

    if (keywords.trim()) {
      keywords
        .split(",")
        .map((k) => k.trim())
        .filter(Boolean)
        .forEach((k) => parts.push(`o:"${k.replace(/"/g, "")}"`));
    }

    if (cmcVal.trim() !== "") parts.push(`mv${cmcOp}${cmcVal.trim()}`);
    if (setCode.trim()) parts.push(`e:${setCode.trim().toLowerCase()}`);
    if (rarity) parts.push(`r:${rarity}`);

    return parts.join(" ");
  }

  async function runSearch(pageUrl = null) {
    let url = pageUrl;
    if (!url) {
      const q = buildScryfallQuery();
      if (!q) {
        setResults([]);
        setNextPage(null);
        setHasSearched(false);
        setError("Enter a card name or select at least one filter.");
        return;
      }
      setFiltersOpen(false);
      url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=cards`;
    }

    setLoading(true);
    setError("");
    try {
      const resp = await fetch(url);
      if (!resp.ok) {
        if (!pageUrl) {
          setResults([]);
          setNextPage(null);
          setHasSearched(true);
        }
        return;
      }
      const json = await resp.json();
      const incoming = json.data || [];
      setResults((prev) => (pageUrl ? [...prev, ...incoming] : incoming));
      setNextPage(json.has_more ? json.next_page : null);
      setHasSearched(true);
    } catch {
      setError("Scryfall connection error.");
    } finally {
      setLoading(false);
    }
  }

  function handleReset() {
    setNameQuery("");
    setSelectedColors([]);
    setCardType("");
    setRarity("");
    setCmcOp("=");
    setCmcVal("");
    setSetCode("");
    setKeywords("");
    setResults([]);
    setNextPage(null);
    setHasSearched(false);
    setError("");
    setFiltersOpen(true);
  }

  if (selectedCard) {
    return (
      <CardDetailFullPage
        initialCard={selectedCard}
        currentUserId={currentUserId}
        onBack={() => setSelectedCard(null)}
      />
    );
  }

  return (
    <div>
      {/* Barra ricerca + tasto Filtri */}
      <form
        className="ms-cards-search-bar-row"
        onSubmit={(e) => {
          e.preventDefault();
          runSearch();
        }}
      >
        <input
          type="text"
          className="ms-input ms-search-input"
          placeholder="Search card name (e.g. Sol Ring, Rhystic Study)..."
          value={nameQuery}
          onChange={(e) => setNameQuery(e.target.value)}
        />
        <button
          type="button"
          className={`ms-filter-toggle-btn ${filtersOpen ? "active" : ""}`}
          title="Toggle card filters"
          onClick={() => setFiltersOpen((o) => !o)}
        >
          <svg
            width="17"
            height="17"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polygon points="22 3 2 3 10 12.46 10 19 14 21 14 12.46 22 3" />
          </svg>
          <span>Filters</span>
          {hasActiveFilters && <span className="ms-filter-active-dot" />}
        </button>
        <button type="submit" className="ms-btn-primary" disabled={loading}>
          {loading ? "Searching..." : "Search"}
        </button>
      </form>

      {/* Pannello Filtri richiudibile */}
      {filtersOpen && (
        <div className="ms-panel ms-card-filters-panel">
          <div className="ms-cf-grid">
            <div className="ms-cf-field">
              <label>Colors</label>
              <div className="ms-cf-colors">
                {COLOR_OPTIONS.map((c) => {
                  const active = selectedColors.includes(c.code);
                  return (
                    <button
                      key={c.code}
                      type="button"
                      className={`ms-cf-color-btn ${active ? "active" : ""}`}
                      title={c.label}
                      onClick={() => toggleColor(c.code)}
                    >
                      <img
                        src={`https://svgs.scryfall.io/card-symbols/${c.sym}.svg`}
                        alt={c.sym}
                      />
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="ms-cf-field">
              <label>Card Type</label>
              <select
                className="ms-select"
                value={cardType}
                onChange={(e) => setCardType(e.target.value)}
              >
                <option value="">All Types</option>
                <option value="creature">Creature</option>
                <option value="instant">Instant</option>
                <option value="sorcery">Sorcery</option>
                <option value="artifact">Artifact</option>
                <option value="enchantment">Enchantment</option>
                <option value="planeswalker">Planeswalker</option>
                <option value="land">Land</option>
                <option value="battle">Battle</option>
              </select>
            </div>

            <div className="ms-cf-field">
              <label>Rarity</label>
              <select
                className="ms-select"
                value={rarity}
                onChange={(e) => setRarity(e.target.value)}
              >
                <option value="">All Rarities</option>
                <option value="common">Common</option>
                <option value="uncommon">Uncommon</option>
                <option value="rare">Rare</option>
                <option value="mythic">Mythic</option>
              </select>
            </div>

            <div className="ms-cf-field">
              <label>Mana Value</label>
              <div style={{ display: "flex", gap: 6 }}>
                <select
                  className="ms-select"
                  style={{ width: 64 }}
                  value={cmcOp}
                  onChange={(e) => setCmcOp(e.target.value)}
                >
                  <option value="=">=</option>
                  <option value="<=">≤</option>
                  <option value=">=">≥</option>
                </select>
                <input
                  type="number"
                  min="0"
                  max="20"
                  className="ms-input"
                  placeholder="Any"
                  value={cmcVal}
                  onChange={(e) => setCmcVal(e.target.value)}
                />
              </div>
            </div>

            <div className="ms-cf-field">
              <label>Set Code</label>
              <input
                type="text"
                maxLength={5}
                className="ms-input"
                placeholder="e.g. MH3, BLB"
                value={setCode}
                onChange={(e) => setSetCode(e.target.value)}
              />
            </div>

            <div className="ms-cf-field">
              <label>Keywords / Rules Text</label>
              <input
                type="text"
                className="ms-input"
                placeholder="e.g. flying, draw a card"
                value={keywords}
                onChange={(e) => setKeywords(e.target.value)}
              />
            </div>
          </div>

          <div className="ms-cf-actions">
            <button type="button" className="ms-btn-ghost" onClick={handleReset}>
              Reset
            </button>
            <button
              type="button"
              className="ms-btn-primary"
              onClick={() => runSearch()}
              disabled={loading}
            >
              {loading ? "Searching..." : "Search Cards"}
            </button>
          </div>
        </div>
      )}

      {error && <div className="ms-alert-error">{error}</div>}

      {loading && results.length === 0 ? (
        <div className="ms-empty-state">Searching Scryfall...</div>
      ) : hasSearched && results.length === 0 ? (
        <div className="ms-empty-state">No cards found with these filters.</div>
      ) : results.length > 0 ? (
        <>
          <div className="cards-grid-7">
            {results.map((c) => {
              const img = getCardImageUrl(c, 0);
              const eur = c.prices?.eur ? `€ ${Number(c.prices.eur).toFixed(2)}` : "—";
              return (
                <div
                  key={c.id}
                  className="mtg-tile"
                  style={{ cursor: "pointer" }}
                  onClick={() => setSelectedCard(c)}
                >
                  <div className="mtg-art-wrap">
                    {img ? (
                      <img src={img} alt={c.name} loading="lazy" />
                    ) : (
                      <div className="ms-hover-placeholder">{c.name}</div>
                    )}
                  </div>
                  <div className="tile-name" title={c.name}>
                    {c.name}
                  </div>
                  <div className="tile-meta">
                    <span className="ms-muted">{String(c.set || "").toUpperCase()}</span>
                    <span className="tile-price">{eur}</span>
                  </div>
                </div>
              );
            })}
          </div>

          {nextPage && (
            <div style={{ display: "flex", justifyContent: "center", marginTop: 18 }}>
              <button
                type="button"
                className="ms-btn-ghost"
                disabled={loading}
                onClick={() => runSearch(nextPage)}
              >
                {loading ? "Loading..." : "Load more cards"}
              </button>
            </div>
          )}
        </>
      ) : null}
    </div>
  );
}