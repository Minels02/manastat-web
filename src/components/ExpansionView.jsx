import { useEffect, useMemo, useState } from "react";
import { ArrowLeft } from "lucide-react";
import CardDetailModal from "./CardDetailModal";
const BOOSTER_LABELS = {
  collector_only: { text: "COLLECTOR", color: "#c084fc" },
  play_only: { text: "PLAY", color: "#7c93b8" },
  both: { text: "PLAY", color: "#7c93b8" },
  other: { text: "PROMO", color: "#8a92a6" },
};

function parseCnSort(cn) {
  const s = String(cn || "").trim();
  const m = s.match(/^(\d+)/);
  return [m ? parseInt(m[1], 10) : 999999, s.toLowerCase()];
}

async function fetchMtgjsonBoosterMap(setCode) {
  try {
    const resp = await fetch(`https://mtgjson.com/api/v5/${setCode.toUpperCase()}.json`);
    if (!resp.ok) return null;
    const payload = await resp.json();
    const data = payload?.data || {};
    const booster = data.booster || {};
    const cards = data.cards || [];
    if (!Object.keys(booster).length || !cards.length) return null;

    const uuidToSid = new Map();
    for (const c of cards) {
      const uid = String(c?.uuid || "").trim();
      const sid = String(c?.identifiers?.scryfallId || "").trim().toLowerCase();
      if (uid && sid) uuidToSid.set(uid, sid);
    }

    const collectSids = (keys) => {
      const out = new Set();
      for (const k of keys) {
        const sheets = booster[k]?.sheets || {};
        for (const sheet of Object.values(sheets)) {
          for (const uid of Object.keys(sheet?.cards || {})) {
            const sid = uuidToSid.get(uid);
            if (sid) out.add(sid);
          }
        }
      }
      return out;
    };

    const allKeys = Object.keys(booster);
    const playKeys = allKeys.filter((k) => {
      const low = k.toLowerCase();
      return (
        ["play", "draft", "set", "default"].includes(low) ||
        low.startsWith("play-") ||
        low.startsWith("draft-") ||
        low.startsWith("set-")
      );
    });
    const collectorKeys = allKeys.filter((k) => {
      const low = k.toLowerCase();
      return low.includes("collector") && !low.includes("sample");
    });

    if (!playKeys.length && !collectorKeys.length) return null;
    return {
      playSids: collectSids(playKeys),
      collectorSids: collectSids(collectorKeys),
    };
  } catch {
    return null;
  }
}

export default function ExpansionView({ setCode, setName, ownedItems, onBack }) {
  const [cards, setCards] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [boosterFilter, setBoosterFilter] = useState("all");
  const [selectedCard, setSelectedCard] = useState(null);

  const ownedById = useMemo(() => {
    const map = new Map();
    for (const it of ownedItems) {
      if (String(it.set_code || "").toUpperCase() !== setCode.toUpperCase()) continue;
      const sid = String(it.scryfall_id || "").toLowerCase();
      const cn = String(it.collector_number || "").toLowerCase();
      const qty = Math.max(1, Number(it.quantity || 1));
      if (sid) {
        const prev = map.get(sid) || { qty: 0, foil: false };
        map.set(sid, { qty: prev.qty + qty, foil: prev.foil || Boolean(it.foil) });
      }
      if (cn) {
        const key = `cn:${cn}`;
        const prev = map.get(key) || { qty: 0, foil: false };
        map.set(key, { qty: prev.qty + qty, foil: prev.foil || Boolean(it.foil) });
      }
    }
    return map;
  }, [ownedItems, setCode]);

  useEffect(() => {
    let cancelled = false;
    async function loadSet() {
      setLoading(true);
      setError("");
      const cacheKey = `manastat_set_v2_${setCode.toLowerCase()}`;
      try {
        const cached = localStorage.getItem(cacheKey);
        if (cached) {
          const parsed = JSON.parse(cached);
          if (Array.isArray(parsed) && parsed.length) {
            setCards(parsed);
            setLoading(false);
            return;
          }
        }
      } catch {
        // ignora errori di cache
      }

      try {
        let url = `https://api.scryfall.com/cards/search?q=${encodeURIComponent(`e:${setCode.toLowerCase()}`)}&order=set&unique=prints`;
        const all = [];
        while (url && !cancelled) {
          const resp = await fetch(url);
          if (!resp.ok) throw new Error(`Scryfall HTTP ${resp.status}`);
          const json = await resp.json();
          for (const c of json.data || []) {
            const img = c.image_uris?.normal || c.card_faces?.[0]?.image_uris?.normal || "";
            all.push({
              id: String(c.id || "").toLowerCase(),
              name: c.name || "",
              cn: String(c.collector_number || ""),
              img,
              _b: Boolean(c.booster),
            });
          }
          url = json.has_more && json.next_page ? json.next_page : "";
        }
        if (cancelled) return;

        const bMap = await fetchMtgjsonBoosterMap(setCode);
        const enriched = all.map((c) => {
          let bt = c._b ? "play_only" : "other";
          if (bMap) {
            const inPlay = bMap.playSids.has(c.id);
            const inColl = bMap.collectorSids.has(c.id);
            if (inPlay && inColl) bt = "both";
            else if (inPlay) bt = "play_only";
            else if (inColl) bt = "collector_only";
            else bt = "other";
          }
          return { id: c.id, name: c.name, cn: c.cn, img: c.img, bt };
        });

        enriched.sort((a, b) => {
          const [na, sa] = parseCnSort(a.cn);
          const [nb, sb] = parseCnSort(b.cn);
          if (na !== nb) return na - nb;
          return sa.localeCompare(sb);
        });

        try {
          localStorage.setItem(cacheKey, JSON.stringify(enriched));
        } catch {
          // ignora quota piena
        }
        if (!cancelled) {
          setCards(enriched);
          setLoading(false);
        }
      } catch (err) {
        if (!cancelled) {
          setError(`Errore caricamento espansione: ${err.message}`);
          setLoading(false);
        }
      }
    }
    loadSet();
    return () => { cancelled = true; };
  }, [setCode]);

  const getOwned = (c) => ownedById.get(c.id) || ownedById.get(`cn:${c.cn.toLowerCase()}`) || null;

  const matchesBooster = (c) => {
    if (boosterFilter === "all") return true;
    if (boosterFilter === "in_play") return c.bt === "both" || c.bt === "play_only";
    return c.bt === boosterFilter;
  };

  const stats = useMemo(() => {
    const pool = cards.filter(matchesBooster);
    const owned = pool.filter((c) => Boolean(getOwned(c))).length;
    const pct = pool.length ? ((owned / pool.length) * 100).toFixed(1) : "0.0";
    return { owned, total: pool.length, pct };
  }, [cards, boosterFilter, ownedById]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return cards.filter((c) => {
      if (!matchesBooster(c)) return false;
      if (q && !c.name.toLowerCase().includes(q) && !c.cn.toLowerCase().includes(q)) return false;
      const isOwned = Boolean(getOwned(c));
      if (statusFilter === "owned" && !isOwned) return false;
      if (statusFilter === "missing" && isOwned) return false;
      return true;
    });
  }, [cards, query, statusFilter, boosterFilter, ownedById]);

  return (
    <div>
      <div className="toolbar-row" style={{ justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
          <button type="button" className="btn" onClick={onBack}>
            <ArrowLeft size={16} /> Collezione
          </button>
          <div>
            <h2 style={{ fontSize: "1.3rem" }}>{setName} ({setCode})</h2>
            <p style={{ color: "var(--muted)", fontSize: "0.85rem" }}>
              Completamento: <strong>{stats.owned} / {stats.total} ({stats.pct}%)</strong>
            </p>
          </div>
        </div>
      </div>

      <div className="toolbar-row">
        <input
          className="input"
          placeholder="Filtra per nome o numero..."
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select className="select-input" value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">Tutte le carte</option>
          <option value="owned">Solo possedute</option>
          <option value="missing">Solo mancanti</option>
        </select>
        <select className="select-input" value={boosterFilter} onChange={(e) => setBoosterFilter(e.target.value)}>
          <option value="all">Tutte le bustine</option>
          <option value="in_play">Play Booster</option>
          <option value="collector_only">Solo Collector Booster</option>
          <option value="other">Promo / Altri prodotti</option>
        </select>
      </div>

      {loading && <p style={{ color: "var(--muted)" }}>Caricamento carte e dati bustine da Scryfall + MTGJSON...</p>}
      {error && <p className="status-msg err">{error}</p>}

      {!loading && !error && (
        <div className="cards-grid-7">
          {filtered.map((c) => {
            const owned = getOwned(c);
            const tag = BOOSTER_LABELS[c.bt];
            return (
              <div
                className="mtg-tile"
                key={c.id}
                style={{ cursor: "pointer" }}
                onClick={() =>
                  setSelectedCard({
                    scryfall_id: c.id,
                    name: c.name,
                    set_code: setCode,
                    set_name: setName,
                    collector_number: c.cn,
                    card_image_url: c.img,
                    foil: Boolean(owned?.foil),
                  })
                }
              >
                <div className={`mtg-art-wrap ${owned ? "" : "missing"}`}>
                  {c.img && <img src={c.img} alt={c.name} loading="lazy" />}
                  {owned?.foil && <span className="foil-badge">FOIL</span>}
                  {tag && (
                    <span className="booster-badge" style={{ color: tag.color }}>
                      {tag.text}
                    </span>
                  )}
                </div>
                <div className="tile-name" title={c.name}>{c.name}
                </div>
                <div className="tile-meta">
                  <span style={{ color: "var(--muted)" }}>#{c.cn}</span>
                  <span style={{ fontWeight: 700, color: owned ? "#7ee787" : "var(--muted)" }}>
                    {owned ? `${owned.qty}x` : "Mancante"}
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    {selectedCard && (
        <CardDetailModal card={selectedCard} onClose={() => setSelectedCard(null)} />
      )}
    </div>
  );
}