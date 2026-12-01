import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  Camera,
  Check,
  GripVertical,
  Heart,
  Layers,
  LogOut,
  Pencil,
  Plus,
  Search,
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
  "Comandante",
  "Creature",
  "Planeswalker",
  "Artefatti",
  "Incantesimi",
  "Istantanee",
  "Stregonerie",
  "Battaglie",
  "Terre",
  "Altro",
];

function classifyCardType(card) {
  if (card?.is_commander) return "Comandante";
  const tl = String(card?.type_line || "").toLowerCase();
  if (tl.includes("creature")) return "Creature";
  if (tl.includes("planeswalker")) return "Planeswalker";
  if (tl.includes("artifact")) return "Artefatti";
  if (tl.includes("enchantment")) return "Incantesimi";
  if (tl.includes("instant")) return "Istantanee";
  if (tl.includes("sorcery")) return "Stregonerie";
  if (tl.includes("battle")) return "Battaglie";
  if (tl.includes("land")) return "Terre";
  return "Altro";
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
// MODALE: CERCA CARTA SU SCRYFALL + SCELTA EDIZIONE E FOIL (Vetrina & Wishlist)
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
      setSearchError("Digita almeno 2 caratteri.");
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
        setSearchError("Nessuna carta trovata.");
        return;
      }
      const json = await res.json();
      setResults((json.data || []).slice(0, 40));
    } catch {
      setSearchError("Errore di connessione a Scryfall.");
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
          <h3>{step === "search" ? title : `Scegli edizione — ${selectedCardName}`}</h3>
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
                placeholder="Cerca una carta su Scryfall (es. Sol Ring, Atraxa...)"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoFocus
              />
              <button type="submit" className="btn primary" disabled={searching}>
                <Search size={15} /> {searching ? "Ricerca..." : "Cerca"}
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
                      Edizioni →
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
                <ArrowLeft size={14} /> Indietro
              </button>
              <input
                className="input"
                style={{ flex: 1 }}
                placeholder="Filtra per espansione o numero..."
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
                    <div className="prof-card-empty">Anteprima</div>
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
                  <p style={{ color: "var(--muted)", padding: 12 }}>Caricamento edizioni...</p>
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
                Annulla
              </button>
              <button
                type="button"
                className="btn primary"
                disabled={!chosenEdition}
                onClick={handleConfirm}
              >
                {confirmLabel || "Conferma"}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

// ============================================================================
// MODALE: DETTAGLIO CARTA (Vetrina / Wishlist) CON INFO SCRYFALL LIVE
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
        // fallback sui dati locali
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
              <div className="prof-card-empty">Nessuna immagine</div>
            )}
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {loading ? (
              <p style={{ color: "var(--muted)" }}>Caricamento dettagli da Scryfall...</p>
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
                    {details.power ? `Forza / Costituzione: ${details.power} / ${details.toughness}` : ""}
                    {details.loyalty ? `Fedeltà: ${details.loyalty}` : ""}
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
// MODALE: LISTA CARTE MAZZO PUBBLICO (SOLA LETTURA)
// ============================================================================
function PublicDeckCardsModal({ deck, onClose }) {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [hoveredImg, setHoveredImg] = useState("");

  useEffect(() => {
    let cancelled = false;
    async function loadDeckCards() {
      setLoading(true);
      try {
        if (Array.isArray(deck.cards_json) && deck.cards_json.length > 0) {
          if (!cancelled) setCards(deck.cards_json);
          return;
        }
        const { data } = await supabase
          .from("deck_cards")
          .select("*")
          .eq("deck_id", deck.id)
          .order("name", { ascending: true });
        if (!cancelled) setCards(data || []);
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

  return (
    <div className="prof-modal-overlay" onClick={onClose}>
      <div className="prof-modal prof-modal-xl" onClick={(e) => e.stopPropagation()}>
        <div className="prof-modal-header">
          <div>
            <h3>{deck.name}</h3>
            <div style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
              {deck.format || deck.type || "Mazzo"} · {totalCount} carte
            </div>
          </div>
          <button type="button" className="qty-btn" onClick={onClose}>
            <X size={16} />
          </button>
        </div>

        {loading ? (
          <p style={{ color: "var(--muted)" }}>Caricamento lista carte...</p>
        ) : cards.length === 0 ? (
          <p style={{ color: "var(--muted)" }}>Nessuna carta salvata in questo mazzo.</p>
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
                      const img = toNormalCardUrl(c.card_image_url || c.image_url || "");
                      return (
                        <div
                          key={`${c.id || c.name}-${idx}`}
                          className="prof-deck-card-row"
                          onMouseEnter={() => img && setHoveredImg(img)}
                          onClick={() => img && setHoveredImg(img)}
                        >
                          <span className="prof-deck-qty">{c.quantity || 1}x</span>
                          <span style={{ flex: 1, fontWeight: 500 }}>{c.name}</span>
                          {c.foil && <span className="set-badge">✨ Foil</span>}
                          {c.mana_cost && (
                            <span style={{ color: "var(--muted)", fontSize: "0.78rem" }}>
                              {c.mana_cost}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })}
            </div>

            <div className="prof-deck-preview-pane">
              {hoveredImg ? (
                <img src={hoveredImg} alt="Anteprima carta" className="prof-deck-preview-img" />
              ) : (
                <div className="prof-card-empty" style={{ height: 320 }}>
                  Passa il mouse o clicca su una carta per l&apos;anteprima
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
// MODALE: MODIFICA PROFILO (FOTO SU BUCKET "avatars", NICKNAME, BIO)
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
      setError("Il nickname non può essere vuoto.");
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
      setError(err?.message || "Errore durante il salvataggio del profilo.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="prof-modal-overlay" onClick={onClose}>
      <div className="prof-modal" onClick={(e) => e.stopPropagation()}>
        <div className="prof-modal-header">
          <h3>Modifica Profilo</h3>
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
                <Camera size={14} /> Cambia foto...
              </button>
              {previewUrl && (
                <button
                  type="button"
                  className="btn btn-compact"
                  style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.35)" }}
                  onClick={handleRemovePhoto}
                >
                  Rimuovi foto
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
            <label className="prof-label">Bio / Frase profilo</label>
            <textarea
              className="input"
              style={{ width: "100%", minHeight: 86, resize: "vertical" }}
              value={bio}
              onChange={(e) => setBio(e.target.value)}
              maxLength={240}
              placeholder="Scrivi qualcosa sul tuo stile di gioco..."
            />
          </div>

          {error && <p style={{ color: "#f87171", fontSize: "0.85rem" }}>{error}</p>}

          <div className="prof-modal-footer">
            <button type="button" className="btn" onClick={onClose}>
              Annulla
            </button>
            <button type="submit" className="btn primary" disabled={saving}>
              {saving ? "Salvataggio..." : "Salva"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

// ============================================================================
// PAGINA PRINCIPALE: PROFILE PAGE
// ============================================================================
export default function ProfilePage({ userId, userEmail, initialTargetUserId = null, onLogout }) {
  const [viewingUserId, setViewingUserId] = useState(initialTargetUserId || userId);
  const [activeSubTab, setActiveSubTab] = useState("showcase"); // showcase | decks | wishlist | friends
  const [loading, setLoading] = useState(true);

  const [profile, setProfile] = useState(null);
  const [stats, setStats] = useState({
    totalMatches: 0,
    totalWins: 0,
    personalMatches: 0,
    groupMatches: 0,
    globalWr: 0,
    favDeckName: "Nessuno",
    favDeckSub: "0 partite",
  });
  const [publicDecks, setPublicDecks] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [friends, setFriends] = useState([]);
  const [requests, setRequests] = useState([]);
  const [friendshipWithTarget, setFriendshipWithTarget] = useState(null);

  // Modali
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [flexSlotToEdit, setFlexSlotToEdit] = useState(null); // indice 0..3 o null
  const [showAddWishlist, setShowAddWishlist] = useState(false);
  const [inspectCard, setInspectCard] = useState(null);
  const [inspectDeck, setInspectDeck] = useState(null);

  // Stato Drag & Drop Wishlist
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
    // Reset immediato per evitare il flash dei dati del profilo precedente
    setProfile(null);
    setPublicDecks([]);
    setWishlist([]);

    try {
      const [profRes, decksRes, mpRes, wishRes, friendsRes] = await Promise.all([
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

      // Mazzo preferito: sul proprio profilo fra tutti i mazzi, sugli altri solo fra i mazzi pubblici
      const candidateDecks = viewingSelf ? decks : decks.filter((d) => d.is_public);
      let favDeckName = "Nessuno";
      let favDeckSub = "0 partite";
      if (candidateDecks.length > 0) {
        const bestDeck = candidateDecks.reduce((best, d) => {
          const [bm, bw] = byDeck[best.id] || [0, 0];
          const [dm, dw] = byDeck[d.id] || [0, 0];
          if (dm !== bm) return dm > bm ? d : best;
          return dw > bw ? d : best;
        }, candidateDecks[0]);
        const [bm, bw] = byDeck[bestDeck.id] || [0, 0];
        favDeckName = bestDeck.name || "Mazzo";
        favDeckSub =
          bm > 0
            ? `${bm} partite · ${((bw / bm) * 100).toFixed(1)}% WR`
            : bestDeck.format || bestDeck.type || "Mazzo principale";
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
        const otherIds = Array.from(
          new Set(
            fRows.map((f) =>
              String(f.requester_id) === String(userId) ? f.addressee_id : f.requester_id
            )
          )
        );
        let profMap = new Map();
        if (otherIds.length > 0) {
          const { data: pList } = await supabase
            .from("profiles")
            .select("id, nickname, bio, avatar_url")
            .in("id", otherIds);
          profMap = new Map((pList || []).map((p) => [p.id, p]));
        }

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
      } else {
        setFriendshipWithTarget(friendsRes.error ? null : friendsRes.data || null);
      }
    } finally {
      setLoading(false);
    }
  }, [viewingUserId, userId]);

  useEffect(() => {
    loadProfileData();
  }, [loadProfileData]);

  // ---- AZIONI VETRINA (4 SLOT) ----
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
      window.alert(`Errore salvataggio vetrina: ${error.message}`);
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

  // ---- AZIONI WISHLIST + DRAG & DROP ----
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
      window.alert(`Errore aggiunta wishlist: ${error.message}`);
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

    // Persiste il nuovo ordine su Supabase
    await Promise.all(
      reordered.map((item, idx) =>
        supabase.from("user_wishlist").update({ position: idx }).eq("id", item.id).eq("user_id", userId)
      )
    );
  }

  // ---- AZIONI AMICIZIE ----
  async function handleTargetFriendAction() {
    if (isMe) return;
    if (!friendshipWithTarget) {
      await supabase.from("friendships").insert({
        requester_id: userId,
        addressee_id: viewingUserId,
        status: "pending",
      });
    } else if (friendshipWithTarget.status === "accepted") {
      if (!window.confirm("Rimuovere questo giocatore dagli amici?")) return;
      await supabase.from("friendships").delete().eq("id", friendshipWithTarget.id);
    } else if (String(friendshipWithTarget.requester_id) === String(userId)) {
      if (!window.confirm("Annullare la richiesta di amicizia inviata?")) return;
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
    await supabase
      .from("friendships")
      .update({ status: "accepted" })
      .eq("id", reqItem.friendshipId);
    loadProfileData();
  }

  async function handleDeleteFriendship(friendshipId, confirmMsg) {
    if (confirmMsg && !window.confirm(confirmMsg)) return;
    await supabase.from("friendships").delete().eq("id", friendshipId);
    loadProfileData();
  }

  const displayName =
    (profile?.nickname || "").trim() ||
    (isMe && userEmail ? userEmail.split("@")[0] : "Giocatore");

  const memberSince = profile?.created_at
    ? new Date(profile.created_at).toLocaleDateString("it-IT")
    : "";

  const incomingCount = requests.filter((r) => r.isIncoming).length;

  function renderFriendActionBtn() {
    if (!friendshipWithTarget) {
      return (
        <button type="button" className="btn primary" onClick={handleTargetFriendAction}>
          <UserPlus size={15} /> Aggiungi amico
        </button>
      );
    }
    if (friendshipWithTarget.status === "accepted") {
      return (
        <button type="button" className="btn" onClick={handleTargetFriendAction}>
          <UserCheck size={15} color="#7ee787" /> Siete amici
        </button>
      );
    }
    if (String(friendshipWithTarget.requester_id) === String(userId)) {
      return (
        <button type="button" className="btn" onClick={handleTargetFriendAction}>
          Richiesta inviata
        </button>
      );
    }
    return (
      <button type="button" className="btn primary" onClick={handleTargetFriendAction}>
        <Check size={15} /> Accetta richiesta
      </button>
    );
  }

  return (
    <div>
      {/* BARRA SUPERIORE */}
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
              <ArrowLeft size={16} /> Il Mio Profilo
            </button>
          )}
          <h2 style={{ fontSize: "1.45rem" }}>
            {isMe ? "Il Mio Profilo" : `Profilo di ${displayName}`}
          </h2>
        </div>

        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {isMe ? (
            <>
              <button type="button" className="btn" onClick={() => setShowEditProfile(true)}>
                <Pencil size={15} /> Modifica Profilo
              </button>
              <button
                type="button"
                className="btn danger"
                onClick={() => (onLogout ? onLogout() : supabase.auth.signOut())}
              >
                <LogOut size={15} /> Logout
              </button>
            </>
          ) : (
            renderFriendActionBtn()
          )}
        </div>
      </div>

      {/* BANNER PROFILO */}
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
                Membro dal {memberSince}
              </div>
            )}
            <div className="prof-bio-text">
              {(profile?.bio || "").trim() || "Nessuna bio impostata."}
            </div>
          </div>
        </div>
      </div>

      {/* KPI GLOBALI */}
      <div
        className="kpi-grid"
        style={{
          gridTemplateColumns: isMe ? "repeat(4, minmax(0, 1fr))" : "repeat(3, minmax(0, 1fr))",
        }}
      >
        <div className="kpi-box">
          <div className="kpi-label">Winrate Globale</div>
          <div className="kpi-val" style={{ color: "#7ee787" }}>
            {stats.totalMatches > 0 ? `${stats.globalWr.toFixed(1)}%` : "—"}
          </div>
          <div className="prof-kpi-sub">
            {stats.totalWins}V / {stats.totalMatches}P
          </div>
        </div>

        <div className="kpi-box">
          <div className="kpi-label">Partite Totali</div>
          <div className="kpi-val">{stats.totalMatches}</div>
          <div className="prof-kpi-sub">
            {stats.personalMatches} pers. · {stats.groupMatches} gruppi
          </div>
        </div>

        <div className="kpi-box">
          <div className="kpi-label">Mazzo Preferito</div>
          <div className="kpi-val" style={{ fontSize: "1.1rem" }}>
            {stats.favDeckName}
          </div>
          <div className="prof-kpi-sub">{stats.favDeckSub}</div>
        </div>

        {isMe && (
          <div className="kpi-box">
            <div className="kpi-label">Amici</div>
            <div className="kpi-val">{friends.length}</div>
            <div className="prof-kpi-sub">
              {incomingCount > 0 ? `${incomingCount} richieste in attesa` : "Connessi"}
            </div>
          </div>
        )}
      </div>

      {/* SOTTO-SCHEDE */}
      <div className="toolbar-row" style={{ marginBottom: 16 }}>
        <div className="seg-toggle">
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "showcase" ? "active" : ""}`}
            onClick={() => setActiveSubTab("showcase")}
          >
            <Sparkles size={14} /> Vetrina
          </button>
          <button
            type="button"
            className={`seg-btn ${activeSubTab === "decks" ? "active" : ""}`}
            onClick={() => setActiveSubTab("decks")}
          >
            <Layers size={14} /> Mazzi Pubblici ({publicDecks.length})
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
              <Users size={14} /> Amici ({friends.length}
              {incomingCount > 0 ? ` · +${incomingCount}` : ""})
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <p style={{ color: "var(--muted)" }}>Caricamento profilo...</p>
      ) : activeSubTab === "showcase" ? (
        /* TAB 1: VETRINA CARTE PREFERITE (4 SLOT) */
        <div className="card-panel">
          <h3 style={{ marginBottom: 14 }}>Vetrina Carte Preferite</h3>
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
                          Cambia
                        </button>
                        <button
                          type="button"
                          className="qty-btn"
                          title="Rimuovi dalla vetrina"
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
                    <span style={{ color: "var(--muted)", fontSize: "0.84rem" }}>Slot vuoto</span>
                    {isMe && (
                      <button
                        type="button"
                        className="btn primary btn-compact"
                        onClick={() => setFlexSlotToEdit(idx)}
                      >
                        <Plus size={14} /> Aggiungi
                      </button>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      ) : activeSubTab === "decks" ? (
        /* TAB 2: MAZZI PUBBLICI */
        <div className="card-panel">
          <h3 style={{ marginBottom: 14 }}>
            {isMe
              ? `I Miei Mazzi Pubblici (${publicDecks.length})`
              : `Mazzi Pubblici di ${displayName} (${publicDecks.length})`}
          </h3>

          {publicDecks.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>
              {isMe
                ? "Non hai ancora reso pubblico nessun mazzo. Puoi attivarli dalla sezione Mazzi."
                : `${displayName} non ha ancora mazzi pubblici.`}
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
                        {d.matches} partite ({d.wins}W - {d.matches - d.wins}L) ·{" "}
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
        /* TAB 3: WISHLIST CON DRAG & DROP */
        <div className="card-panel">
          <div className="toolbar-row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
            <div>
              <h3>Wishlist</h3>
              {isMe && wishlist.length > 1 && (
                <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                  Trascina le righe per cambiare l&apos;ordine di priorità. Clicca su una carta per i dettagli.
                </div>
              )}
            </div>
            {isMe && (
              <button
                type="button"
                className="btn primary btn-compact"
                onClick={() => setShowAddWishlist(true)}
              >
                <Plus size={14} /> Aggiungi carta
              </button>
            )}
          </div>

          {wishlist.length === 0 ? (
            <p style={{ color: "var(--muted)" }}>
              {isMe
                ? "La tua Wishlist è vuota. Aggiungi le carte che stai cercando!"
                : `${displayName} non ha carte in Wishlist.`}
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
                      title="Trascina per riordinare"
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
                        .join(" · ") || "Qualsiasi edizione"}
                    </div>
                  </div>

                  {isMe && (
                    <button
                      type="button"
                      className="qty-btn"
                      title="Rimuovi dalla Wishlist"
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
        /* TAB 4: AMICI & RICHIESTE (SOLO SUL PROPRIO PROFILO) */
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {requests.length > 0 && (
            <div className="card-panel">
              <h3 style={{ marginBottom: 12 }}>Richieste di Amicizia ({requests.length})</h3>
              <div className="lb-list">
                {requests.map((r) => (
                  <div key={r.friendshipId} className="lb-row">
                    <AvatarCircle name={r.nickname} url={r.avatar_url} size={34} />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontWeight: 700 }}>{r.nickname}</div>
                      <div style={{ fontSize: "0.78rem", color: "var(--muted)" }}>
                        {r.isIncoming ? "Richiesta ricevuta" : "Richiesta inviata (in attesa)"}
                      </div>
                    </div>
                    <div style={{ display: "flex", gap: 6 }}>
                      {r.isIncoming && (
                        <button
                          type="button"
                          className="btn primary btn-compact"
                          onClick={() => handleAcceptRequest(r)}
                        >
                          <Check size={14} /> Accetta
                        </button>
                      )}
                      <button
                        type="button"
                        className="btn btn-compact"
                        style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.35)" }}
                        onClick={() => handleDeleteFriendship(r.friendshipId)}
                      >
                        {r.isIncoming ? "Rifiuta" : "Annulla"}
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="card-panel">
            <h3 style={{ marginBottom: 12 }}>I Miei Amici ({friends.length})</h3>
            {friends.length === 0 ? (
              <p style={{ color: "var(--muted)" }}>
                Non hai ancora amici connessi. Puoi cercarli dalla sezione Esplora.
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
                        Visita profilo
                      </button>
                      <button
                        type="button"
                        className="btn btn-compact"
                        style={{ color: "#f87171", borderColor: "rgba(248,113,113,0.35)" }}
                        onClick={() =>
                          handleDeleteFriendship(
                            f.friendshipId,
                            `Vuoi rimuovere ${f.nickname} dagli amici?`
                          )
                        }
                      >
                        Rimuovi
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* MODALI */}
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
          title="Cerca Carta per la Vetrina"
          confirmLabel="Metti in vetrina"
          onClose={() => setFlexSlotToEdit(null)}
          onSelect={(cardObj) => handleSaveShowcaseSlot(flexSlotToEdit, cardObj)}
        />
      )}

      {showAddWishlist && (
        <ScryfallCardPickerModal
          title="Aggiungi Carta alla Wishlist"
          confirmLabel="Aggiungi alla Wishlist"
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
    </div>
  );
}