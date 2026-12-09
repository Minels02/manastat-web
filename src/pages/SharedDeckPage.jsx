import { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";

const CATEGORY_ORDER = [
  "Commander",
  "Creature",
  "Planeswalker",
  "Instant",
  "Sorcery",
  "Artifact",
  "Enchantment",
  "Battle",
  "Land",
  "Other",
];

function getCardCategory(card) {
  if (card.is_commander) return "Commander";
  const tl = String(card.type_line || "").toLowerCase();
  if (tl.includes("creature")) return "Creature";
  if (tl.includes("planeswalker")) return "Planeswalker";
  if (tl.includes("instant")) return "Instant";
  if (tl.includes("sorcery")) return "Sorcery";
  if (tl.includes("artifact")) return "Artifact";
  if (tl.includes("enchantment")) return "Enchantment";
  if (tl.includes("battle")) return "Battle";
  if (tl.includes("land")) return "Land";
  return "Other";
}

function buildExportText(cards) {
  const commanders = cards.filter((c) => c.is_commander);
  const mainboard = cards.filter((c) => !c.is_commander);
  const lines = [];

  if (commanders.length) {
    lines.push("Commander");
    commanders.forEach((c) => lines.push(`${c.quantity || 1} ${c.name}`));
    lines.push("");
  }

  lines.push("Deck");
  mainboard.forEach((c) => lines.push(`${c.quantity || 1} ${c.name}`));
  return lines.join("\n");
}

export default function SharedDeckPage({ deckId, session, onExitShared }) {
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

      const rawCards =
        Array.isArray(data.cards) && data.cards.length > 0
          ? data.cards
          : Array.isArray(data.deck.cards_json)
          ? data.deck.cards_json
          : [];

      setDeck(data.deck);
      setAuthor(data.author || { nickname: "Player" });
      setCards(rawCards);
      setHoveredCard(rawCards.find((c) => c.image_url) || null);
      setLoading(false);
    }
    load();
    return () => {
      active = false;
    };
  }, [deckId]);

  const grouped = useMemo(() => {
    const map = {};
    for (const c of cards) {
      const cat = getCardCategory(c);
      if (!map[cat]) map[cat] = [];
      map[cat].push(c);
    }
    for (const cat of Object.keys(map)) {
      map[cat].sort((a, b) => String(a.name || "").localeCompare(String(b.name || "")));
    }
    return CATEGORY_ORDER.filter((cat) => map[cat]?.length).map((cat) => ({
      category: cat,
      items: map[cat],
      count: map[cat].reduce((sum, c) => sum + (Number(c.quantity) || 1), 0),
    }));
  }, [cards]);

  const totalCards = useMemo(
    () => cards.reduce((sum, c) => sum + (Number(c.quantity) || 1), 0),
    [cards]
  );

  const totalEur = useMemo(
    () =>
      cards.reduce((sum, c) => {
        const qty = Number(c.quantity) || 1;
        const unit = c.foil
          ? Number(c.price_eur_foil ?? c.price_eur ?? 0)
          : Number(c.price_eur ?? 0);
        return sum + qty * (Number.isFinite(unit) ? unit : 0);
      }, 0),
    [cards]
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(buildExportText(cards));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      alert("Could not copy to clipboard.");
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
        <p style={{ color: "var(--muted)" }}>Loading shared deck...</p>
      </div>
    );
  }

  if (error || !deck) {
    return (
      <div className="login-wrap" style={{ flexDirection: "column", gap: 14 }}>
        <div className="card-panel" style={{ maxWidth: 440, textAlign: "center" }}>
          <h2 style={{ marginBottom: 8 }}>Deck unavailable</h2>
          <p style={{ color: "var(--muted)", marginBottom: 16 }}>{error}</p>
          <button className="btn-primary" onClick={onExitShared}>
            {session ? "Back to LotusStat" : "Sign in to LotusStat"}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={{ maxWidth: 1180, margin: "0 auto", padding: "20px 16px 48px" }}>
      {/* Top bar */}
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 16,
          gap: 12,
          flexWrap: "wrap",
        }}
      >
        <strong style={{ fontSize: "1.15rem", letterSpacing: 0.4 }}>LotusStat</strong>
        <button className="btn-primary" onClick={onExitShared}>
          {session ? "Open My App" : "Sign In / Create Account"}
        </button>
      </div>

      {/* Hero Banner */}
      <div
        className="card-panel"
        style={{
          position: "relative",
          overflow: "hidden",
          marginBottom: 20,
          backgroundImage: deck.bg_image_url
            ? `linear-gradient(90deg, rgba(16,20,28,0.95) 35%, rgba(16,20,28,0.65) 100%), url("${deck.bg_image_url}")`
            : undefined,
          backgroundSize: "cover",
          backgroundPosition: `center ${Math.round((deck.bg_offset_y ?? 0.5) * 100)}%`,
        }}
      >
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "flex-end",
            flexWrap: "wrap",
            gap: 16,
          }}
        >
          <div>
            <div style={{ color: "var(--muted)", fontSize: "0.85rem", marginBottom: 4 }}>
              {deck.type || "Deck"} · by <strong>{author?.nickname || "Player"}</strong>
            </div>
            <h1 style={{ margin: "0 0 6px", fontSize: "1.8rem" }}>{deck.name}</h1>
            <div style={{ color: "var(--muted)", fontSize: "0.9rem" }}>
              {totalCards} cards{totalEur > 0 ? ` · ~€${totalEur.toFixed(2)}` : ""}
            </div>
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn-primary" onClick={handleCopy}>
              {copied ? "Copied!" : "Copy List"}
            </button>
            <button className="btn-secondary" onClick={handleDownloadTxt}>
              Download .TXT
            </button>
          </div>
        </div>
      </div>

      {/* Decklist + Preview */}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "minmax(0, 1fr) 260px",
          gap: 20,
          alignItems: "start",
        }}
      >
        <div
          style={{
            display: "grid",
            gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))",
            gap: 16,
          }}
        >
          {grouped.map((group) => (
            <div key={group.category} className="card-panel" style={{ padding: 14 }}>
              <h3 style={{ margin: "0 0 10px", fontSize: "0.95rem", color: "var(--muted)" }}>
                {group.category} ({group.count})
              </h3>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {group.items.map((card, idx) => (
                  <div
                    key={`${card.id || card.name}-${idx}`}
                    onMouseEnter={() => card.image_url && setHoveredCard(card)}
                    style={{
                      display: "flex",
                      justifyContent: "space-between",
                      alignItems: "center",
                      gap: 8,
                      padding: "4px 6px",
                      borderRadius: 6,
                      cursor: "default",
                      fontSize: "0.9rem",
                    }}
                  >
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      <strong style={{ marginRight: 6, color: "var(--muted)" }}>
                        {card.quantity || 1}x
                      </strong>
                      {card.name}
                    </span>
                    {card.mana_cost ? (
                      <span style={{ color: "var(--muted)", fontSize: "0.8rem", flexShrink: 0 }}>
                        {card.mana_cost}
                      </span>
                    ) : null}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>

        {/* Sticky Card Preview */}
        <div style={{ position: "sticky", top: 20 }}>
          {hoveredCard?.image_url ? (
            <img
              src={hoveredCard.image_url}
              alt={hoveredCard.name}
              style={{
                width: "100%",
                borderRadius: 12,
                boxShadow: "0 10px 30px rgba(0,0,0,0.45)",
              }}
            />
          ) : (
            <div className="card-panel" style={{ textAlign: "center", color: "var(--muted)" }}>
              Hover a card to preview
            </div>
          )}
        </div>
      </div>
    </div>
  );
}