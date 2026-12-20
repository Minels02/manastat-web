import { useEffect, useState } from "react";
import { Check, ExternalLink, X } from "lucide-react";
import ManaCost from "./ManaCost";
import { extractCardImages, parseEurPrice } from "../lib/scryfall";

const CONDITIONS = ["NM", "LP", "MP", "HP", "DMG"];
const LANGUAGES = ["EN", "IT", "DE", "FR", "ES", "JP", "PT", "KO", "RU", "ZHS"];

export default function CardDetailModal({
  card,
  binders = [],
  cardBinderIds = [],
  onToggleBinder,
  onClose,
  onChangeQty,
  onUpdateCard,
  onSyncPrices,
}) {
  const [scryData, setScryData] = useState(null);
  const [prints, setPrints] = useState([]);
  const [loading, setLoading] = useState(false);
  const [loadingPrints, setLoadingPrints] = useState(false);
  const [saving, setSaving] = useState(false);

  const canEdit = typeof onUpdateCard === "function" && Boolean(card?.id);

  useEffect(() => {
    function onKey(e) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  useEffect(() => {
    if (!card) return;
    let cancelled = false;

    async function fetchDetails() {
      const sid = String(card.scryfall_id || card.id || "").trim();
      const url = sid && sid.includes("-")
        ? `https://api.scryfall.com/cards/${encodeURIComponent(sid)}`
        : card.set_code && card.collector_number
        ? `https://api.scryfall.com/cards/${encodeURIComponent(card.set_code.toLowerCase())}/${encodeURIComponent(card.collector_number)}`
        : card.name
        ? `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(card.name)}`
        : "";

      if (!url) return;
      setLoading(true);
      try {
        const resp = await fetch(url);
        if (resp.ok) {
          const json = await resp.json();
          if (!cancelled) {
            setScryData(json);

            if (typeof onSyncPrices === "function" && card?.id) {
              const nextEur = parseEurPrice(json.prices?.eur);
              const nextEurFoil = parseEurPrice(json.prices?.eur_foil);
              const curEur = parseEurPrice(card.price_eur);
              const curEurFoil = parseEurPrice(card.price_eur_foil);

              const pricePatch = {};
              if (nextEur !== null && nextEur !== curEur) pricePatch.price_eur = nextEur;
              if (nextEurFoil !== null && nextEurFoil !== curEurFoil) pricePatch.price_eur_foil = nextEurFoil;

              if (Object.keys(pricePatch).length > 0) {
                onSyncPrices(card, pricePatch);
              }
            }
          }
        }
      } catch {
        // fallback to local data
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    fetchDetails();
    return () => { cancelled = true; };
  }, [card?.scryfall_id, card?.set_code, card?.collector_number, card?.name]);

  useEffect(() => {
    if (!canEdit || !card?.name) return;
    let cancelled = false;

    async function fetchPrints() {
      setLoadingPrints(true);
      try {
        const cleanName = String(card.name).split("//")[0].trim();
        const url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(`!"${cleanName}"`)}&unique=prints&order=released&dir=desc`;
        const resp = await fetch(url);
        if (resp.ok) {
          const json = await resp.json();
          if (!cancelled) setPrints(json.data || []);
        }
      } catch {
        if (!cancelled) setPrints([]);
      } finally {
        if (!cancelled) setLoadingPrints(false);
      }
    }

    fetchPrints();
    return () => { cancelled = true; };
  }, [canEdit, card?.name]);

  if (!card) return null;

  const isFoil = Boolean(card.foil);
  const imgUrl =
    scryData?.image_uris?.normal ||
    scryData?.card_faces?.[0]?.image_uris?.normal ||
    card.card_image_url ||
    card.img ||
    card.image_url ||
    "";

  const displayName = scryData?.name || card.name || "";
  const typeLine = scryData?.type_line || card.type_line || "";
  const manaCost = scryData?.mana_cost || scryData?.card_faces?.[0]?.mana_cost || card.mana_cost || "";
  const setLabel = scryData?.set_name
    ? `${scryData.set_name} (${String(scryData.set || "").toUpperCase()}) #${scryData.collector_number || ""}`
    : `${card.set_name || ""} (${card.set_code || ""}) ${card.collector_number ? `#${card.collector_number}` : ""}`;

  const oracleText = scryData?.oracle_text
    ? scryData.oracle_text
    : Array.isArray(scryData?.card_faces)
    ? scryData.card_faces.map((f) => `${f.name}\n${f.oracle_text || ""}`).join("\n\n//\n\n")
    : "";

  const eur = scryData?.prices?.eur ?? card.price_eur;
  const eurFoil = scryData?.prices?.eur_foil ?? card.price_eur_foil;

  const cardmarketUrl =
    scryData?.purchase_uris?.cardmarket ||
    `https://www.cardmarket.com/en/Magic/Products/Search?searchString=${encodeURIComponent(displayName)}`;

  async function handleEditionChange(scryfallId) {
    const pr = prints.find((p) => p.id === scryfallId);
    if (!pr || !canEdit) return;
    setSaving(true);
    setScryData(pr);
    const { artUrl, normalUrl } = extractCardImages(pr);
    await onUpdateCard(card, {
      scryfall_id: String(pr.id || ""),
      set_code: String(pr.set || "").toUpperCase(),
      set_name: String(pr.set_name || ""),
      collector_number: String(pr.collector_number || ""),
      released_at: String(pr.released_at || ""),
      rarity: String(pr.rarity || "").toLowerCase(),
      image_url: artUrl,
      card_image_url: normalUrl,
      price_eur: parseEurPrice(pr.prices?.eur),
      price_eur_foil: parseEurPrice(pr.prices?.eur_foil),
    });
    setSaving(false);
  }

  async function handleSimplePatch(patch) {
    if (!canEdit) return;
    setSaving(true);
    await onUpdateCard(card, patch);
    setSaving(false);
  }

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-card-detail" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="modal-close-btn" onClick={onClose} title="Close">
          <X size={18} />
        </button>

        <div className="detail-left-col">
          <div className={`detail-art-box ${isFoil ? "foil-sheen" : ""}`}>
            {imgUrl ? (
              <img src={imgUrl} alt={displayName} />
            ) : (
              <div style={{ padding: 24, color: "var(--muted)" }}>Image not available</div>
            )}
            {isFoil && <span className="foil-badge">FOIL</span>}
          </div>

          <a
            href={cardmarketUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="btn btn-cardmarket"
          >
            <ExternalLink size={15} />
            <span>Open on Cardmarket</span>
          </a>
        </div>

        <div className="detail-info-col">
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", paddingRight: 32 }}>
            <h2 style={{ fontSize: "1.35rem" }}>{displayName}</h2>
            <ManaCost cost={manaCost} />
          </div>

          <div style={{ color: "var(--muted)", fontSize: "0.88rem" }}>{typeLine}</div>
          <div style={{ color: "#93c5fd", fontSize: "0.84rem", fontWeight: 600 }}>{setLabel}</div>

          <div className="detail-oracle">
            {loading && !oracleText ? "Loading Oracle text..." : oracleText || "No Oracle text available."}
          </div>

          <div className="detail-prices">
            <div className="price-chip">
              <span>Regular</span>
              <strong>{eur ? `€ ${Number(eur).toFixed(2)}` : "—"}</strong>
            </div>
            <div className="price-chip foil">
              <span>Foil</span>
              <strong>{eurFoil ? `€ ${Number(eurFoil).toFixed(2)}` : "—"}</strong>
            </div>
          </div>

          {canEdit && (
            <div className="detail-edit-box">
              <div className="detail-field">
                <label>Set / Printing</label>
                <select
                  className="select-input"
                  style={{ width: "100%", padding: "7px 10px", fontSize: "0.85rem" }}
                  disabled={loadingPrints || saving || prints.length === 0}
                  value={card.scryfall_id || ""}
                  onChange={(e) => handleEditionChange(e.target.value)}
                >
                  {loadingPrints ? (
                    <option value={card.scryfall_id || ""}>Loading editions...</option>
                  ) : prints.length === 0 ? (
                    <option value={card.scryfall_id || ""}>
                      [{card.set_code}] {card.set_name} #{card.collector_number}
                    </option>
                  ) : (
                    prints.map((p) => {
                      const scode = String(p.set || "").toUpperCase();
                      const cn = p.collector_number ? `#${p.collector_number}` : "";
                      const pEur = parseEurPrice(p.prices?.eur);
                      const pTxt = pEur !== null ? ` · €${pEur.toFixed(2)}` : "";
                      return (
                        <option key={p.id} value={p.id}>
                          [{scode}] {p.set_name || scode} {cn}{pTxt}
                        </option>
                      );
                    })
                  )}
                </select>
              </div>

              <div className="detail-edit-row">
                <div className="detail-field">
                  <label>Condition</label>
                  <select
                    className="select-input"
                    style={{ width: "100%", padding: "7px 10px", fontSize: "0.85rem" }}
                    disabled={saving}
                    value={card.condition || "NM"}
                    onChange={(e) => handleSimplePatch({ condition: e.target.value })}
                  >
                    {CONDITIONS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>

                <div className="detail-field">
                  <label>Language</label>
                  <select
                    className="select-input"
                    style={{ width: "100%", padding: "7px 10px", fontSize: "0.85rem" }}
                    disabled={saving}
                    value={card.language || "EN"}
                    onChange={(e) => handleSimplePatch({ language: e.target.value })}
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </div>

                <div className="detail-field">
                  <label>Finish</label>
                  <label className={`detail-foil-toggle ${isFoil ? "active" : ""}`}>
                    <input
                      type="checkbox"
                      disabled={saving}
                      checked={isFoil}
                      onChange={(e) => handleSimplePatch({ foil: e.target.checked })}
                    />
                    <span>Foil</span>
                  </label>
                </div>
              </div>

              {typeof onToggleBinder === "function" && (
                <div className="detail-field">
                  <label>Binders</label>
                  {binders.length === 0 ? (
                    <span style={{ color: "var(--muted)", fontSize: "0.82rem" }}>
                      No binders created yet (you can create one from the Binders tab).
                    </span>
                  ) : (
                    <div className="detail-binders-row">
                      {binders.map((b) => {
                        const active = cardBinderIds.includes(b.id);
                        return (
                          <button
                            key={b.id}
                            type="button"
                            className={`detail-binder-chip ${active ? "active" : ""}`}
                            onClick={() => onToggleBinder(card, b.id, !active)}
                          >
                            {active && <Check size={13} />}
                            <span>{b.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {typeof onChangeQty === "function" && card.quantity !== undefined && (
            <div className="detail-qty-footer">
              <span style={{ color: "var(--muted)", fontSize: "0.88rem" }}>Copies in collection:</span>
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <button
                  type="button"
                  className="qty-btn"
                  disabled={Number(card.quantity) <= 1}
                  onClick={() => onChangeQty(card, -1)}
                >
                  −
                </button>
                <strong style={{ minWidth: 28, textAlign: "center" }}>{card.quantity}x</strong>
                <button type="button" className="qty-btn" onClick={() => onChangeQty(card, 1)}>
                  +
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}