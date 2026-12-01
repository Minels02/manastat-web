import React, { useState, useEffect, useMemo } from 'react';
import { supabase } from '../lib/supabase';

const FORMATS = [
  'Commander',
  'Brawl',
  'Standard',
  'Modern',
  'Pioneer',
  'Pauper',
  'Legacy',
  'Vintage',
  'Limited',
  'Altro',
];

const CATEGORY_ORDER = [
  'Comandante',
  'Creature',
  'Planeswalker',
  'Artefatti',
  'Incantesimi',
  'Istantanee',
  'Stregonerie',
  'Battaglie',
  'Terre',
  'Altro',
];

const RECENT_PROFILES_KEY = 'manastat_web_recent_profiles_v1';
const RECENT_DECKS_KEY = 'manastat_web_recent_decks_v1';

function loadRecents(key) {
  try {
    const arr = JSON.parse(localStorage.getItem(key) || '[]');
    return Array.isArray(arr) ? arr : [];
  } catch {
    return [];
  }
}

function saveRecent(key, item, max = 10) {
  if (!item?.id) return;
  const list = loadRecents(key).filter((x) => String(x.id) !== String(item.id));
  list.unshift(item);
  try {
    localStorage.setItem(key, JSON.stringify(list.slice(0, max)));
  } catch {
    // ignora errori quota
  }
}

function getCardCategory(card) {
  if (card.is_commander) return 'Comandante';
  const tl = String(card.type_line || '').toLowerCase();
  if (tl.includes('creature')) return 'Creature';
  if (tl.includes('planeswalker')) return 'Planeswalker';
  if (tl.includes('battle')) return 'Battaglie';
  if (tl.includes('instant')) return 'Istantanee';
  if (tl.includes('sorcery')) return 'Stregonerie';
  if (tl.includes('enchantment')) return 'Incantesimi';
  if (tl.includes('artifact')) return 'Artefatti';
  if (tl.includes('land')) return 'Terre';
  return 'Altro';
}

function toNormalImage(url) {
  if (!url) return '';
  return url.includes('/art_crop/') ? url.replace('/art_crop/', '/normal/') : url;
}

function extractCommanderColorIdentity(cards) {
  if (!Array.isArray(cards) || cards.length === 0) return [];
  const commanders = cards.filter((c) => c && c.is_commander);
  if (commanders.length === 0) return [];

  const order = ['W', 'U', 'B', 'R', 'G'];
  const found = new Set();

  for (const cmd of commanders) {
    if (Array.isArray(cmd.color_identity) && cmd.color_identity.length > 0) {
      for (const col of cmd.color_identity) {
        const u = String(col || '').toUpperCase();
        if (order.includes(u)) found.add(u);
      }
    } else {
      const txt = `${cmd.mana_cost || ''} ${cmd.oracle_text || ''}`;
      const tokens = txt.match(/\{([^}]+)\}/g) || [];
      for (const t of tokens) {
        for (const ch of t.slice(1, -1).toUpperCase()) {
          if (order.includes(ch)) found.add(ch);
        }
      }
    }
  }

  const ordered = order.filter((c) => found.has(c));
  return ordered.length > 0 ? ordered : ['C'];
}

function getCommanderNames(deck) {
  if (!Array.isArray(deck?.cards_json)) return [];
  return deck.cards_json
    .filter((c) => c && c.is_commander && c.name)
    .map((c) => String(c.name));
}

function formatDecklistText(cards) {
  const commanders = cards.filter((c) => c.is_commander);
  const others = cards.filter((c) => !c.is_commander);
  const lines = [];
  if (commanders.length > 0) {
    lines.push('Commander');
    for (const c of commanders) {
      lines.push(`${Math.max(1, Number(c.quantity || 1))} ${c.name}`);
    }
    lines.push('');
    lines.push('Deck');
  }
  for (const c of others) {
    lines.push(`${Math.max(1, Number(c.quantity || 1))} ${c.name}`);
  }
  return lines.join('\n').trim();
}

function ManaSymbols({ cost, size = 15 }) {
  if (!cost) return null;
  const parts = String(cost).split('//');
  return (
    <span className="ms-mana-icons">
      {parts.map((part, pIdx) => {
        const tokens = part.match(/\{[^}]+\}/g) || [];
        return (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <span className="ms-mana-sep">//</span>}
            {tokens.map((tok, i) => {
              const sym = tok.slice(1, -1).replace(/\//g, '').toUpperCase();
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

function ColorIdentityPips({ colors, size = 16 }) {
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

function PlayerAvatar({ url, name, size = 44 }) {
  const initial = String(name || '?').trim().charAt(0).toUpperCase() || '?';
  if (url) {
    return (
      <img
        src={url}
        alt={name}
        className="grp-avatar"
        style={{ width: size, height: size }}
      />
    );
  }
  return (
    <div
      className="grp-avatar fallback"
      style={{ width: size, height: size, fontSize: Math.round(size * 0.42) }}
    >
      {initial}
    </div>
  );
}

/* ===== MODALE DETTAGLIO CARTA (SOLA LETTURA PER VETRINA / WISHLIST) ===== */
function ReadonlyCardModal({ item, onClose }) {
  const [scCard, setScCard] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    async function loadPrint() {
      setLoading(true);
      try {
        let found = null;

        // 1. Prova da scryfall_id esplicito o estratto dall'URL immagine Scryfall
        const rawImg = String(item.card_image_url || item.image_url || '');
        const uuidMatch = rawImg.match(
          /([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i
        );
        const exactId = item.scryfall_id || (uuidMatch ? uuidMatch[1] : '');

        if (exactId) {
          const res = await fetch(
            `https://api.scryfall.com/cards/${encodeURIComponent(exactId)}`
          );
          if (res.ok) found = await res.json();
        }

        // 2. Prova con set_code / set + collector_number
        const setCode = String(item.set_code || item.set || '').trim().toLowerCase();
        const colNum = String(item.collector_number || '').trim();
        if (!found && setCode && colNum) {
          const res = await fetch(
            `https://api.scryfall.com/cards/${encodeURIComponent(setCode)}/${encodeURIComponent(colNum)}`
          );
          if (res.ok) found = await res.json();
        }

        // 3. Prova cercando tra tutte le ristampe usando set_name e/o collector_number
        const targetSetName = String(item.set_name || '').trim().toLowerCase();
        if (!found && item.name && (targetSetName || colNum)) {
          const res = await fetch(
            `https://api.scryfall.com/cards/search?q=${encodeURIComponent(
              `!"${item.name}"`
            )}&unique=prints`
          );
          if (res.ok) {
            const json = await res.json();
            const prints = json.data || [];
            found =
              prints.find(
                (p) =>
                  (!targetSetName || String(p.set_name || '').toLowerCase() === targetSetName) &&
                  (!colNum || String(p.collector_number || '').toLowerCase() === colNum.toLowerCase())
              ) ||
              prints.find(
                (p) => targetSetName && String(p.set_name || '').toLowerCase() === targetSetName
              ) ||
              prints.find(
                (p) => colNum && String(p.collector_number || '').toLowerCase() === colNum.toLowerCase()
              ) ||
              prints[0] ||
              null;
          }
        }

        // 4. Ultimo fallback: nome esatto
        if (!found && item.name) {
          const setPart = setCode ? `&set=${encodeURIComponent(setCode)}` : '';
          const res = await fetch(
            `https://api.scryfall.com/cards/named?exact=${encodeURIComponent(item.name)}${setPart}`
          );
          if (res.ok) found = await res.json();
        }

        if (!cancelled && found) setScCard(found);
      } catch {
        // ignora
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadPrint();
    return () => {
      cancelled = true;
    };
  }, [item]);

  const img = toNormalImage(
    scCard?.image_uris?.normal ||
      scCard?.card_faces?.[0]?.image_uris?.normal ||
      item.card_image_url ||
      item.image_url ||
      ''
  );
  const isFoil = Boolean(item.foil);
  const oracle =
    scCard?.oracle_text ||
    (scCard?.card_faces || [])
      .map((f) => f.oracle_text)
      .filter(Boolean)
      .join('\n---\n') ||
    item.oracle_text ||
    '';

  return (
    <div className="ms-modal-backdrop" onClick={onClose}>
      <div className="ms-modal ms-card-detail-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ms-modal-header">
          <div>
            <div className="ms-card-modal-title-row">
              <h3>{scCard?.name || item.name}</h3>
              <ManaSymbols cost={scCard?.mana_cost || item.mana_cost} size={17} />
            </div>
            <p className="ms-muted">
              {scCard?.type_line || item.type_line || ''}
              {scCard?.set_name
                ? ` • ${scCard.set_name} (${(scCard.set || '').toUpperCase()} #${scCard.collector_number})`
                : item.set_name
                ? ` • ${item.set_name}`
                : ''}
            </p>
          </div>
          <button type="button" className="ms-icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="ms-card-detail-body">
          <div className="ms-card-detail-left">
            <div className={`ms-card-detail-img-wrap ${isFoil ? 'foil-sheen' : ''}`}>
              {img ? (
                <img src={img} alt={item.name} className="ms-card-detail-img" />
              ) : (
                <div className="ms-hover-placeholder">Nessuna immagine</div>
              )}
              {isFoil && <span className="foil-badge">FOIL</span>}
            </div>
          </div>

          <div className="ms-card-detail-info">
            {loading ? (
              <p className="ms-muted">Caricamento dettagli da Scryfall...</p>
            ) : (
              <>
                <div className="detail-prices">
                  <div className="price-chip">
                    <span>Normale</span>
                    <strong>{scCard?.prices?.eur ? `€ ${scCard.prices.eur}` : 'N/D'}</strong>
                  </div>
                  <div className="price-chip foil">
                    <span>Foil</span>
                    <strong>
                      {scCard?.prices?.eur_foil ? `€ ${scCard.prices.eur_foil}` : 'N/D'}
                    </strong>
                  </div>
                </div>
                <div className="ms-oracle-box">
                  <p className="ms-oracle-text">{oracle || 'Nessun testo Oracle disponibile.'}</p>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ===== VISTA MAZZO PUBBLICO (SOLA LETTURA) ===== */
function PublicDeckView({ deck, ownerProfile, onBack, onOpenOwner }) {
  const [cards, setCards] = useState([]);
  const [stats, setStats] = useState({ matches: 0, wins: 0 });
  const [loading, setLoading] = useState(true);
  const [hoverCard, setHoverCard] = useState(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let cancelled = false;
    async function loadDeckDetails() {
      setLoading(true);
      try {
        const [{ data: cardsData }, { data: histData }] = await Promise.all([
          supabase
            .from('deck_cards')
            .select(
              'id, name, type_line, oracle_text, mana_cost, image_url, quantity, is_commander, scryfall_id'
            )
            .eq('deck_id', deck.id),
          supabase.from('deck_history').select('match, win').eq('deck_id', deck.id),
        ]);

        if (cancelled) return;

        const jsonByName = new Map();
        if (Array.isArray(deck.cards_json)) {
          for (const jc of deck.cards_json) {
            if (jc?.name) jsonByName.set(jc.name.toLowerCase(), jc);
          }
        }

        let merged = [];
        if (cardsData && cardsData.length > 0) {
          merged = cardsData.map((c) => {
            const extra = jsonByName.get(String(c.name || '').toLowerCase()) || {};
            return { ...extra, ...c };
          });
        } else if (Array.isArray(deck.cards_json)) {
          merged = deck.cards_json;
        }
        setCards(merged);

        let m = 0;
        let w = 0;
        for (const r of histData || []) {
          const rm = Math.max(0, Number(r.match || 0));
          const rw = Math.max(0, Math.min(Number(r.win || 0), rm));
          m += rm;
          w += rw;
        }
        setStats({ matches: m, wins: w });
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    loadDeckDetails();
    return () => {
      cancelled = true;
    };
  }, [deck]);

  const commanderCi = useMemo(() => extractCommanderColorIdentity(cards), [cards]);

  const { totalCards, groupedCards } = useMemo(() => {
    let total = 0;
    const groups = new Map();
    for (const c of cards) {
      const qty = Math.max(1, Number(c.quantity || 1));
      total += qty;
      const cat = getCardCategory(c);
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(c);
    }
    const ordered = CATEGORY_ORDER.filter((cat) => groups.has(cat)).map((cat) => {
      const list = groups
        .get(cat)
        .slice()
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'it'));
      const count = list.reduce((s, c) => s + Math.max(1, Number(c.quantity || 1)), 0);
      return { category: cat, count, list };
    });
    return { totalCards: total, groupedCards: ordered };
  }, [cards]);

  async function handleCopyList() {
    try {
      await navigator.clipboard.writeText(formatDecklistText(cards));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // ignora
    }
  }

  function handleDownloadList() {
    const content = formatDecklistText(cards);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${String(deck.name || 'mazzo').replace(/[^a-z0-9_-]+/gi, '_')}.txt`;
    a.click();
    URL.revokeObjectURL(url);
  }

  const losses = Math.max(0, stats.matches - stats.wins);
  const wr = stats.matches > 0 ? (stats.wins / stats.matches) * 100 : null;

  return (
    <div className="ms-page">
      <div className="ms-detail-topbar">
        <button type="button" className="ms-btn-ghost" onClick={onBack}>
          ← Torna indietro
        </button>
        <div className="ms-header-actions">
          {ownerProfile && (
            <button
              type="button"
              className="ms-btn-ghost"
              onClick={() => onOpenOwner(ownerProfile)}
            >
              Profilo di {ownerProfile.nickname || 'Giocatore'}
            </button>
          )}
          <button
            type="button"
            className="ms-btn-ghost"
            onClick={handleDownloadList}
            disabled={cards.length === 0}
          >
            Scarica .txt
          </button>
          <button
            type="button"
            className="ms-btn-primary"
            onClick={handleCopyList}
            disabled={cards.length === 0}
          >
            {copied ? 'Lista copiata!' : 'Copia lista'}
          </button>
        </div>
      </div>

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
        <div className="ms-detail-hero-content">
          <div className="ms-deck-title-with-ci">
            <h1>{deck.name}</h1>
            <ColorIdentityPips colors={commanderCi} size={21} />
          </div>
          <div className="ms-detail-hero-meta">
            <span className="ms-format-badge">{deck.type || 'Altro'}</span>
            <span className="ms-count-pill">{totalCards} carte</span>
            {ownerProfile?.nickname && (
              <span className="ms-muted">di {ownerProfile.nickname}</span>
            )}
            {stats.matches > 0 && (
              <span className="ms-deck-stats">
                {stats.wins}V - {losses}S{' '}
                <strong className={wr >= 50 ? 'ms-text-green' : 'ms-text-red'}>
                  ({wr.toFixed(1)}%)
                </strong>
              </span>
            )}
          </div>
        </div>
      </section>

      {loading ? (
        <div className="ms-empty-state">Caricamento lista carte...</div>
      ) : groupedCards.length === 0 ? (
        <div className="ms-empty-state">Questo mazzo non contiene ancora carte pubblicate.</div>
      ) : (
        <div className="ms-cards-tab-layout">
          <div className="ms-cards-main">
            <div className="ms-decklist-masonry">
              {groupedCards.map((sec) => (
                <div key={sec.category} className="ms-panel ms-cat-card">
                  <div className="ms-cat-header">
                    <h4>{sec.category}</h4>
                    <span className="ms-count-pill">{sec.count}</span>
                  </div>
                  <div className="ms-cat-list">
                    {sec.list.map((c, idx) => {
                      const qty = Math.max(1, Number(c.quantity || 1));
                      return (
                        <div
                          key={c.id || `${c.name}-${idx}`}
                          className="ms-deck-card-row"
                          onMouseEnter={() => setHoverCard(c)}
                        >
                          <span className="ms-deck-card-name-txt">
                            {qty > 1 ? <strong className="ms-qty-prefix">{qty}x </strong> : null}
                            {c.name}
                          </span>
                          <div className="ms-card-row-right">
                            <ManaSymbols cost={c.mana_cost} size={15} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>
          </div>

          <aside className="ms-card-hover-sidebar">
            <div className="ms-panel ms-hover-box">
              <div className="ms-section-mini-label">Anteprima carta</div>
              {hoverCard ? (
                <>
                  {toNormalImage(hoverCard.card_image_url || hoverCard.image_url) ? (
                    <img
                      src={toNormalImage(hoverCard.card_image_url || hoverCard.image_url)}
                      alt={hoverCard.name}
                      className="ms-hover-card-img"
                    />
                  ) : (
                    <div className="ms-hover-placeholder">{hoverCard.name}</div>
                  )}
                  <div className="ms-hover-card-meta">
                    <div className="ms-hover-meta-head">
                      <strong>{hoverCard.name}</strong>
                      <ManaSymbols cost={hoverCard.mana_cost} size={14} />
                    </div>
                    {hoverCard.type_line && (
                      <div className="ms-hover-type">{hoverCard.type_line}</div>
                    )}
                    {hoverCard.oracle_text && (
                      <p className="ms-hover-oracle">{hoverCard.oracle_text}</p>
                    )}
                  </div>
                </>
              ) : (
                <div className="ms-hover-placeholder">
                  Passa il mouse su una carta della lista per vederla qui.
                </div>
              )}
            </div>
          </aside>
        </div>
      )}
    </div>
  );
}

/* ===== VISTA PROFILO PUBBLICO GIOCATORE ===== */
function PublicProfileView({ profileId, currentUserId, onBack, onOpenDeck }) {
  const [profile, setProfile] = useState(null);
  const [publicDecks, setPublicDecks] = useState([]);
  const [wishlist, setWishlist] = useState([]);
  const [deckStats, setDeckStats] = useState({});
  const [kpis, setKpis] = useState({
    winrate: null,
    totalWins: 0,
    totalMatches: 0,
    personalMatches: 0,
    groupMatches: 0,
    favDeckName: '—',
    favDeckSub: 'Nessuna partita',
    friendsCount: 0,
  });
  const [friendship, setFriendship] = useState(null);
  const [friendBusy, setFriendBusy] = useState(false);

  const [subTab, setSubTab] = useState('showcase'); // showcase | decks | wishlist
  const [loading, setLoading] = useState(true);
  const [selectedCardModal, setSelectedCardModal] = useState(null);

  const isMe = String(profileId) === String(currentUserId);

  const loadFriendship = async () => {
    if (!currentUserId || !profileId || isMe) {
      setFriendship(null);
      return;
    }
    const { data } = await supabase
      .from('friendships')
      .select('id, requester_id, addressee_id, status')
      .or(
        `and(requester_id.eq.${currentUserId},addressee_id.eq.${profileId}),and(requester_id.eq.${profileId},addressee_id.eq.${currentUserId})`
      )
      .maybeSingle();
    setFriendship(data || null);
  };

  useEffect(() => {
    let cancelled = false;
    async function load() {
      setLoading(true);
      try {
        const [
          { data: prof },
          { data: decksData },
          { data: wlData },
          { data: mpData },
          { data: frData },
        ] = await Promise.all([
          supabase.from('profiles').select('*').eq('id', profileId).single(),
          supabase
            .from('decks')
            .select('*')
            .eq('owner_id', profileId)
            .eq('is_public', true)
            .order('created_at', { ascending: false }),
          supabase.from('user_wishlist').select('*').eq('user_id', profileId),
          supabase.from('match_players').select('is_winner').eq('user_id', profileId),
          supabase
            .from('friendships')
            .select('id, status')
            .or(`requester_id.eq.${profileId},addressee_id.eq.${profileId}`)
            .eq('status', 'accepted'),
        ]);

        if (cancelled) return;
        setProfile(prof || null);
        const decksList = decksData || [];
        setPublicDecks(decksList);

        const sortedWl = (wlData || []).slice().sort((a, b) => {
          const pa = typeof a.position === 'number' ? a.position : 9999;
          const pb = typeof b.position === 'number' ? b.position : 9999;
          return pa - pb;
        });
        setWishlist(sortedWl);

        const deckIds = decksList.map((d) => d.id);
        let histRows = [];
        if (deckIds.length > 0) {
          const { data: histData } = await supabase
            .from('deck_history')
            .select('deck_id, match, win')
            .in('deck_id', deckIds);
          histRows = histData || [];
        }

        if (cancelled) return;

        const agg = {};
        let persM = 0;
        let persW = 0;
        for (const r of histRows) {
          const m = Math.max(0, Number(r.match || 0));
          const w = Math.max(0, Math.min(Number(r.win || 0), m));
          persM += m;
          persW += w;
          if (!agg[r.deck_id]) agg[r.deck_id] = { matches: 0, wins: 0 };
          agg[r.deck_id].matches += m;
          agg[r.deck_id].wins += w;
        }
        setDeckStats(agg);

        let grpM = 0;
        let grpW = 0;
        for (const r of mpData || []) {
          grpM += 1;
          if (r.is_winner) grpW += 1;
        }

        const totalM = persM + grpM;
        const totalW = persW + grpW;
        const wr = totalM > 0 ? (totalW / totalM) * 100 : null;

        let favDeckName = '—';
        let favDeckSub = 'Nessun mazzo pubblico';
        if (decksList.length > 0) {
          const best = decksList.reduce((acc, d) => {
            const am = agg[acc.id]?.matches || 0;
            const aw = agg[acc.id]?.wins || 0;
            const dm = agg[d.id]?.matches || 0;
            const dw = agg[d.id]?.wins || 0;
            if (dm !== am) return dm > am ? d : acc;
            return dw > aw ? d : acc;
          }, decksList[0]);
          const bm = agg[best.id]?.matches || 0;
          const bw = agg[best.id]?.wins || 0;
          favDeckName = best.name || 'Mazzo';
          favDeckSub =
            bm > 0
              ? `${bm} partite · ${((bw / bm) * 100).toFixed(1)}% WR`
              : best.type || 'Mazzo pubblico';
        }

        setKpis({
          winrate: wr,
          totalWins: totalW,
          totalMatches: totalM,
          personalMatches: persM,
          groupMatches: grpM,
          favDeckName,
          favDeckSub,
          friendsCount: (frData || []).length,
        });

        await loadFriendship();
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    load();
    return () => {
      cancelled = true;
    };
  }, [profileId, currentUserId]);

  async function handleFriendAction() {
    if (!currentUserId || !profileId || isMe || friendBusy) return;
    setFriendBusy(true);
    try {
      if (!friendship) {
        await supabase.from('friendships').insert({
          requester_id: currentUserId,
          addressee_id: profileId,
          status: 'pending',
        });
      } else if (friendship.status === 'accepted') {
        if (!window.confirm(`Rimuovere ${profile?.nickname || 'questo giocatore'} dagli amici?`)) {
          return;
        }
        await supabase.from('friendships').delete().eq('id', friendship.id);
      } else if (String(friendship.requester_id) === String(currentUserId)) {
        if (!window.confirm('Annullare la richiesta di amicizia inviata?')) return;
        await supabase.from('friendships').delete().eq('id', friendship.id);
      } else {
        await supabase
          .from('friendships')
          .update({ status: 'accepted' })
          .eq('id', friendship.id);
      }
      await loadFriendship();
    } finally {
      setFriendBusy(false);
    }
  }

  const showcaseCards = useMemo(() => {
    const raw =
      profile?.flex_cards ||
      profile?.favorite_cards ||
      profile?.showcase_cards ||
      profile?.showcase ||
      [];
    return Array.isArray(raw) ? raw.filter(Boolean).slice(0, 4) : [];
  }, [profile]);

  const memberSince = useMemo(() => {
    if (!profile?.created_at) return '';
    const d = new Date(profile.created_at);
    return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('it-IT');
  }, [profile?.created_at]);

  if (loading) {
    return (
      <div className="ms-page">
        <div className="ms-detail-topbar">
          <button type="button" className="ms-btn-ghost" onClick={onBack}>
            ← Torna a Esplora
          </button>
        </div>
        <div className="ms-empty-state">Caricamento profilo...</div>
      </div>
    );
  }

  if (!profile) {
    return (
      <div className="ms-page">
        <div className="ms-detail-topbar">
          <button type="button" className="ms-btn-ghost" onClick={onBack}>
            ← Torna a Esplora
          </button>
        </div>
        <div className="ms-empty-state">Profilo non trovato.</div>
      </div>
    );
  }

  let friendBtnLabel = '+ Aggiungi amico';
  let friendBtnClass = 'ms-btn-primary';
  if (friendship?.status === 'accepted') {
    friendBtnLabel = '✓ Amici';
    friendBtnClass = 'ms-btn-friend-accepted';
  } else if (friendship && String(friendship.requester_id) === String(currentUserId)) {
    friendBtnLabel = 'Richiesta inviata';
    friendBtnClass = 'ms-btn-ghost';
  } else if (friendship) {
    friendBtnLabel = '✓ Accetta richiesta';
    friendBtnClass = 'ms-btn-friend-accept';
  }

  return (
    <div className="ms-page">
      {/* Topbar: Torna a Esplora + Tasto Richiesta Amicizia in alto a destra */}
      <div className="ms-detail-topbar">
        <button type="button" className="ms-btn-ghost" onClick={onBack}>
          ← Torna a Esplora
        </button>
        {isMe ? (
          <span className="ms-format-badge">Il tuo profilo</span>
        ) : (
          <button
            type="button"
            className={friendBtnClass}
            disabled={friendBusy}
            onClick={handleFriendAction}
          >
            {friendBusy ? '...' : friendBtnLabel}
          </button>
        )}
      </div>

      {/* Hero Profilo stile ProfilePage */}
      <section className="ms-panel ms-pub-hero">
        <div className="ms-pub-avatar-ring">
          <PlayerAvatar url={profile.avatar_url} name={profile.nickname} size={78} />
        </div>
        <div className="ms-pub-hero-info">
          <h1>{profile.nickname || 'Giocatore'}</h1>
          {memberSince && <div className="ms-pub-since">Membro dal {memberSince}</div>}
          <p className="ms-pub-bio">
            {(profile.bio || '').trim() || 'Nessuna biografia inserita.'}
          </p>
        </div>
      </section>

      {/* 4 KPI uguali a Il Mio Profilo */}
      <section className="ms-pub-kpi-grid">
        <div className="ms-pub-kpi-card">
          <span className="ms-kpi-label">Winrate Globale</span>
          <strong
            className={`ms-kpi-value ${
              kpis.winrate === null
                ? ''
                : kpis.winrate >= 50
                ? 'ms-text-green'
                : 'ms-text-red'
            }`}
          >
            {kpis.winrate !== null ? `${kpis.winrate.toFixed(1)}%` : '—'}
          </strong>
          <span className="ms-kpi-sub">
            {kpis.totalWins}V / {kpis.totalMatches}P
          </span>
        </div>

        <div className="ms-pub-kpi-card">
          <span className="ms-kpi-label">Partite Totali</span>
          <strong className="ms-kpi-value">{kpis.totalMatches}</strong>
          <span className="ms-kpi-sub">
            {kpis.personalMatches} pers. · {kpis.groupMatches} gruppi
          </span>
        </div>

        <div className="ms-pub-kpi-card">
          <span className="ms-kpi-label">Mazzo Preferito</span>
          <strong className="ms-kpi-value ms-kpi-truncate" title={kpis.favDeckName}>
            {kpis.favDeckName}
          </strong>
          <span className="ms-kpi-sub">{kpis.favDeckSub}</span>
        </div>

        <div className="ms-pub-kpi-card">
          <span className="ms-kpi-label">Amici</span>
          <strong className="ms-kpi-value">{kpis.friendsCount}</strong>
          <span className="ms-kpi-sub">Connessi</span>
        </div>
      </section>

      {/* Tab a pillola come Il Mio Profilo */}
      <div className="ms-pub-tabs">
        <button
          type="button"
          className={`ms-pub-tab ${subTab === 'showcase' ? 'active' : ''}`}
          onClick={() => setSubTab('showcase')}
        >
          Vetrina
        </button>
        <button
          type="button"
          className={`ms-pub-tab ${subTab === 'decks' ? 'active' : ''}`}
          onClick={() => setSubTab('decks')}
        >
          Mazzi Pubblici ({publicDecks.length})
        </button>
        <button
          type="button"
          className={`ms-pub-tab ${subTab === 'wishlist' ? 'active' : ''}`}
          onClick={() => setSubTab('wishlist')}
        >
          Wishlist ({wishlist.length})
        </button>
      </div>

      {/* Contenuto Tab */}
      {subTab === 'showcase' ? (
        <div>
          <h3 className="ms-pub-section-title">Vetrina Carte Preferite</h3>
          {showcaseCards.length === 0 ? (
            <div className="ms-empty-state">Nessuna carta in vetrina.</div>
          ) : (
            <div className="ms-pub-showcase-grid">
              {showcaseCards.map((c, idx) => {
                const img = toNormalImage(c.card_image_url || c.image_url || '');
                return (
                  <div
                    key={c.scryfall_id || `${c.name}-${idx}`}
                    className="ms-pub-showcase-slot"
                    onClick={() => setSelectedCardModal(c)}
                  >
                    <div className={`ms-pub-showcase-art ${c.foil ? 'foil-sheen' : ''}`}>
                      {img ? (
                        <img src={img} alt={c.name} loading="lazy" />
                      ) : (
                        <div className="ms-hover-placeholder">{c.name}</div>
                      )}
                      {c.foil && <span className="foil-badge">✨ Foil</span>}
                    </div>
                    <div className="ms-pub-showcase-name" title={c.name}>
                      {c.name}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      ) : subTab === 'decks' ? (
        publicDecks.length === 0 ? (
          <div className="ms-empty-state">Questo giocatore non ha ancora pubblicato mazzi.</div>
        ) : (
          <div className="ms-decks-grid">
            {publicDecks.map((d) => {
              const st = deckStats[d.id] || { matches: 0, wins: 0 };
              const losses = Math.max(0, st.matches - st.wins);
              const wr = st.matches > 0 ? (st.wins / st.matches) * 100 : null;
              const ci = extractCommanderColorIdentity(d.cards_json);

              return (
                <article
                  key={d.id}
                  className="ms-deck-card"
                  onClick={() => onOpenDeck(d, profile)}
                >
                  {d.bg_image_url && (
                    <img
                      src={d.bg_image_url}
                      alt=""
                      className="ms-deck-card-bg"
                      loading="lazy"
                      style={{
                        objectPosition: `center ${Math.round((d.bg_offset_y ?? 0.5) * 100)}%`,
                      }}
                    />
                  )}
                  <div className="ms-deck-card-gradient" />
                  <div className="ms-deck-card-content">
                    <div className="ms-deck-card-top">
                      <div className="ms-deck-title-with-ci">
                        <h3 className="ms-deck-card-title">{d.name}</h3>
                        <ColorIdentityPips colors={ci} size={16} />
                      </div>
                      <button type="button" className="ms-btn-card-open">
                        Apri
                      </button>
                    </div>
                    <div className="ms-deck-card-bottom">
                      <span className="ms-format-badge">{d.type || 'Altro'}</span>
                      {st.matches > 0 && (
                        <span className="ms-deck-stats">
                          {st.wins}V - {losses}S{' '}
                          <strong className={wr >= 50 ? 'ms-text-green' : 'ms-text-red'}>
                            ({wr.toFixed(1)}%)
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )
      ) : wishlist.length === 0 ? (
        <div className="ms-empty-state">La wishlist di questo giocatore è vuota.</div>
      ) : (
        <div className="ms-deck-visual-grid">
          {wishlist.map((c, idx) => {
            const img = toNormalImage(c.card_image_url || c.image_url || '');
            return (
              <div
                key={c.id || `${c.name}-${idx}`}
                className="ms-deck-grid-tile"
                onClick={() => setSelectedCardModal(c)}
              >
                <div className={`ms-deck-grid-art ${c.foil ? 'foil-sheen' : ''}`}>
                  {img ? (
                    <img src={img} alt={c.name} loading="lazy" />
                  ) : (
                    <div className="ms-hover-placeholder">{c.name}</div>
                  )}
                  {c.foil && <span className="foil-badge">FOIL</span>}
                </div>
                <div className="ms-grid-tile-name">{c.name}</div>
                {c.set_code && (
                  <div className="ms-muted" style={{ textAlign: 'center', fontSize: '0.76rem' }}>
                    {String(c.set_code).toUpperCase()}
                    {c.collector_number ? ` #${c.collector_number}` : ''}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {selectedCardModal && (
        <ReadonlyCardModal item={selectedCardModal} onClose={() => setSelectedCardModal(null)} />
      )}
    </div>
  );
}

/* ===== PAGINA PRINCIPALE ESPLORA ===== */
export default function ExplorePage({ currentUserId }) {
  const [mode, setMode] = useState('players'); // players | decks
  const [query, setQuery] = useState('');
  const [formatFilter, setFormatFilter] = useState('ALL');
  const [commanderFilter, setCommanderFilter] = useState('');

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [playerResults, setPlayerResults] = useState([]);
  const [deckResults, setDeckResults] = useState([]);
  const [ownersMap, setOwnersMap] = useState({});

  const [recentProfiles, setRecentProfiles] = useState(() => loadRecents(RECENT_PROFILES_KEY));
  const [recentDecks, setRecentDecks] = useState(() => loadRecents(RECENT_DECKS_KEY));

  // Navigazione interna: profilo aperto o mazzo aperto
  const [openProfileId, setOpenProfileId] = useState(null);
  const [openDeckState, setOpenDeckState] = useState(null); // { deck, ownerProfile, returnToProfileId }

  const showCommanderInput = formatFilter === 'Commander' || formatFilter === 'Brawl';

  // Ricerca giocatori (solo quando si digita almeno 1 carattere)
  useEffect(() => {
    if (mode !== 'players') return;
    const q = query.trim();
    if (!q) {
      setPlayerResults([]);
      setError('');
      return;
    }

    const t = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        const { data, error: qErr } = await supabase
          .from('profiles')
          .select('id, nickname, bio, avatar_url')
          .ilike('nickname', `%${q}%`)
          .limit(30);
        if (qErr) throw qErr;
        setPlayerResults(data || []);
      } catch (err) {
        setError(err.message || 'Errore nella ricerca giocatori.');
      } finally {
        setLoading(false);
      }
    }, 280);

    return () => clearTimeout(t);
  }, [mode, query]);

  // Ricerca mazzi pubblici (solo quando si digita o si sceglie un formato)
  useEffect(() => {
    if (mode !== 'decks') return;
    const q = query.trim();
    const cmdQ = showCommanderInput ? commanderFilter.trim().toLowerCase() : '';

    if (!q && formatFilter === 'ALL' && !cmdQ) {
      setDeckResults([]);
      setError('');
      return;
    }

    const t = setTimeout(async () => {
      setLoading(true);
      setError('');
      try {
        let req = supabase
          .from('decks')
          .select('*')
          .eq('is_public', true)
          .order('created_at', { ascending: false })
          .limit(80);

        if (formatFilter !== 'ALL') {
          req = req.eq('type', formatFilter);
        }
        if (q) {
          req = req.ilike('name', `%${q}%`);
        }

        const { data, error: dErr } = await req;
        if (dErr) throw dErr;

        let list = data || [];
        if (cmdQ) {
          list = list.filter((d) =>
            getCommanderNames(d).some((name) => name.toLowerCase().includes(cmdQ))
          );
        }

        setDeckResults(list);

        const ownerIds = Array.from(new Set(list.map((d) => d.owner_id).filter(Boolean)));
        if (ownerIds.length > 0) {
          const { data: profs } = await supabase
            .from('profiles')
            .select('id, nickname, avatar_url, bio')
            .in('id', ownerIds);
          const map = {};
          for (const p of profs || []) map[p.id] = p;
          setOwnersMap(map);
        }
      } catch (err) {
        setError(err.message || 'Errore nella ricerca mazzi.');
      } finally {
        setLoading(false);
      }
    }, 300);

    return () => clearTimeout(t);
  }, [mode, query, formatFilter, commanderFilter, showCommanderInput]);

  function handleOpenProfile(prof) {
    if (!prof?.id) return;
    saveRecent(RECENT_PROFILES_KEY, {
      id: prof.id,
      nickname: prof.nickname || 'Giocatore',
      bio: prof.bio || '',
      avatar_url: prof.avatar_url || '',
    });
    setRecentProfiles(loadRecents(RECENT_PROFILES_KEY));
    setOpenDeckState(null);
    setOpenProfileId(prof.id);
  }

  async function handleOpenDeck(deck, ownerProfile = null, returnToProfileId = null) {
    let fullDeck = deck;
    if (!deck.cards_json && deck.id) {
      const { data } = await supabase.from('decks').select('*').eq('id', deck.id).single();
      if (data) fullDeck = data;
    }

    let owner = ownerProfile || ownersMap[fullDeck.owner_id] || null;
    if (!owner && fullDeck.owner_id) {
      const { data } = await supabase
        .from('profiles')
        .select('id, nickname, avatar_url, bio')
        .eq('id', fullDeck.owner_id)
        .single();
      if (data) owner = data;
    }

    saveRecent(RECENT_DECKS_KEY, {
      id: fullDeck.id,
      name: fullDeck.name || 'Senza nome',
      type: fullDeck.type || 'Altro',
      bg_image_url: fullDeck.bg_image_url || '',
      bg_offset_y: fullDeck.bg_offset_y ?? 0.5,
      owner_id: fullDeck.owner_id,
      owner_name: owner?.nickname || 'Giocatore',
      cards_json: fullDeck.cards_json || [],
    });
    setRecentDecks(loadRecents(RECENT_DECKS_KEY));

    setOpenDeckState({ deck: fullDeck, ownerProfile: owner, returnToProfileId });
  }

  if (openDeckState) {
    return (
      <PublicDeckView
        deck={openDeckState.deck}
        ownerProfile={openDeckState.ownerProfile}
        onBack={() => {
          const backToProf = openDeckState.returnToProfileId;
          setOpenDeckState(null);
          if (backToProf) setOpenProfileId(backToProf);
        }}
        onOpenOwner={(prof) => handleOpenProfile(prof)}
      />
    );
  }

  if (openProfileId) {
    return (
      <PublicProfileView
        profileId={openProfileId}
        currentUserId={currentUserId}
        onBack={() => setOpenProfileId(null)}
        onOpenDeck={(d, prof) => handleOpenDeck(d, prof, openProfileId)}
      />
    );
  }

  const isPlayerSearchActive = query.trim().length > 0;
  const isDeckSearchActive =
    query.trim().length > 0 ||
    formatFilter !== 'ALL' ||
    (showCommanderInput && commanderFilter.trim().length > 0);

  return (
    <div className="ms-page">
      <header className="ms-page-header">
        <div>
          <h1>Esplora</h1>
          <p className="ms-muted">
            Cerca giocatori della community o scopri i mazzi pubblici filtrati per formato e comandante.
          </p>
        </div>
        <div className="ms-view-toggle">
          <button
            type="button"
            className={`ms-view-btn ${mode === 'players' ? 'active' : ''}`}
            onClick={() => {
              setMode('players');
              setError('');
            }}
          >
            Giocatori
          </button>
          <button
            type="button"
            className={`ms-view-btn ${mode === 'decks' ? 'active' : ''}`}
            onClick={() => {
              setMode('decks');
              setError('');
            }}
          >
            Mazzi Pubblici
          </button>
        </div>
      </header>

      <section className="ms-filters-bar">
        <input
          type="text"
          className="ms-input ms-search-input"
          placeholder={
            mode === 'players'
              ? 'Cerca giocatore per nickname...'
              : 'Cerca mazzo pubblico per nome...'
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />

        {mode === 'decks' && (
          <>
            <select
              className="ms-select"
              value={formatFilter}
              onChange={(e) => {
                setFormatFilter(e.target.value);
                if (e.target.value !== 'Commander' && e.target.value !== 'Brawl') {
                  setCommanderFilter('');
                }
              }}
            >
              <option value="ALL">Tutti i formati</option>
              {FORMATS.map((f) => (
                <option key={f} value={f}>
                  {f}
                </option>
              ))}
            </select>

            {showCommanderInput && (
              <input
                type="text"
                className="ms-input"
                style={{ minWidth: 220 }}
                placeholder="Filtra per Comandante (opzionale)..."
                value={commanderFilter}
                onChange={(e) => setCommanderFilter(e.target.value)}
              />
            )}
          </>
        )}
      </section>

      {error && <div className="ms-alert-error">{error}</div>}

      {mode === 'players' ? (
        !isPlayerSearchActive ? (
          <div className="ms-panel">
            <div className="ms-panel-header">
              <h3>Profili recenti</h3>
              {recentProfiles.length > 0 && (
                <button
                  type="button"
                  className="ms-btn-ghost ms-btn-sm"
                  onClick={() => {
                    localStorage.removeItem(RECENT_PROFILES_KEY);
                    setRecentProfiles([]);
                  }}
                >
                  Cancella recenti
                </button>
              )}
            </div>

            {recentProfiles.length === 0 ? (
              <p className="ms-muted">
                Inizia a scrivere nella barra sopra per cercare un giocatore.
              </p>
            ) : (
              <div className="ms-explore-players-grid">
                {recentProfiles.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className="ms-player-result-card"
                    onClick={() => handleOpenProfile(p)}
                  >
                    <PlayerAvatar url={p.avatar_url} name={p.nickname} size={44} />
                    <div className="ms-player-result-info">
                      <strong>{p.nickname || 'Giocatore'}</strong>
                      {p.bio && <span className="ms-muted ms-kpi-truncate">{p.bio}</span>}
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        ) : loading ? (
          <div className="ms-empty-state">Ricerca giocatori...</div>
        ) : playerResults.length === 0 ? (
          <div className="ms-empty-state">Nessun giocatore trovato per &ldquo;{query}&rdquo;.</div>
        ) : (
          <div className="ms-explore-players-grid">
            {playerResults.map((p) => (
              <button
                key={p.id}
                type="button"
                className="ms-player-result-card"
                onClick={() => handleOpenProfile(p)}
              >
                <PlayerAvatar url={p.avatar_url} name={p.nickname} size={46} />
                <div className="ms-player-result-info">
                  <strong>{p.nickname || 'Giocatore'}</strong>
                  {p.bio && <span className="ms-muted ms-kpi-truncate">{p.bio}</span>}
                </div>
              </button>
            ))}
          </div>
        )
      ) : !isDeckSearchActive ? (
        <div className="ms-panel">
          <div className="ms-panel-header">
            <h3>Mazzi visitati di recente</h3>
            {recentDecks.length > 0 && (
              <button
                type="button"
                className="ms-btn-ghost ms-btn-sm"
                onClick={() => {
                  localStorage.removeItem(RECENT_DECKS_KEY);
                  setRecentDecks([]);
                }}
              >
                Cancella recenti
              </button>
            )}
          </div>

          {recentDecks.length === 0 ? (
            <p className="ms-muted">
              Scrivi un nome o seleziona un formato per cercare tra i mazzi pubblici.
            </p>
          ) : (
            <div className="ms-decks-grid">
              {recentDecks.map((d) => {
                const ci = extractCommanderColorIdentity(d.cards_json);
                return (
                  <article
                    key={d.id}
                    className="ms-deck-card"
                    onClick={() => handleOpenDeck(d)}
                  >
                    {d.bg_image_url && (
                      <img
                        src={d.bg_image_url}
                        alt=""
                        className="ms-deck-card-bg"
                        loading="lazy"
                        style={{
                          objectPosition: `center ${Math.round((d.bg_offset_y ?? 0.5) * 100)}%`,
                        }}
                      />
                    )}
                    <div className="ms-deck-card-gradient" />
                    <div className="ms-deck-card-content">
                      <div className="ms-deck-card-top">
                        <div className="ms-deck-title-with-ci">
                          <h3 className="ms-deck-card-title">{d.name}</h3>
                          <ColorIdentityPips colors={ci} size={16} />
                        </div>
                        <button type="button" className="ms-btn-card-open">
                          Apri
                        </button>
                      </div>
                      <div className="ms-deck-card-bottom">
                        <span className="ms-format-badge">{d.type || 'Altro'}</span>
                        <span className="ms-muted">di {d.owner_name || 'Giocatore'}</span>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      ) : loading ? (
        <div className="ms-empty-state">Ricerca mazzi pubblici...</div>
      ) : deckResults.length === 0 ? (
        <div className="ms-empty-state">Nessun mazzo pubblico trovato con questi filtri.</div>
      ) : (
        <div className="ms-decks-grid">
          {deckResults.map((d) => {
            const ci = extractCommanderColorIdentity(d.cards_json);
            const owner = ownersMap[d.owner_id];
            const cmds = getCommanderNames(d);
            return (
              <article
                key={d.id}
                className="ms-deck-card"
                onClick={() => handleOpenDeck(d, owner)}
              >
                {d.bg_image_url && (
                  <img
                    src={d.bg_image_url}
                    alt=""
                    className="ms-deck-card-bg"
                    loading="lazy"
                    style={{
                      objectPosition: `center ${Math.round((d.bg_offset_y ?? 0.5) * 100)}%`,
                    }}
                  />
                )}
                <div className="ms-deck-card-gradient" />
                <div className="ms-deck-card-content">
                  <div className="ms-deck-card-top">
                    <div className="ms-deck-title-with-ci">
                      <h3 className="ms-deck-card-title">{d.name}</h3>
                      <ColorIdentityPips colors={ci} size={16} />
                    </div>
                    <button type="button" className="ms-btn-card-open">
                      Apri
                    </button>
                  </div>
                  <div className="ms-deck-card-bottom">
                    <span className="ms-format-badge">{d.type || 'Altro'}</span>
                    <span className="ms-muted">di {owner?.nickname || 'Giocatore'}</span>
                    {cmds.length > 0 && (
                      <span className="ms-muted">· {cmds.join(' / ')}</span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}