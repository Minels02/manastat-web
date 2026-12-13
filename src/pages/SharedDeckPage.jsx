import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const CATEGORY_ORDER = [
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

function getCardCategory(card) {
  if (card.is_commander) return "Commander";
  const tl = String(card.type_line || "").toLowerCase();
  if (tl.includes("creature")) return "Creatures";
  if (tl.includes("planeswalker")) return "Planeswalkers";
  if (tl.includes("battle")) return "Battles";
  if (tl.includes("instant")) return "Instants";
  if (tl.includes("sorcery")) return "Sorceries";
  if (tl.includes("enchantment")) return "Enchantments";
  if (tl.includes("artifact")) return "Artifacts";
  if (tl.includes("land")) return "Lands";
  return "Other";
}

function toNormalImage(url) {
  if (!url) return "";
  return url.includes("/art_crop/") ? url.replace("/art_crop/", "/normal/") : url;
}

function extractCommanderColorIdentity(cards) {
  if (!Array.isArray(cards) || cards.length === 0) return [];
  const commanders = cards.filter((c) => c && c.is_commander);
  if (commanders.length === 0) return [];

  const order = ["W", "U", "B", "R", "G"];
  const found = new Set();

  for (const cmd of commanders) {
    if (Array.isArray(cmd.color_identity) && cmd.color_identity.length > 0) {
      for (const col of cmd.color_identity) {
        const u = String(col || "").toUpperCase();
        if (order.includes(u)) found.add(u);
      }
    } else {
      const txt = `${cmd.mana_cost || ""} ${cmd.oracle_text || ""}`;
      const tokens = txt.match(/\{([^}]+)\}/g) || [];
      for (const t of tokens) {
        for (const ch of t.slice(1, -1).toUpperCase()) {
          if (order.includes(ch)) found.add(ch);
        }
      }
    }
  }

  const ordered = order.filter((c) => found.has(c));
  return ordered.length > 0 ? ordered : ["C"];
}

function ManaSymbols({ cost, size = 15 }) {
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

function ColorIdentityPips({ colors, size = 20 }) {
  if (!Array.isArray(colors) || colors.length === 0) return null;
  return (
    <span className="ms-ci-pips">
      {colors.map((sym) => (
        <img
          key={sym}
          src={`https://svgs.scryfall.io/card-symbols/${encodeURIComponent(sym)}.svg`}
          alt={sym}
          width={size}
          height={size}
          className="ms-mana-svg"
          loading="lazy"
        />
      ))}
    </span>
  );
}

function buildExportText(cards) {
  const commanders = cards.filter((c) => c.is_commander);
  const mainboard = cards.filter((c) => !c.is_commander);
  const lines = [];

  if (commanders.length) {
    lines.push("Commander");
    commanders.forEach((c) => lines.push(`${c.quantity || 1} ${c.name}`));
    lines.push("");
    lines.push("Deck");
  }

  mainboard.forEach((c) => lines.push(`${c.quantity || 1} ${c.name}`));
  return lines.join("\n").trim();
}

export default function SharedDeckPage({ deckId, session, onExitShared, onGoHome }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [deck, setDeck] = useState(null);
  const [author, setAuthor] = useState(null);
  const [cards, setCards] = useState([]);
  const [hoveredCard, setHoveredCard] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError("");
      const { data, error: rpcErr } = await supabase.rpc("get_shared_deck", {
        p_deck_id: deckId,
      });

      if (!active) return;

      if (rpcErr || !data || !data.deck) {
        setError("Deck not found or sharing is disabled.");
        setLoading(false);
        return;
      }

      const jsonByName = new Map();
      if (Array.isArray(data.deck.cards_json)) {
        for (const jc of data.deck.cards_json) {
          if (jc?.name) jsonByName.set(jc.name.toLowerCase(), jc);
        }
      }

      let mergedCards = [];
      if (Array.isArray(data.cards) && data.cards.length > 0) {
        mergedCards = data.cards.map((c) => {
          const extra = jsonByName.get(String(c.name || "").toLowerCase()) || {};
          return {
            ...extra,
            ...c,
            foil: Boolean(extra.foil),
            is_proxy: Boolean(extra.is_proxy),
            price_eur: typeof extra.price_eur === "number" ? extra.price_eur : null,
          };
        });
      } else if (Array.isArray(data.deck.cards_json)) {
        mergedCards = data.deck.cards_json;
      }

      setDeck(data.deck);
      setAuthor(data.author || { nickname: "Player" });
      setCards(mergedCards);
      setHoveredCard(
        mergedCards.find((c) => c.is_commander) ||
          mergedCards.find((c) => c.card_image_url || c.image_url) ||
          null
      );
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [deckId]);

  const commanderCi = useMemo(() => extractCommanderColorIdentity(cards), [cards]);

  const grouped = useMemo(() => {
    const map = {};
    for (const c of cards) {
      const cat = getCardCategory(c);
      if (!map[cat]) map[cat] = [];
      map[cat].push(c);
    }
    for (const cat of Object.keys(map)) {
      map[cat].sort((a, b) => String(a.name || "").localeCompare(String(b.name || ""), "en"));
    }
    return CATEGORY_ORDER.filter((cat) => map[cat]?.length).map((cat) => ({
      category: cat,
      items: map[cat],
      count: map[cat].reduce((sum, c) => sum + Math.max(1, Number(c.quantity || 1)), 0),
    }));
  }, [cards]);

  const totalCards = useMemo(
    () => cards.reduce((sum, c) => sum + Math.max(1, Number(c.quantity || 1)), 0),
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

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildExportText(cards));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      window.prompt("Copy decklist:", buildExportText(cards));
    }
  };

  const handleDownloadTxt = () => {
    const blob = new Blob([buildExportText(cards)], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${(deck?.name || "deck").replace(/[^\w\-]+/g, "_")}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (loading) {
    return (
      <div className="login-wrap">
        <p className="ms-muted">Loading shared deck...</p>
      </div>
    );
  }

  if (error || !deck) {
    return (
      <div className="login-wrap" style={{ flexDirection: "column", gap: 14 }}>
        <div className="ms-panel" style={{ maxWidth: 440, textAlign: "center" }}>
          <h2 style={{ marginBottom: 8 }}>Deck unavailable</h2>
          <p className="ms-muted" style={{ marginBottom: 16 }}>
            {error}
          </p>
          <button type="button" className="ms-btn-primary" onClick={onExitShared}>
            {session ? "Back to LotusStat" : "Sign in to LotusStat"}
          </button>
        </div>
      </div>
    );
  }

  const hoverImg = toNormalImage(hoveredCard?.card_image_url || hoveredCard?.image_url || "");

  return (
    <div style={{ width: "100%", padding: "18px 28px 48px", boxSizing: "border-box" }}>
      {/* Topbar con Logo LotusStat */}
      <div className="ms-detail-topbar" style={{ marginBottom: 18 }}>
        <div
          onClick={onGoHome || onExitShared}
          style={{ display: "flex", alignItems: "center", gap: 10, cursor: "pointer" }}
        >
          <img
            src="/icon.png"
            alt="LotusStat"
            style={{
              width: 40,
              height: 40,
              borderRadius: 10,
              objectFit: "cover",
              display: "block",
            }}
          />
          <span
            style={{
              fontSize: "1.25rem",
              fontWeight: 700,
              color: "#f8fafc",
              letterSpacing: "0.01em",
              lineHeight: 1,
            }}
          >
            LotusStat
          </span>
        </div>

        <button type="button" className="ms-btn-primary" onClick={onExitShared}>
          {session ? "Open My App" : "Sign In / Create Account"}
        </button>
      </div>

      {/* Hero Banner */}
      <section className="ms-detail-hero">
        {deck.bg_image_url && (
          <img
            src={deck.bg_image_url}
            alt=""
            className="ms-detail-hero-bg"
            style={{
              objectPosition: `center ${Math.round((deck.bg_offset_y ?? 0.5) * 100)}%`,
            }}
          />
        )}
        <div className="ms-detail-hero-gradient" />
        <div
          className="ms-detail-hero-content"
          style={{
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "flex-end",
            flexWrap: "wrap",
            gap: 16,
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div className="ms-deck-title-with-ci" style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <h1>{deck.name}</h1>
              <ColorIdentityPips colors={commanderCi} size={22} />
            </div>
            <div className="ms-detail-hero-meta">
              <span className="ms-format-badge">{deck.type || "Deck"}</span>
              <span className="ms-count-pill">{totalCards} cards</span>
              {totalEur > 0 && <span className="ms-price-pill">€ {totalEur.toFixed(2)}</span>}
              <span className="ms-muted">
                by <strong style={{ color: "#e2e8f0" }}>{author?.nickname || "Player"}</strong>
              </span>
            </div>
          </div>

          <div className="ms-header-actions">
            <button type="button" className="ms-btn-primary" onClick={handleCopy}>
              {copied ? "Copied!" : "Copy List"}
            </button>
            <button type="button" className="ms-btn-ghost" onClick={handleDownloadTxt}>
              Download .TXT
            </button>
          </div>
        </div>
      </section>

      {/* Decklist Masonry + Sidebar Preview Completa */}
      <div className="ms-cards-tab-layout" style={{ gridTemplateColumns: "minmax(0, 1fr) 290px" }}>
        <div
          className="ms-decklist-masonry"
          style={{ columnCount: 3, columnGap: 16 }}
        >
          {grouped.map((group) => (
            <div key={group.category} className="ms-panel ms-cat-card">
              <div className="ms-cat-header">
                <h4>{group.category}</h4>
                <span className="ms-count-pill">{group.count}</span>
              </div>

              <div className="ms-cat-list">
                {group.items.map((card, idx) => {
                  const qty = Math.max(1, Number(card.quantity || 1));
                  const rowPrice =
                    !card.is_proxy && typeof card.price_eur === "number"
                      ? card.price_eur * qty
                      : null;

                  return (
                    <div
                      key={`${card.id || card.name}-${idx}`}
                      className="ms-deck-card-row"
                      onMouseEnter={() => setHoveredCard(card)}
                      onClick={() => setHoveredCard(card)}
                    >
                      <span className="ms-deck-card-name-txt">
                        {qty > 1 ? <strong className="ms-qty-prefix">{qty}x </strong> : null}
                        {card.name}
                        {card.is_proxy && <span className="ms-proxy-pill">PROXY</span>}
                      </span>

                      <div className="ms-card-row-right">
                        <ManaSymbols cost={card.mana_cost} size={15} />
                        {rowPrice !== null && (
                          <span className="ms-card-row-price">€ {rowPrice.toFixed(2)}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Sticky Card Preview con tutte le info */}
        <aside className="ms-card-hover-sidebar">
          <div className="ms-panel ms-hover-box">
            <div className="ms-section-mini-label">Card Preview</div>
            {hoveredCard ? (
              <>
                {hoverImg ? (
                  <img
                    src={hoverImg}
                    alt={hoveredCard.name}
                    className="ms-hover-card-img"
                  />
                ) : (
                  <div className="ms-hover-placeholder">{hoveredCard.name}</div>
                )}

                <div className="ms-hover-card-meta" style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 6 }}>
                  <div
                    className="ms-hover-meta-head"
                    style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}
                  >
                    <strong>{hoveredCard.name}</strong>
                    <ManaSymbols cost={hoveredCard.mana_cost} size={14} />
                  </div>

                  {hoveredCard.type_line && (
                    <div className="ms-hover-type ms-muted" style={{ fontSize: "0.82rem" }}>
                      {hoveredCard.type_line}
                    </div>
                  )}

                  <div
                    className="ms-hover-price-row"
                    style={{ display: "flex", justifyContent: "space-between", fontSize: "0.85rem" }}
                  >
                    <span className="ms-muted">Price:</span>
                    <strong className="ms-price-green">
                      {hoveredCard.is_proxy
                        ? "Proxy"
                        : typeof hoveredCard.price_eur === "number"
                        ? `€ ${hoveredCard.price_eur.toFixed(2)}`
                        : "N/A"}
                    </strong>
                  </div>

                  {hoveredCard.oracle_text && (
                    <p
                      className="ms-hover-oracle"
                      style={{
                        margin: "4px 0 0",
                        fontSize: "0.82rem",
                        lineHeight: 1.45,
                        color: "#cbd5e1",
                        whiteSpace: "pre-wrap",
                      }}
                    >
                      {hoveredCard.oracle_text}
                    </p>
                  )}
                </div>
              </>
            ) : (
              <div className="ms-hover-placeholder">
                Hover over a card in the list to preview it here.
              </div>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}