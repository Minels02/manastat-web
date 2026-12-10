import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Bell,
  Camera,
  Check,
  GripVertical,
  Heart,
  Layers,
  LogOut,
  Pencil,
  Plus,
  Search,
  Settings,
  Sparkles,
  Trash2,
  UserCheck,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import "./ProfilePage.css";

const CARD_TYPE_ORDER = [
  "Commander",
  "Creatures",
  "Planeswalkers",
  "Artifacts",
  "Enchantments",
  "Instants",
  "Sorceries",
  "Battles",
  "Lands",
  "Other",
];

function classifyCardType(card) {
  if (card?.is_commander) return "Commander";
  const tl = String(card?.type_line || "").toLowerCase();
  if (tl.includes("creature")) return "Creatures";
  if (tl.includes("planeswalker")) return "Planeswalkers";
  if (tl.includes("artifact")) return "Artifacts";
  if (tl.includes("enchantment")) return "Enchantments";
  if (tl.includes("instant")) return "Instants";
  if (tl.includes("sorcery")) return "Sorceries";
  if (tl.includes("battle")) return "Battles";
  if (tl.includes("land")) return "Lands";
  return "Other";
}

function getScryfallImage(sc) {
  if (!sc) return "";
  if (sc.image_uris?.normal) return sc.image_uris.normal;
  if (sc.image_uris?.large) return sc.image_uris.large;
  if (Array.isArray(sc.card_faces) && sc.card_faces[0]?.image_uris?.normal) {
    return sc.card_faces[0].image_uris.normal;
  }
  return "";
}

function toNormalCardUrl(url) {
  const raw = String(url || "").trim();
  return raw.includes("/art_crop/") ? raw.replace("/art_crop/", "/normal/") : raw;
}

function AvatarCircle({ name, url, size = 72 }) {
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className="prof-avatar-img"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <span
      className="prof-avatar-fallback"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
    >
      {initial}
    </span>
  );
}

// ============================================================================
// MODAL: SEARCH CARD ON SCRYFALL + EDITION & FOIL PICKER (Showcase & Wishlist)
// ============================================================================
function ScryfallCardPickerModal({ title, confirmLabel, onClose, onSelect }) {
  const [step, setStep] = useState("search"); // search | edition
  const [query, setQuery] = useState("");
  const [searching, setSearching] = useState(false);
  const [results, setResults] = useState([]);
  const [searchError, setSearchError] = useState("");

  const [selectedCardName, setSelectedCardName] = useState("");
  const [editions, setEditions] = useState([]);
  const [editionFilter, setEditionFilter] = useState("");
  const [loadingEditions, setLoadingEditions] = useState(false);
  const [chosenEdition, setChosenEdition] = useState(null);
  const [isFoil, setIsFoil] = useState(false);

  async function handleSearch(e) {
    e?.preventDefault();
    const q = query.trim();
    if (q.length < 2) {
      setSearchError("Type at least 2 characters.");
      return;
    }
    setSearching(true);
    setSearchError("");
    try {
      const res = await fetch(
        `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=cards&order=name`
      );
      if (!res.ok) {
        setResults([]);
        setSearchError("No cards found.");
        return;
      }
      const json = await res.json();
      setResults((json.data || []).slice(0, 40));
    } catch {
      setSearchError("Connection error with Scryfall.");
    } finally {
      setSearching(false);
    }
  }

  async function openEditionsFor(card) {
    setSelectedCardName(card.name);
    setStep("edition");
    setLoadingEditions(true);
    setEditionFilter("");
    setIsFoil(false);
    setEditions([]);
    setChosenEdition(card);

    try {
      const res = await fetch(
        `https://api.scryfall.com/cards/search?q=${encodeURIComponent(`!"${card.name}"`)}&unique=prints&order=released`
      );
      if (res.ok) {
        const json = await res.json();
        const prints = json.data || [];
        setEditions(prints);
        if (prints.length > 0) setChosenEdition(prints[0]);
      }
    } catch {
      setEditions([card]);
    } finally {
      setLoadingEditions(false);
    }
  }

  const filteredEditions = useMemo(() => {
    const q = editionFilter.trim().toLowerCase();
    if (!q) return editions;
    return editions.filter((ed) => {
      const hay = `${ed.set_name || ""} ${ed.set || ""} ${ed.collector_number || ""}`.toLowerCase();
      return hay.includes(q);
    });
  }, [editions, editionFilter]);

  function handleConfirm() {
    if (!chosenEdition) return;
    onSelect({
      scryfall_id: chosenEdition.id || "",
      name: chosenEdition.name || selectedCardName,
      set_code: String(chosenEdition.set || "").toUpperCase(),
      set_name: chosenEdition.set_name || "",
      collector_number: String(chosenEdition.collector_number || ""),
      image_url: getScryfallImage(chosenEdition),
      foil: isFoil,
    });
  }

  return (
    <div className="prof-modal-overlay" onClick={onClose}>
      <div className="prof-modal prof-modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="prof-modal-header">
          <h3>{step === "search" ? title : `Choose edition — ${selectedCardName}`}</h3>
          <button type="button" className="qty-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {step === "search" ? (
          <div>
            <form onSubmit={handleSearch} className="toolbar-row" style={{ marginBottom: 12 }}>
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder="Search a card on Scryfall (e.g. Sol Ring, Atraxa...)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
              />
              <button type="submit" className="btn primary" disabled={searching}>
                <Search size={15} /> {searching ? "Searching..." : "Search"}
              </button>
            </form>

            {searchError && (
              <p style={{ color: "#f87171", fontSize: "0.86rem", marginBottom: 8 }}>{searchError}</p>
            )}

            <div className="prof-picker-list">
              {results.map((c) => {
                const img = getScryfallImage(c);
                return (
                  <button
                    key={c.id}
                    type="button"
                    className="prof-picker-row"
                    onClick={() => openEditionsFor(c)}
                  >
                    {img && <img src={img} alt={c.name} className="prof-picker-thumb" />}
                    <div style={{ flex: 1, textAlign: "left", minWidth: 0 }}>
                      <div style={{ fontWeight: 700, fontSize: "0.93rem" }}>{c.name}</div>
                      <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                        {c.type_line || ""} · {String(c.set || "").toUpperCase()}
                      </div>
                    </div>
                    <span style={{ color: "#93c5fd", fontSize: "0.8rem", fontWeight: 600 }}>
                      Editions →
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div>
            <div className="toolbar-row" style={{ marginBottom: 12 }}>
              <button type="button" className="btn btn-compact" onClick={() => setStep("search")}>
                <ArrowLeft size={14} /> Back
              </button>
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder="Filter by set or number..."
                value={editionFilter}
                onChange={(e) => setEditionFilter(e.target.value)}
              />
            </div>

            <div className="prof-edition-grid">
              <div className="prof-edition-preview">
                <div className={`prof-card-img-wrap ${isFoil ? "is-foil" : ""}`}>
                  {isFoil && <span className="prof-foil-badge">✨ Foil</span>}
                  {getScryfallImage(chosenEdition) ? (
                    <img
                      src={getScryfallImage(chosenEdition)}
                      alt={selectedCardName}
                      style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                    />
                  ) : (
                    <div className="prof-card-empty">Preview</div>
                  )}
                </div>

                <div className="seg-toggle" style={{ width: "100%", marginTop: 10 }}>
                  <button
                    type="button"
                    className={`seg-btn ${!isFoil ? "active" : ""}`}
                    style={{ flex: 1 }}
                    onClick={() => setIsFoil(false)}
                  >
                    Non-Foil
                  </button>
                  <button
                    type="button"
                    className={`seg-btn ${isFoil ? "active" : ""}`}
                    style={{ flex: 1 }}
                    onClick={() => setIsFoil(true)}
                  >
                    <Sparkles size={13} /> Foil
                  </button>
                </div>
              </div>

              <div className="prof-picker-list" style={{ maxHeight: 340 }}>
                {loadingEditions ? (
                  <p style={{ color: "var(--muted)", padding: 12 }}>Loading editions...</p>
                ) : (
                  filteredEditions.map((ed) => {
                    const active = chosenEdition?.id === ed.id;
                    return (
                      <button
                        key={ed.id}
                        type="button"
                        className={`prof-picker-row ${active ? "active" : ""}`}
                        onClick={() => setChosenEdition(ed)}
                      >
                        <div style={{ flex: 1, textAlign: "left" }}>
                          <div style={{ fontWeight: 600, fontSize: "0.88rem" }}>
                            [{String(ed.set || "").toUpperCase()}] {ed.set_name}
                          </div>
                          <div style={{ fontSize: "0.76rem", color: "var(--muted)" }}>
                            #{ed.collector_number} · {ed.released_at || ""}
                          </div>
                        </div>
                        {active && <Check size={15} color="#60a5fa" />}
                      </button>
                    );
                  })
                )}
              </div>
            </div>

            <div className="prof-modal-footer">
              <button type="button" className="btn" onClick={onClose}>
                Cancel
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={!chosenEdition}
                onClick={handleConfirm}
              >
                {confirmLabel || "Confirm"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// MODAL: CARD DETAIL (Showcase / Wishlist) WITH LIVE SCRYFALL INFO
// ============================================================================
function CardInfoModal({ card, onClose }) {
  const [details, setDetails] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function fetchInfo() {
      setLoading(true);
      try {
        const scId = String(card?.scryfall_id || "").trim();
        let url = "";
        if (/^[0-9a-f-]{36}$/i.test(scId)) {
          url = `https://api.scryfall.com/cards/${scId}`;
        } else if (card?.set_code && card?.collector_number) {
          url = `https://api.scryfall.com/cards/${String(card.set_code).toLowerCase()}/${encodeURIComponent(card.collector_number)}`;
        } else if (card?.name) {
          url = `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(card.name)}`;
        }
        if (!url) return;
        const res = await fetch(url);
        if (res.ok) {
          const json = await res.json();
          if (!cancelled) setDetails(json);
        }
      } catch {
        // fallback to local data
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    fetchInfo();
    return () => {
      cancelled = true;
    };
  }, [card]);

  if (!card) return null;
  const img = toNormalCardUrl(card.image_url || getScryfallImage(details));
  const isFoil = Boolean(card.foil);
  const oracle =
    details?.oracle_text ||
    (Array.isArray(details?.card_faces)
      ? details.card_faces.map((f) => f.oracle_text).filter(Boolean).join("\n//\n")
      : "");

  return (
    <div className="prof-modal-overlay" onClick={onClose}>
      <div className="prof-modal prof-modal-lg" onClick={(e) => e.stopPropagation()}>
        <div className="prof-modal-header">
          <h3>{card.name}</h3>
          <button type="button" className="qty-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <div className="prof-card-detail-grid">
          <div className={`prof-card-img-wrap ${isFoil ? "is-foil" : ""}`}>
            {isFoil && <span className="prof-foil-badge">✨ Foil</span>}
            {img ? (
              <img
                src={img}
                alt={card.name}
                style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
              />
            ) : (
              <div className="prof-card-empty">No image</div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {loading ? (
              <p style={{ color: "var(--muted)" }}>Loading details from Scryfall...</p>
            ) : (
              <>
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                  <strong style={{ fontSize: "1.05rem" }}>{details?.name || card.name}</strong>
                  {details?.mana_cost && (
                    <span className="set-badge">{details.mana_cost}</span>
                  )}
                </div>

                {details?.type_line && (
                  <div style={{ color: "#93c5fd", fontSize: "0.88rem" }}>{details.type_line}</div>
                )}

                <div style={{ color: "var(--muted)", fontSize: "0.82rem" }}>
                  {[
                    (card.set_code || details?.set || "").toUpperCase(),
                    card.set_name || details?.set_name,
                    card.collector_number || details?.collector_number
                      ? `#${card.collector_number || details?.collector_number}`
                      : "",
                    details?.rarity ? details.rarity.toUpperCase() : "",
                  ]
                    .filter(Boolean)
                    .join(" · ")}
                </div>

                {oracle && <div className="prof-oracle-box">{oracle}</div>}

                {(details?.power || details?.loyalty) && (
                  <div style={{ fontSize: "0.88rem", fontWeight: 700 }}>
                    {details.power ? `Power / Toughness: ${details.power} / ${details.toughness}` : ""}
                    {details.loyalty ? `Loyalty: ${details.loyalty}` : ""}
                  </div>
                )}

                {details?.prices && (
                  <div className="prof-prices-row">
                    {details.prices.eur && (
                      <span className="prof-price-pill">EUR: €{details.prices.eur}</span>
                    )}
                    {details.prices.eur_foil && (
                      <span className="prof-price-pill foil">EUR Foil: €{details.prices.eur_foil}</span>
                    )}
                    {details.prices.usd && (
                      <span className="prof-price-pill">USD: ${details.prices.usd}</span>
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

// ============================================================================
// MODAL: PUBLIC DECK CARD LIST (READ-ONLY)
// ============================================================================
function ManaSymbols({ cost, size = 15 }) {
  if (!cost) return null;
  const parts = String(cost).split("//");

  return (
    <span className="prof-mana-icons">
      {parts.map((part, pIdx) => {
        const tokens = part.match(/\{[^}]+\}/g) || [];
        return (
          <span key={pIdx} className="prof-mana-part">
            {pIdx > 0 && <span className="prof-mana-sep">//</span>}
            {tokens.map((tok, i) => {
              const sym = tok.slice(1, -1).replace(/\//g, "").toUpperCase();
              return (
                <img
                  key={`${pIdx}-${sym}-${i}`}
                  src={`https://svgs.scryfall.io/card-symbols/${encodeURIComponent(sym)}.svg`}
                  alt={tok}
                  width={size}
                  height={size}
                  className="prof-mana-svg"
                  loading="lazy"
                />
              );
            })}
          </span>
        );
      })}
    </span>
  );
}

// ============================================================================
// MODAL: PUBLIC DECK CARD LIST (READ-ONLY)
// ============================================================================
function PublicDeckCardsModal({ deck, onClose }) {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hoveredCard, setHoveredCard] = useState(null);

  useEffect(() => {
    let cancelled = false;
    async function loadDeckCards() {
      setLoading(true);
      try {
        const jsonByName = new Map();
        if (Array.isArray(deck.cards_json)) {
          for (const jc of deck.cards_json) {
            if (jc?.name) jsonByName.set(String(jc.name).toLowerCase(), jc);
          }
        }

        const { data: dbRows } = await supabase
          .from("deck_cards")
          .select("*")
          .eq("deck_id", deck.id)
          .order("name", { ascending: true });

        let merged = [];
        if (Array.isArray(dbRows) && dbRows.length > 0) {
          merged = dbRows.map((c) => {
            const extra = jsonByName.get(String(c.name || "").toLowerCase()) || {};
            const rawPrice =
              c.price_eur !== null && c.price_eur !== undefined
                ? Number(c.price_eur)
                : extra.price_eur !== null && extra.price_eur !== undefined
                ? Number(extra.price_eur)
                : null;
            return {
              ...extra,
              ...c,
              foil: Boolean(c.foil ?? extra.foil),
              is_proxy: Boolean(c.is_proxy ?? extra.is_proxy),
              price_eur: rawPrice !== null && !Number.isNaN(rawPrice) ? rawPrice : null,
            };
          });
        } else if (Array.isArray(deck.cards_json)) {
          merged = deck.cards_json.map((c) => {
            const rawPrice =
              c.price_eur !== null && c.price_eur !== undefined ? Number(c.price_eur) : null;
            return {
              ...c,
              price_eur: rawPrice !== null && !Number.isNaN(rawPrice) ? rawPrice : null,
            };
          });
        }

        if (!cancelled) {
          setCards(merged);
          setHoveredCard(
            merged.find((c) => c.is_commander) ||
              merged.find((c) => c.card_image_url || c.image_url) ||
              merged[0] ||
              null
          );
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadDeckCards();
    return () => {
      cancelled = true;
    };
  }, [deck]);

  const grouped = useMemo(() => {
    const map = new Map();
    for (const c of cards) {
      const cat = classifyCardType(c);
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat).push(c);
    }
    return CARD_TYPE_ORDER.filter((cat) => map.has(cat)).map((cat) => [
      cat,
      map.get(cat).sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""))),
    ]);
  }, [cards]);

  const totalCount = useMemo(
    () => cards.reduce((acc, c) => acc + Math.max(1, Number(c.quantity || 1)), 0),
    [cards]
  );

  const totalEur = useMemo(
    () =>
      cards.reduce((sum, c) => {
        if (c.is_proxy) return sum;
        const qty = Math.max(1, Number(c.quantity || 1));
        const unit = typeof c.price_eur === "number" ? c.price_eur : 0;
        return sum + qty * unit;
      }, 0),
    [cards]
  );

  const hoveredImg = toNormalCardUrl(
    hoveredCard?.card_image_url || hoveredCard?.image_url || ""
  );

  return (
    <div className="prof-modal-overlay" onClick={onClose}>
      <div className="prof-modal prof-modal-xl" onClick={(e) => e.stopPropagation()}>
        <div className="prof-modal-header">
          <div>
            <h3>{deck.name}</h3>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 3, flexWrap: "wrap" }}>
              <span style={{ fontSize: "0.82rem", color: "var(--muted)" }}>
                {deck.format || deck.type || "Deck"} · {totalCount} cards
              </span>
              {totalEur > 0 && (
                <span className="prof-deck-total-price">€ {totalEur.toFixed(2)}</span>
              )}
            </div>
          </div>
          <button type="button" className="qty-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {loading ? (
          <p style={{ color: "var(--muted)" }}>Loading card list...</p>
        ) : cards.length === 0 ? (
          <p style={{ color: "var(--muted)" }}>No cards saved in this deck.</p>
        ) : (
          <div className="prof-deck-view-grid">
            <div className="prof-deck-list-scroll">
              {grouped.map(([cat, list]) => {
                const catCount = list.reduce((a, c) => a + Math.max(1, Number(c.quantity || 1)), 0);
                return (
                  <div key={cat} style={{ marginBottom: 14 }}>
                    <div className="prof-deck-cat-title">
                      {cat} ({catCount})
                    </div>
                    {list.map((c, idx) => {
                      const qty = Math.max(1, Number(c.quantity || 1));
                      const rowPrice =
                        !c.is_proxy && typeof c.price_eur === "number"
                          ? c.price_eur * qty
                          : null;
                      const isActive =
                        hoveredCard &&
                        (hoveredCard.id ? hoveredCard.id === c.id : hoveredCard.name === c.name);

                      return (
                        <div
                          key={`${c.id || c.name}-${idx}`}
                          className={`prof-deck-card-row ${isActive ? "active" : ""}`}
                          onMouseEnter={() => setHoveredCard(c)}
                          onClick={() => setHoveredCard(c)}
                        >
                          <span className="prof-deck-qty">{qty}x</span>
                          <span className="prof-deck-card-name">
                            {c.name}
                            {c.foil && <span className="set-badge" style={{ marginLeft: 6 }}>✨ Foil</span>}
                            {c.is_proxy && <span className="prof-proxy-pill">PROXY</span>}
                          </span>

                          <div className="prof-deck-row-right">
                            <ManaSymbols cost={c.mana_cost} size={15} />
                            {rowPrice !== null && (
                              <span className="prof-deck-row-price">€ {rowPrice.toFixed(2)}</span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <div className="prof-deck-preview-pane">
              {hoveredCard ? (
                <>
                  <div className={`prof-deck-preview-img-wrap ${hoveredCard.foil ? "is-foil" : ""}`}>
                    {hoveredImg ? (
                      <img src={hoveredImg} alt={hoveredCard.name} className="prof-deck-preview-img" />
                    ) : (
                      <div className="prof-card-empty" style={{ height: 320 }}>
                        {hoveredCard.name}
                      </div>
                    )}
                    {hoveredCard.foil && <span className="prof-foil-badge">✨ Foil</span>}
                  </div>

                  <div className="prof-deck-preview-meta">
                    <div className="prof-deck-preview-head">
                      <strong>{hoveredCard.name}</strong>
                      <ManaSymbols cost={hoveredCard.mana_cost} size={14} />
                    </div>

                    {hoveredCard.type_line && (
                      <div className="prof-deck-preview-type">{hoveredCard.type_line}</div>
                    )}

                    <div className="prof-deck-preview-price-row">
                      <span style={{ color: "var(--muted)" }}>Price:</span>
                      <strong style={{ color: "#7ee787" }}>
                        {hoveredCard.is_proxy
                          ? "Proxy"
                          : typeof hoveredCard.price_eur === "number"
                          ? `€ ${hoveredCard.price_eur.toFixed(2)}`
                          : "N/A"}
                      </strong>
                    </div>

                    {hoveredCard.oracle_text && (
                      <div className="prof-deck-preview-oracle">{hoveredCard.oracle_text}</div>
                    )}
                  </div>
                </>
              ) : (
                <div className="prof-card-empty" style={{ height: 320 }}>
                  Hover or click on a card to preview it
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// MODAL: EDIT PROFILE (AVATAR UPLOAD TO "avatars" BUCKET, NICKNAME, BIO)
// ============================================================================
function EditProfileModal({ userId, profile, onClose, onSaved }) {
  const [nickname, setNickname] = useState(profile?.nickname || "");
  const [bio, setBio] = useState(profile?.bio || "");
  const [previewUrl, setPreviewUrl] = useState(profile?.avatar_url || "");
  const [selectedFile, setSelectedFile] = useState(null);
  const [removePhoto, setRemovePhoto] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const fileInputRef = useRef(null);

  function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setRemovePhoto(false);
    setPreviewUrl(URL.createObjectURL(file));
  }

  function handleRemovePhoto() {
    setSelectedFile(null);
    setRemovePhoto(true);
    setPreviewUrl("");
  }

  async function handleSave(e) {
    e.preventDefault();
    const cleanNick = nickname.trim();
    if (!cleanNick) {
      setError("Nickname cannot be empty.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      let nextAvatarUrl = profile?.avatar_url || "";

      if (selectedFile) {
        const ext = (selectedFile.name.split(".").pop() || "jpg").toLowerCase();
        const path = `${userId}/avatar_${Date.now()}.${ext}`;
        const { error: upErr } = await supabase.storage
          .from("avatars")
          .upload(path, selectedFile, { upsert: true });
        if (upErr) throw upErr;
        const { data: pub } = supabase.storage.from("avatars").getPublicUrl(path);
        nextAvatarUrl = pub?.publicUrl || "";
      } else if (removePhoto) {
        nextAvatarUrl = "";
      }

      const { error: updErr } = await supabase
        .from("profiles")
        .update({
          nickname: cleanNick,
          bio: bio.trim(),
          avatar_url: nextAvatarUrl,
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId);

      if (updErr) throw updErr;
      onSaved();
      onClose();
    } catch (err) {
      setError(err?.message || "Error saving profile.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="prof-modal-overlay" onClick={onClose}>
      <div className="prof-modal" onClick={(e) => e.stopPropagation()}>
        <div className="prof-modal-header">
          <h3>Edit Profile</h3>
          <button type="button" className="qty-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
            <AvatarCircle name={nickname || "?"} url={previewUrl} size={70} />
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/png,image/jpeg,image/webp"
                style={{ display: "none" }}
                onChange={handleFileChange}
              />
              <button
                type="button"
                className="btn btn-compact"
                onClick={() => fileInputRef.current?.click()}
              >
                <Camera size={14} /> Change photo...
              </button>
              {previewUrl && (
                <button
                  type="button"
                  className="btn btn-compact"
                  style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.35)" }}
                  onClick={handleRemovePhoto}
                >
                  Remove photo
                </button>
              )}
            </div>
          </div>

          <div>
            <label className="prof-label">Nickname</label>
            <input
              className="input"
              style={{ width: "100%" }}
              value={nickname}
              onChange={(e) => setNickname(e.target.value)}
              maxLength={40}
            />
          </div>

          <div>
            <label className="prof-label">Bio / Profile Tagline</label>
            <textarea
              className="input"
              style={{ width: "100%", minHeight: 86, resize: "vertical" }}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={240}
              placeholder="Write something about your playstyle..."
            />
          </div>

          {error && <p style={{ color: "#f87171", fontSize: "0.85rem" }}>{error}</p>}

          <div className="prof-modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn primary" disabled={saving}>
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// MAIN PAGE: PROFILE PAGE
// ============================================================================
export default function ProfilePage({ userId, userEmail, initialTargetUserId = null, onLogout }) {
  const [viewingUserId, setViewingUserId] = useState(initialTargetUserId || userId);

  useEffect(() => {
    setViewingUserId(initialTargetUserId || userId);
  }, [initialTargetUserId, userId]);
  const [activeSubTab, setActiveSubTab] = useState("showcase"); // showcase | decks | wishlist | friends
  const [loading, setLoading] = useState(true);

  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState({
    totalMatches: 0,
    totalWins: 0,
    personalMatches: 0,
    groupMatches: 0,
    globalWr: 0,
    favDeckName: "None",
    favDeckSub: "0 matches",
  });
  const [publicDecks, setPublicDecks] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [friends, setFriends] = useState([]);
  const [requests, setRequests] = useState([]);
  const [groupInvites, setGroupInvites] = useState([]);
  const [friendshipWithTarget, setFriendshipWithTarget] = useState(null);

  // Modals
  const [showSettingsModal, setShowSettingsModal] = useState(false);
  const [showNotificationsModal, setShowNotificationsModal] = useState(false);
  const [busyNotifId, setBusyNotifId] = useState(null);
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [flexSlotToEdit, setFlexSlotToEdit] = useState(null); // index 0..3 or null
  const [showAddWishlist, setShowAddWishlist] = useState(false);
  const [inspectCard, setInspectCard] = useState(null);
  const [inspectDeck, setInspectDeck] = useState(null);
  const [showFriendsModal, setShowFriendsModal] = useState(false);

  // Wishlist Drag & Drop state
  const [dragIndex, setDragIndex] = useState(null);

  useEffect(() => {
    setViewingUserId(initialTargetUserId || userId);
  }, [initialTargetUserId, userId]);

  const isMe = String(viewingUserId) === String(userId);

  const loadProfileData = useCallback(async () => {
    if (!viewingUserId) return;
    const targetUid = viewingUserId;
    const viewingSelf = String(targetUid) === String(userId);

    setLoading(true);
    // Reset immediately to avoid flashing previous profile data
    setProfile(null);
    setPublicDecks([]);
    setWishlist([]);

    try {
      const [profRes, decksRes, mpRes, wishRes, friendsRes, grpInvRes] = await Promise.all([
        supabase
          .from("profiles")
          .select("id, nickname, bio, avatar_url, favorite_cards, created_at")
          .eq("id", targetUid)
          .maybeSingle(),
        viewingSelf
          ? supabase.from("decks").select("*").eq("owner_id", targetUid).order("name", { ascending: true })
          : supabase
              .from("decks")
              .select("*")
              .eq("owner_id", targetUid)
              .eq("is_public", true)
              .order("name", { ascending: true }),
        supabase.from("match_players").select("is_winner").eq("user_id", targetUid),
        supabase
          .from("user_wishlist")
          .select("*")
          .eq("user_id", targetUid)
          .order("position", { ascending: true })
          .order("created_at", { ascending: true }),
        viewingSelf
          ? supabase
              .from("friendships")
              .select("id, requester_id, addressee_id, status, created_at")
              .or(`requester_id.eq.${userId},addressee_id.eq.${userId}`)
          : supabase
              .from("friendships")
              .select("id, requester_id, addressee_id, status")
              .or(
                `and(requester_id.eq.${userId},addressee_id.eq.${targetUid}),and(requester_id.eq.${targetUid},addressee_id.eq.${userId})`
              )
              .maybeSingle(),
        viewingSelf
          ? supabase
              .from("group_invitations")
              .select("id, group_id, inviter_id, created_at")
              .eq("invitee_id", userId)
              .eq("status", "pending")
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: [] }),
      ]);

      const profData = profRes.data || { id: targetUid, nickname: "", bio: "", avatar_url: "", favorite_cards: [] };
      const decks = (decksRes.data || []).filter((d) => !d.archived_at);
      const deckIds = decks.map((d) => d.id).filter(Boolean);

      let histRows = [];
      if (deckIds.length > 0) {
        const { data: hData } = await supabase
          .from("deck_history")
          .select("deck_id, match, win")
          .in("deck_id", deckIds);
        histRows = hData || [];
      }

      const byDeck = {};
      let personalMatches = 0;
      let personalWins = 0;
      for (const r of histRows) {
        const m = Math.max(0, parseInt(r.match || 0, 10));
        const w = Math.max(0, Math.min(parseInt(r.win || 0, 10), m));
        personalMatches += m;
        personalWins += w;
        if (r.deck_id) {
          if (!byDeck[r.deck_id]) byDeck[r.deck_id] = [0, 0];
          byDeck[r.deck_id][0] += m;
          byDeck[r.deck_id][1] += w;
        }
      }

      let groupMatches = 0;
      let groupWins = 0;
      for (const r of mpRes.data || []) {
        groupMatches += 1;
        if (r.is_winner) groupWins += 1;
      }

      const totalMatches = personalMatches + groupMatches;
      const totalWins = personalWins + groupWins;
      const globalWr = totalMatches > 0 ? (totalWins / totalMatches) * 100 : 0;

      // Favorite deck: across all decks on own profile, public decks only on others
      const candidateDecks = viewingSelf ? decks : decks.filter((d) => d.is_public);
      let favDeckName = "None";
      let favDeckSub = "0 matches";
      if (candidateDecks.length > 0) {
        const bestDeck = candidateDecks.reduce((best, d) => {
          const [bm, bw] = byDeck[best.id] || [0, 0];
          const [dm, dw] = byDeck[d.id] || [0, 0];
          if (dm !== bm) return dm > bm ? d : best;
          return dw > bw ? d : best;
        }, candidateDecks[0]);
        const [bm, bw] = byDeck[bestDeck.id] || [0, 0];
        favDeckName = bestDeck.name || "Deck";
        favDeckSub =
          bm > 0
            ? `${bm} matches · ${((bw / bm) * 100).toFixed(1)}% WR`
            : bestDeck.format || bestDeck.type || "Main deck";
      }

      const pubDecksEnriched = decks
        .filter((d) => d.is_public)
        .map((d) => {
          const [dm, dw] = byDeck[d.id] || [0, 0];
          return { ...d, matches: dm, wins: dw, wr: dm > 0 ? (dw / dm) * 100 : 0 };
        });

      setProfile(profData);
      setPublicDecks(pubDecksEnriched);
      setWishlist(wishRes.error ? [] : wishRes.data || []);
      setStats({
        totalMatches,
        totalWins,
        personalMatches,
        groupMatches,
        globalWr,
        favDeckName,
        favDeckSub,
      });

      if (viewingSelf) {
        setFriendshipWithTarget(null);
        const fRows = friendsRes.error ? [] : friendsRes.data || [];
        const rawGroupInvs = grpInvRes.error ? [] : grpInvRes.data || [];

        const profileIdsSet = new Set();
        fRows.forEach((f) => {
          const otherId =
            String(f.requester_id) === String(userId) ? f.addressee_id : f.requester_id;
          if (otherId) profileIdsSet.add(otherId);
        });
        rawGroupInvs.forEach((inv) => {
          if (inv.inviter_id) profileIdsSet.add(inv.inviter_id);
        });

        const inviteGroupIds = Array.from(
          new Set(rawGroupInvs.map((inv) => inv.group_id).filter(Boolean))
        );

        const [pListRes, gListRes] = await Promise.all([
          profileIdsSet.size > 0
            ? supabase
                .from("profiles")
                .select("id, nickname, bio, avatar_url")
                .in("id", Array.from(profileIdsSet))
            : Promise.resolve({ data: [] }),
          inviteGroupIds.length > 0
            ? supabase.from("groups").select("id, name").in("id", inviteGroupIds)
            : Promise.resolve({ data: [] }),
        ]);

        const profMap = new Map((pListRes.data || []).map((p) => [p.id, p]));
        const grpMap = new Map((gListRes.data || []).map((g) => [g.id, g.name]));

        const accepted = [];
        const pending = [];
        for (const f of fRows) {
          const isIncoming = String(f.addressee_id) === String(userId);
          const otherId = isIncoming ? f.requester_id : f.addressee_id;
          const p = profMap.get(otherId) || {};
          const entry = {
            friendshipId: f.id,
            userId: otherId,
            nickname: (p.nickname || "").trim() || String(otherId).slice(0, 6),
            bio: (p.bio || "").trim(),
            avatar_url: p.avatar_url || "",
            isIncoming,
            status: f.status,
          };
          if (f.status === "accepted") accepted.push(entry);
          else if (f.status === "pending") pending.push(entry);
        }

        accepted.sort((a, b) => a.nickname.localeCompare(b.nickname));
        setFriends(accepted);
        setRequests(pending);

        setGroupInvites(
          rawGroupInvs.map((inv) => {
            const inviterProf = profMap.get(inv.inviter_id) || {};
            return {
              ...inv,
              groupName: grpMap.get(inv.group_id) || "Group",
              inviterName:
                (inviterProf.nickname || "").trim() ||
                (inv.inviter_id ? String(inv.inviter_id).slice(0, 6) : "Player"),
            };
          })
        );
      } else {
        setFriendshipWithTarget(friendsRes.error ? null : friendsRes.data || null);
        setGroupInvites([]);
      }
    } finally {
      setLoading(false);
    }
  }, [viewingUserId, userId]);

  useEffect(() => {
    loadProfileData();
  }, [loadProfileData]);

  // ---- SHOWCASE ACTIONS (4 SLOTS) ----
  const showcaseSlots = useMemo(() => {
    const raw = Array.isArray(profile?.favorite_cards) ? profile.favorite_cards : [];
    return [0, 1, 2, 3].map((i) => (raw[i] && (raw[i].name || raw[i].image_url) ? raw[i] : null));
  }, [profile]);

  async function handleSaveShowcaseSlot(slotIdx, cardObj) {
    const next = [...showcaseSlots];
    next[slotIdx] = cardObj;
    const compact = next.filter(Boolean);
    const { error } = await supabase
      .from("profiles")
      .update({ favorite_cards: compact, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (error) {
      window.alert(`Error saving showcase: ${error.message}`);
      return;
    }
    setFlexSlotToEdit(null);
    loadProfileData();
  }

  async function handleRemoveShowcaseSlot(slotIdx) {
    const next = [...showcaseSlots];
    next[slotIdx] = null;
    const compact = next.filter(Boolean);
    const { error } = await supabase
      .from("profiles")
      .update({ favorite_cards: compact, updated_at: new Date().toISOString() })
      .eq("id", userId);
    if (error) window.alert(error.message);
    else loadProfileData();
  }

  // ---- WISHLIST ACTIONS + DRAG & DROP ----
  async function handleAddWishlistCard(cardObj) {
    const nextPos = wishlist.length;
    const { error } = await supabase.from("user_wishlist").insert({
      user_id: userId,
      name: cardObj.name,
      set_name: cardObj.set_name || cardObj.set_code || "",
      collector_number: cardObj.collector_number || "",
      image_url: cardObj.image_url || "",
      foil: Boolean(cardObj.foil),
      position: nextPos,
    });
    if (error) {
      window.alert(`Error adding to wishlist: ${error.message}`);
      return;
    }
    setShowAddWishlist(false);
    loadProfileData();
  }

  async function handleRemoveWishlistCard(itemId) {
    const { error } = await supabase
      .from("user_wishlist")
      .delete()
      .eq("id", itemId)
      .eq("user_id", userId);
    if (error) window.alert(error.message);
    else setWishlist((prev) => prev.filter((x) => x.id !== itemId));
  }

  async function handleWishlistDrop(dropIdx) {
    if (!isMe || dragIndex === null || dragIndex === dropIdx) {
      setDragIndex(null);
      return;
    }
    const reordered = [...wishlist];
    const [moved] = reordered.splice(dragIndex, 1);
    reordered.splice(dropIdx, 0, moved);
    setWishlist(reordered);
    setDragIndex(null);

    // Persist new order on Supabase
    await Promise.all(
      reordered.map((item, idx) =>
        supabase.from("user_wishlist").update({ position: idx }).eq("id", item.id).eq("user_id", userId)
      )
    );
  }

  // ---- FRIENDSHIP & NOTIFICATION ACTIONS ----
  async function handleTargetFriendAction() {
    if (isMe) return;
    if (!friendshipWithTarget) {
      await supabase.from("friendships").insert({
        requester_id: userId,
        addressee_id: viewingUserId,
        status: "pending",
      });
    } else if (friendshipWithTarget.status === "accepted") {
      if (!window.confirm("Remove this player from your friends?")) return;
      await supabase.from("friendships").delete().eq("id", friendshipWithTarget.id);
    } else if (String(friendshipWithTarget.requester_id) === String(userId)) {
      if (!window.confirm("Cancel the sent friend request?")) return;
      await supabase.from("friendships").delete().eq("id", friendshipWithTarget.id);
    } else {
      await supabase
        .from("friendships")
        .update({ status: "accepted" })
        .eq("id", friendshipWithTarget.id);
    }
    loadProfileData();
  }

  async function handleAcceptRequest(reqItem) {
    setBusyNotifId(reqItem.friendshipId);
    try {
      const { error } = await supabase
        .from("friendships")
        .update({ status: "accepted" })
        .eq("id", reqItem.friendshipId);
      if (error) {
        window.alert(`Error: ${error.message}`);
        return;
      }
      await loadProfileData();
    } finally {
      setBusyNotifId(null);
    }
  }

  async function handleDeleteFriendship(friendshipId, confirmMsg) {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    setBusyNotifId(friendshipId);
    try {
      await supabase.from("friendships").delete().eq("id", friendshipId);
      await loadProfileData();
    } finally {
      setBusyNotifId(null);
    }
  }

  async function handleRespondGroupInvite(invId, accept) {
    setBusyNotifId(invId);
    try {
      if (accept) {
        const { error } = await supabase.rpc("accept_group_invitation", {
          p_invitation_id: invId,
        });
        if (error) {
          window.alert(`Error accepting invitation: ${error.message}`);
          return;
        }
      } else {
        const { error } = await supabase
          .from("group_invitations")
          .update({ status: "declined" })
          .eq("id", invId);
        if (error) {
          window.alert(`Error declining invitation: ${error.message}`);
          return;
        }
      }
      await loadProfileData();
    } finally {
      setBusyNotifId(null);
    }
  }

  const displayName =
    (profile?.nickname || "").trim() ||
    (isMe && userEmail ? userEmail.split("@")[0] : "Player");

  const memberSince = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString("en-US")
    : "";

  const incomingRequests = requests.filter((r) => r.isIncoming);
  const incomingCount = incomingRequests.length;
  const totalNotifs = incomingCount + groupInvites.length;

  function renderFriendActionBtn() {
    if (!friendshipWithTarget) {
      return (
        <button type="button" className="btn primary" onClick={handleTargetFriendAction}>
          <UserPlus size={15} /> Add Friend
        </button>
      );
    }
    if (friendshipWithTarget.status === "accepted") {
      return (
        <button type="button" className="btn" onClick={handleTargetFriendAction}>
          <UserCheck size={15} color="#7ee787" /> Friends
        </button>
      );
    }
    if (String(friendshipWithTarget.requester_id) === String(userId)) {
      return (
        <button type="button" className="btn" onClick={handleTargetFriendAction}>
          Request Sent
        </button>
      );
    }
    return (
      <button type="button" className="btn primary" onClick={handleTargetFriendAction}>
        <Check size={15} /> Accept Request
      </button>
    );
  }

  return (
    <div>
      {/* TOP BAR */}
      <div className="toolbar-row" style={{ justifyContent: "space-between", marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          {!isMe && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setActiveSubTab("showcase");
                setViewingUserId(userId);
              }}
            >
              <ArrowLeft size={16} /> My Profile
            </button>
          )}
          <h2 style={{ fontSize: "1.45rem" }}>
            {isMe ? "My Profile" : `${displayName}'s Profile`}
          </h2>
        </div>

        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {isMe ? (
            <>
              <button
                type="button"
                className="btn"
                title="Notifications"
                aria-label="Notifications"
                onClick={() => setShowNotificationsModal(true)}
                style={{ position: "relative", padding: "8px 11px" }}
              >
                <Bell size={17} />
                {totalNotifs > 0 && (
                  <span
                    style={{
                      position: "absolute",
                      top: -5,
                      right: -5,
                      minWidth: 18,
                      height: 18,
                      padding: "0 4px",
                      borderRadius: 999,
                      background: "#ef4444",
                      color: "#fff",
                      fontSize: "0.68rem",
                      fontWeight: 700,
                      display: "inline-flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    {totalNotifs > 9 ? "9+" : totalNotifs}
                  </span>
                )}
              </button>

              <button
                type="button"
                className="btn"
                title="Settings"
                aria-label="Settings"
                onClick={() => setShowSettingsModal(true)}
                style={{ padding: "8px 11px" }}
              >
                <Settings size={17} />
              </button>
            </>
          ) : (
            renderFriendActionBtn()
          )}
        </div>
      </div>

      {/* PROFILE BANNER */}
      <div className="card-panel prof-hero-card" style={{ marginBottom: 16 }}>
        <div className="prof-hero-top">
          <AvatarCircle name={displayName} url={profile?.avatar_url} size={84} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: "1.35rem", fontWeight: 700, lineHeight: 1.2 }}>{displayName}</div>
            {isMe && userEmail && (
              <div style={{ color: "var(--muted)", fontSize: "0.86rem", marginTop: 2 }}>
                {userEmail}
              </div>
            )}
            {memberSince && (
              <div style={{ color: "#64748b", fontSize: "0.78rem", marginTop: 2 }}>
                Member since {memberSince}
              </div>
            )}
            <div className="prof-bio-text">
              {(profile?.bio || "").trim() || "No bio set."}
            </div>
          </div>
        </div>
      </div>

      {/* GLOBAL KPIS */}
      <div
        className="kpi-grid"
        style={{
          gridTemplateColumns: isMe ? "repeat(4, minmax(0, 1fr))" : "repeat(3, minmax(0, 1fr))",
        }}
      >
        <div className="kpi-box">
          <div className="kpi-label">Global Winrate</div>
          <div className="kpi-val" style={{ color: "#7ee787" }}>
            {stats.totalMatches > 0 ? `${stats.globalWr.toFixed(1)}%` : "—"}
          </div>
          <div className="prof-kpi-sub">
            {stats.totalWins}W / {stats.totalMatches}M
          </div>
        </div>

        <div className="kpi-box">
          <div className="kpi-label">Total Matches</div>
          <div className="kpi-val">{stats.totalMatches}</div>
          <div className="prof-kpi-sub">
            {stats.personalMatches} pers. · {stats.groupMatches} groups
          </div>
        </div>

        <div className="kpi-box">
          <div className="kpi-label">Favorite Deck</div>
          <div className="kpi-val" style={{ fontSize: "1.1rem" }}>
            {stats.favDeckName}
          </div>
          <div className="prof-kpi-sub">{stats.favDeckSub}</div>
        </div>

        {isMe && (
          <div
            className="kpi-box kpi-box-clickable"
            onClick={() => setShowFriendsModal(true)}
            title="Show friends list"
          >
            <div className="kpi-label">Friends</div>
            <div className="kpi-val">{friends.length}</div>
            <div className="prof-kpi-sub">
              {incomingCount > 0 ? `${incomingCount} pending requests` : "Connected"}
            </div>
          </div>
        )}
      </div>

      {/* SUB-TABS */}
      <div className="toolbar-row" style={{ marginBottom: 16 }}>
        <div className="seg-toggle">
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "showcase" ? "active" : ""}`}
            onClick={() => setActiveSubTab("showcase")}
          >
            <Sparkles size={14} /> Showcase
          </button>
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "decks" ? "active" : ""}`}
            onClick={() => setActiveSubTab("decks")}
          >
            <Layers size={14} /> Public Decks ({publicDecks.length})
          </button>
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "wishlist" ? "active" : ""}`}
            onClick={() => setActiveSubTab("wishlist")}
          >
            <Heart size={14} /> Wishlist ({wishlist.length})
          </button>
          {isMe && (
            <button
              type="button"
              className={`seg-btn ${activeSubTab === "friends" ? "active" : ""}`}
              onClick={() => setActiveSubTab("friends")}
            >
              <Users size={14} /> Friends ({friends.length}
              {incomingCount > 0 ? ` · +${incomingCount}` : ""})
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <p style={{ color: "var(--muted)" }}>Loading profile...</p>
      ) : activeSubTab === "showcase" ? (
        /* TAB 1: FAVORITE CARDS SHOWCASE (4 SLOTS) */
        <div className="card-panel">
          <h3 style={{ marginBottom: 14 }}>Favorite Cards Showcase</h3>
          <div className="prof-showcase-grid">
            {showcaseSlots.map((card, idx) => (
              <div key={idx} className={`prof-showcase-slot ${card?.foil ? "is-foil" : ""}`}>
                {card ? (
                  <>
                    <div
                      className={`prof-card-img-wrap clickable ${card.foil ? "is-foil" : ""}`}
                      onClick={() => setInspectCard(card)}
                    >
                      {card.foil && <span className="prof-foil-badge">✨ Foil</span>}
                      {card.image_url ? (
                        <img
                          src={toNormalCardUrl(card.image_url)}
                          alt={card.name}
                          loading="lazy"
                          style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }}
                        />
                      ) : (
                        <div className="prof-card-empty">{card.name}</div>
                      )}
                    </div>
                    <div className="prof-card-name" title={card.name}>
                      {card.name}
                    </div>
                    <div className="prof-card-set">
                      {[
                        (card.set_code || card.set || "").toUpperCase(),
                        card.collector_number ? `#${card.collector_number}` : "",
                      ]
                        .filter(Boolean)
                        .join(" ") || "—"}
                    </div>

                    {isMe && (
                      <div className="prof-slot-actions">
                        <button
                          type="button"
                          className="btn btn-compact"
                          style={{ flex: 1 }}
                          onClick={() => setFlexSlotToEdit(idx)}
                        >
                          Change
                        </button>
                        <button
                          type="button"
                          className="qty-btn"
                          title="Remove from showcase"
                          style={{ color: "#f87171" }}
                          onClick={() => handleRemoveShowcaseSlot(idx)}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    )}
                  </>
                ) : (
                  <div className="prof-empty-slot">
                    <span style={{ color: "var(--muted)", fontSize: "0.84rem" }}>Empty slot</span>
                    {isMe && (
                      <button
                        type="button"
                        className="btn primary btn-compact"
                        onClick={() => setFlexSlotToEdit(idx)}
                      >
                        <Plus size={14} /> Add
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : activeSubTab === "decks" ? (
        /* TAB 2: PUBLIC DECKS */
        <div className="card-panel">
          <h3 style={{ marginBottom: 14 }}>
            {isMe
              ? `My Public Decks (${publicDecks.length})`
              : `${displayName}'s Public Decks (${publicDecks.length})`}
          </h3>

          {publicDecks.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>
              {isMe
                ? "You haven't made any decks public yet. You can enable them from the Decks section."
                : `${displayName} has no public decks yet.`}
            </p>
          ) : (
            <div className="prof-decks-grid">
              {publicDecks.map((d) => (
                <button
                  key={d.id}
                  type="button"
                  className="prof-deck-banner"
                  style={
                    d.bg_image_url
                      ? { backgroundImage: `url("${d.bg_image_url}")` }
                      : undefined
                  }
                  onClick={() => setInspectDeck(d)}
                >
                  <div className="prof-deck-banner-overlay">
                    <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                      <strong style={{ fontSize: "1.02rem", textAlign: "left" }}>{d.name}</strong>
                      {(d.format || d.type) && (
                        <span className="set-badge">{d.format || d.type}</span>
                      )}
                    </div>
                    {d.matches > 0 && (
                      <div style={{ fontSize: "0.82rem", color: "#cbd5e1", textAlign: "left" }}>
                        {d.matches} matches ({d.wins}W - {d.matches - d.wins}L) ·{" "}
                        <strong style={{ color: "#7ee787" }}>{d.wr.toFixed(1)}%</strong>
                      </div>
                    )}
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      ) : activeSubTab === "wishlist" ? (
        /* TAB 3: WISHLIST WITH DRAG & DROP */
        <div className="card-panel">
          <div className="toolbar-row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
            <div>
              <h3>Wishlist</h3>
              {isMe && wishlist.length > 1 && (
                <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                  Drag rows to change priority order. Click a card for details.
                </div>
              )}
            </div>
            {isMe && (
              <button
                type="button"
                className="btn primary btn-compact"
                onClick={() => setShowAddWishlist(true)}
              >
                <Plus size={14} /> Add Card
              </button>
            )}
          </div>

          {wishlist.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>
              {isMe
                ? "Your Wishlist is empty. Add the cards you're looking for!"
                : `${displayName} has no cards in their Wishlist.`}
            </p>
          ) : (
            <div className="lb-list">
              {wishlist.map((item, idx) => (
                <div
                  key={item.id || `${item.name}-${idx}`}
                  className={`prof-wish-row ${dragIndex === idx ? "dragging" : ""}`}
                  draggable={isMe}
                  onDragStart={() => setDragIndex(idx)}
                  onDragOver={(e) => {
                    if (isMe) e.preventDefault();
                  }}
                  onDrop={() => handleWishlistDrop(idx)}
                  onDragEnd={() => setDragIndex(null)}
                  onClick={() => setInspectCard(item)}
                >
                  {isMe && (
                    <span
                      className="prof-drag-handle"
                      title="Drag to reorder"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <GripVertical size={16} />
                    </span>
                  )}

                  <span className="prof-wish-rank">#{idx + 1}</span>

                  {item.image_url && (
                    <img
                      src={toNormalCardUrl(item.image_url)}
                      alt={item.name}
                      className="prof-picker-thumb"
                    />
                  )}

                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: "0.93rem", display: "flex", gap: 6, alignItems: "center" }}>
                      <span>{item.name}</span>
                      {item.foil && <span className="set-badge">✨ Foil</span>}
                    </div>
                    <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                      {[item.set_name, item.collector_number ? `#${item.collector_number}` : ""]
                        .filter(Boolean)
                        .join(" · ") || "Any edition"}
                    </div>
                  </div>

                  {isMe && (
                    <button
                      type="button"
                      className="qty-btn"
                      title="Remove from Wishlist"
                      style={{ color: "#f87171" }}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRemoveWishlistCard(item.id);
                      }}
                    >
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* TAB 4: FRIENDS & REQUESTS (OWN PROFILE ONLY) */
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {requests.length > 0 && (
            <div className="card-panel">
              <h3 style={{ marginBottom: 12 }}>Friend Requests ({requests.length})</h3>
              <div className="lb-list">
                {requests.map((r) => (
                  <div key={r.friendshipId} className="lb-row">
                    <AvatarCircle name={r.nickname} url={r.avatar_url} size={34} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700 }}>{r.nickname}</div>
                      <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                        {r.isIncoming ? "Incoming request" : "Sent request (pending)"}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      {r.isIncoming && (
                        <button
                          type="button"
                          className="btn primary btn-compact"
                          onClick={() => handleAcceptRequest(r)}
                        >
                          <Check size={14} /> Accept
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-compact"
                        style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.35)" }}
                        onClick={() => handleDeleteFriendship(r.friendshipId)}
                      >
                        {r.isIncoming ? "Decline" : "Cancel"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card-panel">
            <h3 style={{ marginBottom: 12 }}>My Friends ({friends.length})</h3>
            {friends.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>
                You don&apos;t have any connected friends yet. You can find them in the Explore section.
              </p>
            ) : (
              <div className="lb-list">
                {friends.map((f) => (
                  <div key={f.friendshipId} className="lb-row">
                    <AvatarCircle name={f.nickname} url={f.avatar_url} size={36} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700 }}>{f.nickname}</div>
                      {f.bio && (
                        <div
                          style={{
                            fontSize: "0.78rem",
                            color: "var(--muted)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {f.bio}
                        </div>
                      )}
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      <button
                        type="button"
                        className="btn btn-compact"
                        onClick={() => {
                          setActiveSubTab("showcase");
                          setViewingUserId(f.userId);
                        }}
                      >
                        Visit Profile
                      </button>
                      <button
                        type="button"
                        className="btn btn-compact"
                        style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.35)" }}
                        onClick={() =>
                          handleDeleteFriendship(
                            f.friendshipId,
                            `Remove ${f.nickname} from your friends?`
                          )
                        }
                      >
                        Remove
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODAL: SETTINGS */}
      {showSettingsModal && (
        <div
          className="prof-modal-overlay"
          onClick={() => setShowSettingsModal(false)}
        >
          <div
            className="prof-modal"
            style={{ maxWidth: 380 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="prof-modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Settings size={18} />
                <h3>Settings</h3>
              </div>
              <button
                type="button"
                className="qty-btn"
                onClick={() => setShowSettingsModal(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button
                type="button"
                className="btn"
                style={{ justifyContent: "flex-start", padding: "10px 14px" }}
                onClick={() => {
                  setShowSettingsModal(false);
                  setShowEditProfile(true);
                }}
              >
                <Pencil size={16} /> Edit Profile
              </button>

              <button
                type="button"
                className="btn danger"
                style={{ justifyContent: "flex-start", padding: "10px 14px" }}
                onClick={() => {
                  setShowSettingsModal(false);
                  if (onLogout) onLogout();
                  else supabase.auth.signOut();
                }}
              >
                <LogOut size={16} /> Logout
              </button>
            </div>
          </div>
        </div>
      )}

      {/* MODAL: NOTIFICATIONS */}
      {showNotificationsModal && (
        <div
          className="prof-modal-overlay"
          onClick={() => setShowNotificationsModal(false)}
        >
          <div className="prof-modal" onClick={(e) => e.stopPropagation()}>
            <div className="prof-modal-header">
              <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                <Bell size={18} />
                <h3>Notifications</h3>
                {totalNotifs > 0 && (
                  <span
                    style={{
                      background: "rgba(239, 68, 68, 0.18)",
                      color: "#f87171",
                      border: "1px solid rgba(239, 68, 68, 0.4)",
                      borderRadius: 999,
                      fontSize: "0.75rem",
                      fontWeight: 700,
                      padding: "1px 8px",
                    }}
                  >
                    {totalNotifs}
                  </span>
                )}
              </div>
              <button
                type="button"
                className="qty-btn"
                onClick={() => setShowNotificationsModal(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>

            <div
              style={{
                display: "flex",
                flexDirection: "column",
                gap: 16,
                maxHeight: 420,
                overflowY: "auto",
              }}
            >
              {totalNotifs === 0 ? (
                <p style={{ color: "var(--muted)", margin: 0 }}>
                  No new notifications.
                </p>
              ) : (
                <>
                  {incomingRequests.length > 0 && (
                    <div>
                      <div
                        style={{
                          fontSize: "0.78rem",
                          fontWeight: 700,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          color: "#93c5fd",
                          marginBottom: 8,
                        }}
                      >
                        Friend Requests ({incomingRequests.length})
                      </div>
                      <div className="lb-list">
                        {incomingRequests.map((req) => (
                          <div key={req.friendshipId} className="lb-row">
                            <AvatarCircle
                              name={req.nickname}
                              url={req.avatar_url}
                              size={32}
                            />
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 700 }}>{req.nickname}</div>
                              <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                                wants to add you as a friend
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="button"
                                className="btn primary btn-compact"
                                disabled={busyNotifId === req.friendshipId}
                                onClick={() => handleAcceptRequest(req)}
                              >
                                <Check size={14} /> Accept
                              </button>
                              <button
                                type="button"
                                className="btn btn-compact"
                                style={{
                                  color: "#f87171",
                                  borderColor: "rgba(248,113,113,0.35)",
                                }}
                                disabled={busyNotifId === req.friendshipId}
                                onClick={() => handleDeleteFriendship(req.friendshipId)}
                              >
                                <X size={14} /> Decline
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  {groupInvites.length > 0 && (
                    <div>
                      <div
                        style={{
                          fontSize: "0.78rem",
                          fontWeight: 700,
                          textTransform: "uppercase",
                          letterSpacing: "0.04em",
                          color: "#93c5fd",
                          marginBottom: 8,
                        }}
                      >
                        Group Invitations ({groupInvites.length})
                      </div>
                      <div className="lb-list">
                        {groupInvites.map((inv) => (
                          <div key={inv.id} className="lb-row">
                            <div style={{ flex: 1, minWidth: 0 }}>
                              <div style={{ fontWeight: 700 }}>{inv.groupName}</div>
                              <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                                invited by {inv.inviterName}
                              </div>
                            </div>
                            <div style={{ display: "flex", gap: 6 }}>
                              <button
                                type="button"
                                className="btn primary btn-compact"
                                disabled={busyNotifId === inv.id}
                                onClick={() => handleRespondGroupInvite(inv.id, true)}
                              >
                                <Check size={14} /> Accept
                              </button>
                              <button
                                type="button"
                                className="btn btn-compact"
                                style={{
                                  color: "#f87171",
                                  borderColor: "rgba(248,113,113,0.35)",
                                }}
                                disabled={busyNotifId === inv.id}
                                onClick={() => handleRespondGroupInvite(inv.id, false)}
                              >
                                <X size={14} /> Decline
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* OTHER MODALS */}
      {showEditProfile && (
        <EditProfileModal
          userId={userId}
          profile={profile}
          onClose={() => setShowEditProfile(false)}
          onSaved={loadProfileData}
        />
      )}

      {flexSlotToEdit !== null && (
        <ScryfallCardPickerModal
          title="Search Card for Showcase"
          confirmLabel="Add to Showcase"
          onClose={() => setFlexSlotToEdit(null)}
          onSelect={(cardObj) => handleSaveShowcaseSlot(flexSlotToEdit, cardObj)}
        />
      )}

      {showAddWishlist && (
        <ScryfallCardPickerModal
          title="Add Card to Wishlist"
          confirmLabel="Add to Wishlist"
          onClose={() => setShowAddWishlist(false)}
          onSelect={handleAddWishlistCard}
        />
      )}

      {inspectCard && (
        <CardInfoModal card={inspectCard} onClose={() => setInspectCard(null)} />
      )}

      {inspectDeck && (
        <PublicDeckCardsModal deck={inspectDeck} onClose={() => setInspectDeck(null)} />
      )}

      {showFriendsModal && (
        <div
          className="prof-modal-overlay"
          onClick={() => setShowFriendsModal(false)}
        >
          <div className="prof-modal" onClick={(e) => e.stopPropagation()}>
            <div className="prof-modal-header">
              <h3>My Friends ({friends.length})</h3>
              <button
                type="button"
                className="qty-btn"
                onClick={() => setShowFriendsModal(false)}
              >
                <X size={16} />
              </button>
            </div>

            {friends.length === 0 ? (
              <p style={{ color: "var(--muted)", margin: 0 }}>
                You don&apos;t have any connected friends yet.
              </p>
            ) : (
              <div className="lb-list" style={{ maxHeight: 380, overflowY: "auto" }}>
                {friends.map((f) => (
                  <div key={f.friendshipId} className="lb-row">
                    <AvatarCircle name={f.nickname} url={f.avatar_url} size={36} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700 }}>{f.nickname}</div>
                      {f.bio && (
                        <div
                          style={{
                            fontSize: "0.78rem",
                            color: "var(--muted)",
                            overflow: "hidden",
                            textOverflow: "ellipsis",
                            whiteSpace: "nowrap",
                          }}
                        >
                          {f.bio}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      className="btn btn-compact"
                      onClick={() => {
                        setShowFriendsModal(false);
                        setActiveSubTab("showcase");
                        setViewingUserId(f.userId);
                      }}
                    >
                      Visit Profile
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}