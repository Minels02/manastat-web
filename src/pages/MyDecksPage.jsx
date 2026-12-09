import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../lib/supabase';
import SelectCardBgModal from '../components/SelectCardBgModal';

const FORMATS = [
  'Commander',
  'Standard',
  'Modern',
  'Pioneer',
  'Pauper',
  'Brawl',
  'Legacy',
  'Vintage',
  'Limited',
  'Other',
];

const LOCAL_BG_KEY = 'manastat_deck_bgs_v1';

function loadLocalBgs() {
  try {
    return JSON.parse(localStorage.getItem(LOCAL_BG_KEY) || '{}');
  } catch {
    return {};
  }
}

function saveLocalBg(deckId, url, offsetY) {
  const all = loadLocalBgs();
  if (url) {
    all[deckId] = { bg_image_url: url, bg_offset_y: offsetY };
  } else {
    delete all[deckId];
  }
  localStorage.setItem(LOCAL_BG_KEY, JSON.stringify(all));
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

function WinLossDonut({ wins, losses }) {
  const total = wins + losses;
  const winPct = total > 0 ? (wins / total) * 100 : 0;
  const radius = 38;
  const circumference = 2 * Math.PI * radius;
  const winDash = (winPct / 100) * circumference;

  return (
    <div className="ms-donut-box">
      <svg width="96" height="96" viewBox="0 0 96 96">
        <circle
          cx="48"
          cy="48"
          r={radius}
          fill="none"
          stroke={total > 0 ? '#e74c3c' : '#2c3344'}
          strokeWidth="10"
        />
        {total > 0 && (
          <circle
            cx="48"
            cy="48"
            r={radius}
            fill="none"
            stroke="#2ecc71"
            strokeWidth="10"
            strokeDasharray={`${winDash} ${circumference}`}
            strokeLinecap="butt"
            transform="rotate(-90 48 48)"
          />
        )}
        <text x="48" y="46" textAnchor="middle" fill="#ffffff" fontSize="15" fontWeight="700">
          {total > 0 ? `${winPct.toFixed(0)}%` : '—'}
        </text>
        <text x="48" y="61" textAnchor="middle" fill="#9aa4b8" fontSize="10">
          Winrate
        </text>
      </svg>
    </div>
  );
}

export default function MyDecksPage({ user, onOpenDeck }) {
  const [decks, setDecks] = useState([]);
  const [statsByDeck, setStatsByDeck] = useState({});
  const [ciByDeck, setCiByDeck] = useState({});
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [formatFilter, setFormatFilter] = useState('ALL');
  const [sortBy, setSortBy] = useState('name');

  const [bgModalDeck, setBgModalDeck] = useState(null);
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [newName, setNewName] = useState('');
  const [newFormat, setNewFormat] = useState('Commander');
  const [newPublic, setNewPublic] = useState(false);
  const [creating, setCreating] = useState(false);

  const [cmdSlot1, setCmdSlot1] = useState(null);
  const [cmdSlot2, setCmdSlot2] = useState(null);
  const [activeCmdSlot, setActiveCmdSlot] = useState(1);
  const [cmdQuery, setCmdQuery] = useState('');
  const [cmdResults, setCmdResults] = useState([]);
  const [cmdLoading, setCmdLoading] = useState(false);

  const isNewCommanderFormat = /commander|brawl|edh/i.test(newFormat);

  function closeCreateModal() {
    setShowCreateModal(false);
    setNewName('');
    setNewFormat('Commander');
    setNewPublic(false);
    setCmdSlot1(null);
    setCmdSlot2(null);
    setActiveCmdSlot(1);
    setCmdQuery('');
    setCmdResults([]);
  }

  useEffect(() => {
    if (!showCreateModal || !isNewCommanderFormat) {
      setCmdResults([]);
      return;
    }
    const q = cmdQuery.trim();
    if (q.length < 2) {
      setCmdResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setCmdLoading(true);
      try {
        let res = await fetch(
          `https://api.scryfall.com/cards/search?q=${encodeURIComponent(
            `${q} is:commander`
          )}&unique=cards`
        );
        let json = res.ok ? await res.json() : null;
        if (!json || !json.data?.length) {
          res = await fetch(
            `https://api.scryfall.com/cards/search?q=${encodeURIComponent(q)}&unique=cards`
          );
          json = res.ok ? await res.json() : { data: [] };
        }
        setCmdResults((json.data || []).slice(0, 12));
      } catch {
        setCmdResults([]);
      } finally {
        setCmdLoading(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [cmdQuery, showCreateModal, isNewCommanderFormat]);

  function handlePickNewCommander(sc) {
    if (activeCmdSlot === 1) {
      if (cmdSlot2 && String(cmdSlot2.name || '').toLowerCase() === sc.name.toLowerCase()) {
        setCmdSlot2(null);
      }
      setCmdSlot1(sc);
    } else {
      if (cmdSlot1 && String(cmdSlot1.name || '').toLowerCase() === sc.name.toLowerCase()) return;
      if (!cmdSlot1) setCmdSlot1(sc);
      else setCmdSlot2(sc);
    }
    if (!newName.trim()) {
      setNewName(sc.name);
    }
    setCmdQuery('');
    setCmdResults([]);
  }

  const fetchDecksAndStats = useCallback(async () => {
    if (!user?.id) return;
    setLoading(true);
    setError('');
    try {
      const { data: decksData, error: decksErr } = await supabase
        .from('decks')
        .select('*')
        .eq('owner_id', user.id)
        .order('created_at', { ascending: false });

      if (decksErr) throw decksErr;

      const localBgs = loadLocalBgs();
      const mergedDecks = (decksData || []).map((d) => {
        const local = localBgs[d.id];
        return {
          ...d,
          bg_image_url: d.bg_image_url || local?.bg_image_url || null,
          bg_offset_y:
            typeof d.bg_offset_y === 'number'
              ? d.bg_offset_y
              : typeof local?.bg_offset_y === 'number'
              ? local.bg_offset_y
              : 0.5,
        };
      });

      const deckIds = mergedDecks.map((d) => d.id).filter(Boolean);
      const agg = {};
      const ciMap = {};

      // 1. Compute color identity from cards_json where already present
      const missingCiDeckIds = [];
      for (const d of mergedDecks) {
        const ci = extractCommanderColorIdentity(d.cards_json);
        if (ci.length > 0) {
          ciMap[d.id] = ci;
        } else {
          missingCiDeckIds.push(d.id);
        }
      }

      if (deckIds.length > 0) {
        const promises = [
          supabase.from('deck_history').select('deck_id, match, win').in('deck_id', deckIds),
        ];
        if (missingCiDeckIds.length > 0) {
          promises.push(
            supabase
              .from('deck_cards')
              .select('deck_id, is_commander, mana_cost, oracle_text')
              .in('deck_id', missingCiDeckIds)
              .eq('is_commander', true)
          );
        }

        const [histRes, cmdRes] = await Promise.all(promises);
        if (histRes.error) throw histRes.error;

        for (const row of histRes.data || []) {
          if (!agg[row.deck_id]) agg[row.deck_id] = { matches: 0, wins: 0 };
          const m = Math.max(0, Number(row.match || 0));
          const w = Math.max(0, Math.min(Number(row.win || 0), m));
          agg[row.deck_id].matches += m;
          agg[row.deck_id].wins += w;
        }

        if (cmdRes && !cmdRes.error && Array.isArray(cmdRes.data)) {
          const byDeck = {};
          for (const c of cmdRes.data) {
            if (!byDeck[c.deck_id]) byDeck[c.deck_id] = [];
            byDeck[c.deck_id].push(c);
          }
          for (const [did, list] of Object.entries(byDeck)) {
            ciMap[did] = extractCommanderColorIdentity(list);
          }
        }
      }

      setDecks(mergedDecks);
      setStatsByDeck(agg);
      setCiByDeck(ciMap);
    } catch (err) {
      setError(err.message || 'Error loading decks.');
    } finally {
      setLoading(false);
    }
  }, [user?.id]);

  useEffect(() => {
    fetchDecksAndStats();
  }, [fetchDecksAndStats]);

  const availableFormats = useMemo(() => {
    const set = new Set(decks.map((d) => (d.type || '').trim() || 'No format'));
    return Array.from(set).sort();
  }, [decks]);

  const filteredDecks = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = decks.filter((d) => {
      const fmt = (d.type || '').trim() || 'No format';
      if (formatFilter !== 'ALL' && fmt !== formatFilter) return false;
      if (q && !(d.name || '').toLowerCase().includes(q) && !fmt.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      const sa = statsByDeck[a.id] || { matches: 0, wins: 0 };
      const sb = statsByDeck[b.id] || { matches: 0, wins: 0 };
      const wra = sa.matches > 0 ? sa.wins / sa.matches : -1;
      const wrb = sb.matches > 0 ? sb.wins / sb.matches : -1;

      if (sortBy === 'matches')
        return sb.matches - sa.matches || (a.name || '').localeCompare(b.name || '');
      if (sortBy === 'winrate') return wrb - wra || sb.matches - sa.matches;
      if (sortBy === 'recent') return new Date(b.created_at) - new Date(a.created_at);
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [decks, statsByDeck, search, formatFilter, sortBy]);

  const groupedByFormat = useMemo(() => {
    const groups = {};
    for (const d of filteredDecks) {
      const fmt = (d.type || '').trim() || 'No format';
      if (!groups[fmt]) groups[fmt] = [];
      groups[fmt].push(d);
    }
    return Object.entries(groups).sort(([a], [b]) => {
      if (a === 'No format') return 1;
      if (b === 'No format') return -1;
      return a.localeCompare(b);
    });
  }, [filteredDecks]);

  const kpis = useMemo(() => {
    let totalMatches = 0;
    let totalWins = 0;
    let topDeck = null;
    let topWr = -1;

    for (const d of filteredDecks) {
      const s = statsByDeck[d.id] || { matches: 0, wins: 0 };
      totalMatches += s.matches;
      totalWins += s.wins;
      if (s.matches > 0) {
        const wr = s.wins / s.matches;
        if (wr > topWr || (wr === topWr && s.matches > (topDeck?.matches || 0))) {
          topWr = wr;
          topDeck = { name: d.name, wr: wr * 100, matches: s.matches };
        }
      }
    }

    return {
      deckCount: filteredDecks.length,
      totalMatches,
      totalWins,
      totalLosses: Math.max(0, totalMatches - totalWins),
      winrate: totalMatches > 0 ? (totalWins / totalMatches) * 100 : 0,
      topDeck,
    };
  }, [filteredDecks, statsByDeck]);

  async function handleToggleVisibility(e, deck) {
    e.stopPropagation();
    const nextVal = !deck.is_public;
    setDecks((prev) =>
      prev.map((d) => (d.id === deck.id ? { ...d, is_public: nextVal } : d))
    );
    const { error: upErr } = await supabase
      .from('decks')
      .update({ is_public: nextVal })
      .eq('id', deck.id)
      .eq('owner_id', user.id);

    if (upErr) {
      setDecks((prev) =>
        prev.map((d) => (d.id === deck.id ? { ...d, is_public: !nextVal } : d))
      );
      setError(`Unable to update visibility: ${upErr.message}`);
    }
  }

  async function handleSaveBg(deckId, url, offsetY) {
    saveLocalBg(deckId, url, offsetY);
    setDecks((prev) =>
      prev.map((d) =>
        d.id === deckId ? { ...d, bg_image_url: url, bg_offset_y: offsetY } : d
      )
    );

    const { error: upErr } = await supabase
      .from('decks')
      .update({ bg_image_url: url, bg_offset_y: offsetY })
      .eq('id', deckId)
      .eq('owner_id', user.id);

    if (upErr) {
      console.warn('Background saved locally:', upErr.message);
    }
  }

  async function handleCreateDeck(e) {
    e.preventDefault();
    const chosenCommanders = isNewCommanderFormat ? [cmdSlot1, cmdSlot2].filter(Boolean) : [];
    const trimmed =
      newName.trim() || chosenCommanders.map((c) => c.name).filter(Boolean).join(' & ');
    if (!trimmed) return;

    setCreating(true);
    setError('');
    try {
      const cardsJson = chosenCommanders.map((sc) => {
        const normalUrl =
          sc.image_uris?.normal ||
          sc.card_faces?.[0]?.image_uris?.normal ||
          sc.image_uris?.art_crop ||
          '';
        const mc =
          sc.mana_cost ||
          (sc.card_faces || [])
            .map((f) => f.mana_cost)
            .filter(Boolean)
            .join(' // ') ||
          '';
        const ot =
          sc.oracle_text ||
          (sc.card_faces || [])
            .map((f) => f.oracle_text)
            .filter(Boolean)
            .join('\n---\n') ||
          '';
        const rawPrice = sc.prices?.eur || sc.prices?.eur_foil;
        const parsedPrice = parseFloat(rawPrice);

        return {
          name: sc.name || '',
          quantity: 1,
          type_line: sc.type_line || '',
          mana_cost: mc,
          oracle_text: ot,
          image_url: normalUrl,
          scryfall_id: sc.id || '',
          is_commander: true,
          color_identity: Array.isArray(sc.color_identity) ? sc.color_identity : [],
          foil: false,
          is_proxy: false,
          price_eur: Number.isFinite(parsedPrice) ? parsedPrice : null,
          set: (sc.set || '').toLowerCase(),
          set_name: sc.set_name || '',
          collector_number: sc.collector_number || '',
        };
      });

      const firstCmd = chosenCommanders[0];
      const bgUrl = firstCmd
        ? firstCmd.image_uris?.art_crop ||
          firstCmd.card_faces?.[0]?.image_uris?.art_crop ||
          firstCmd.image_uris?.normal ||
          firstCmd.card_faces?.[0]?.image_uris?.normal ||
          null
        : null;

      const insertPayload = {
        owner_id: user.id,
        name: trimmed,
        type: newFormat,
        is_public: newPublic,
        ...(cardsJson.length > 0 ? { cards_json: cardsJson } : {}),
        ...(bgUrl ? { bg_image_url: bgUrl, bg_offset_y: 0.5 } : {}),
      };

      const { data, error: insErr } = await supabase
        .from('decks')
        .insert(insertPayload)
        .select()
        .single();

      if (insErr) throw insErr;

      if (cardsJson.length > 0) {
        const dbRows = cardsJson.map((c) => ({
          deck_id: data.id,
          scryfall_id: c.scryfall_id,
          name: c.name,
          type_line: c.type_line,
          oracle_text: c.oracle_text,
          mana_cost: c.mana_cost,
          image_url: c.image_url,
          quantity: 1,
          is_commander: true,
        }));
        await supabase.from('deck_cards').insert(dbRows);

        const ci = extractCommanderColorIdentity(cardsJson);
        if (ci.length > 0) {
          setCiByDeck((prev) => ({ ...prev, [data.id]: ci }));
        }
      }

      setDecks((prev) => [data, ...prev]);
      closeCreateModal();
    } catch (err) {
      setError(err.message || 'Error creating deck.');
    } finally {
      setCreating(false);
    }
  }

  return (
    <div className="ms-page">
      <header className="ms-page-header">
        <div>
          <h1>My Decks</h1>
          <p className="ms-muted">
            Manage your personal decks, customize covers, and choose which ones to display on your profile.
          </p>
        </div>
        <div className="ms-header-actions">
          <button
            type="button"
            className="ms-btn-ghost"
            onClick={fetchDecksAndStats}
            disabled={loading}
          >
            Refresh
          </button>
          <button
            type="button"
            className="ms-btn-primary"
            onClick={() => setShowCreateModal(true)}
          >
            + New Deck
          </button>
        </div>
      </header>

      {error && <div className="ms-alert-error">{error}</div>}

      <section className="ms-summary-bar">
        <WinLossDonut wins={kpis.totalWins} losses={kpis.totalLosses} />
        <div className="ms-kpi-grid">
          <div className="ms-kpi-card">
            <span className="ms-kpi-label">Total Decks</span>
            <strong className="ms-kpi-value">{kpis.deckCount}</strong>
          </div>
          <div className="ms-kpi-card">
            <span className="ms-kpi-label">Matches Played</span>
            <strong className="ms-kpi-value">{kpis.totalMatches}</strong>
            <span className="ms-kpi-sub">
              {kpis.totalWins}W - {kpis.totalLosses}L
            </span>
          </div>
          <div className="ms-kpi-card">
            <span className="ms-kpi-label">Global Winrate</span>
            <strong
              className={`ms-kpi-value ${
                kpis.totalMatches === 0
                  ? ''
                  : kpis.winrate >= 50
                  ? 'ms-text-green'
                  : 'ms-text-red'
              }`}
            >
              {kpis.totalMatches > 0 ? `${kpis.winrate.toFixed(1)}%` : '—'}
            </strong>
          </div>
          <div className="ms-kpi-card">
            <span className="ms-kpi-label">Top Deck</span>
            <strong className="ms-kpi-value ms-kpi-truncate" title={kpis.topDeck?.name || ''}>
              {kpis.topDeck ? kpis.topDeck.name : '—'}
            </strong>
            {kpis.topDeck && (
              <span className="ms-kpi-sub">
                {kpis.topDeck.wr.toFixed(0)}% ({kpis.topDeck.matches}M)
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="ms-filters-bar">
        <input
          type="text"
          className="ms-input ms-search-input"
          placeholder="Search deck by name or format..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
        <select
          className="ms-select"
          value={formatFilter}
          onChange={(e) => setFormatFilter(e.target.value)}
        >
          <option value="ALL">All formats</option>
          {availableFormats.map((fmt) => (
            <option key={fmt} value={fmt}>
              {fmt}
            </option>
          ))}
        </select>
        <select
          className="ms-select"
          value={sortBy}
          onChange={(e) => setSortBy(e.target.value)}
        >
          <option value="name">Sort: Name (A-Z)</option>
          <option value="matches">Sort: Most Played</option>
          <option value="winrate">Sort: Winrate</option>
          <option value="recent">Sort: Most Recent</option>
        </select>
      </section>

      {loading ? (
        <div className="ms-empty-state">Loading decks...</div>
      ) : groupedByFormat.length === 0 ? (
        <div className="ms-empty-state">
          <p>No decks found.</p>
          <button
            type="button"
            className="ms-btn-primary"
            onClick={() => setShowCreateModal(true)}
          >
            Create your first deck
          </button>
        </div>
      ) : (
        groupedByFormat.map(([formatName, formatDecks]) => (
          <section key={formatName} className="ms-format-group">
            <div className="ms-format-group-header">
              <h2>{formatName}</h2>
              <span className="ms-count-pill">{formatDecks.length}</span>
            </div>

            <div className="ms-decks-grid">
              {formatDecks.map((deck) => {
                const st = statsByDeck[deck.id] || { matches: 0, wins: 0 };
                const losses = Math.max(0, st.matches - st.wins);
                const wr = st.matches > 0 ? (st.wins / st.matches) * 100 : null;
                const ci = ciByDeck[deck.id] || [];

                return (
                  <article
                    key={deck.id}
                    className="ms-deck-card"
                    onClick={() => onOpenDeck?.(deck)}
                  >
                    {deck.bg_image_url && (
                      <img
                        src={deck.bg_image_url}
                        alt=""
                        className="ms-deck-card-bg"
                        loading="lazy"
                        style={{
                          objectPosition: `center ${Math.round((deck.bg_offset_y ?? 0.5) * 100)}%`,
                        }}
                      />
                    )}
                    <div className="ms-deck-card-gradient" />

                    <div className="ms-deck-card-content">
                      <div className="ms-deck-card-top">
                        <div className="ms-deck-title-with-ci">
                          <h3 className="ms-deck-card-title">{deck.name}</h3>
                          <ColorIdentityPips colors={ci} size={16} />
                        </div>
                        <div className="ms-deck-card-actions">
                          <button
                            type="button"
                            className={`ms-btn-vis ${deck.is_public ? 'public' : 'private'}`}
                            title={
                              deck.is_public
                                ? 'Visible on your public profile (click to make private)'
                                : 'Private (click to show on profile)'
                            }
                            onClick={(e) => handleToggleVisibility(e, deck)}
                          >
                            {deck.is_public ? 'Public' : 'Private'}
                          </button>

                          <button
                            type="button"
                            className="ms-btn-card-secondary"
                            title="Change background card and framing"
                            onClick={(e) => {
                              e.stopPropagation();
                              setBgModalDeck(deck);
                            }}
                          >
                            Background
                          </button>

                          <button
                            type="button"
                            className="ms-btn-card-open"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenDeck?.(deck);
                            }}
                          >
                            Open
                          </button>
                        </div>
                      </div>

                      <div className="ms-deck-card-bottom">
                        <span className="ms-format-badge">{deck.type || 'Other'}</span>
                        {st.matches > 0 ? (
                          <span className="ms-deck-stats">
                            {st.wins}W - {losses}L{' '}
                            <strong className={wr >= 50 ? 'ms-text-green' : 'ms-text-red'}>
                              ({wr.toFixed(1)}%)
                            </strong>
                          </span>
                        ) : (
                          <span className="ms-deck-stats ms-muted">No matches</span>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          </section>
        ))
      )}

      {bgModalDeck && (
        <SelectCardBgModal
          deck={bgModalDeck}
          onClose={() => setBgModalDeck(null)}
          onSave={handleSaveBg}
        />
      )}

      {showCreateModal && (
        <div className="ms-modal-backdrop" onClick={closeCreateModal}>
          <form
            className="ms-modal ms-create-modal"
            style={{ maxWidth: isNewCommanderFormat ? 620 : 460, width: '95%' }}
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleCreateDeck}
          >
            <div className="ms-modal-header">
              <h3>New Deck</h3>
              <button type="button" className="ms-icon-btn" onClick={closeCreateModal}>
                ✕
              </button>
            </div>

            <div className="ms-form-field">
              <label>Deck Name</label>
              <input
                type="text"
                className="ms-input"
                placeholder="e.g. Chatterfang, Squirrel General"
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                autoFocus
                required={!isNewCommanderFormat || (!cmdSlot1 && !cmdSlot2)}
              />
            </div>

            <div className="ms-form-field">
              <label>Format</label>
              <select
                className="ms-select"
                value={newFormat}
                onChange={(e) => setNewFormat(e.target.value)}
              >
                {FORMATS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>

            {isNewCommanderFormat && (
              <div className="ms-form-field" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <label>Commander &amp; Partner (optional)</label>

                <div className="ms-cmd-slots-grid">
                  <div
                    className={`ms-cmd-slot-card ${activeCmdSlot === 1 ? 'active' : ''}`}
                    onClick={() => setActiveCmdSlot(1)}
                  >
                    <div className="ms-cmd-slot-top">
                      <span className="ms-cmd-slot-label">Commander</span>
                      {cmdSlot1 && (
                        <button
                          type="button"
                          className="ms-cmd-slot-clear"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCmdSlot1(cmdSlot2);
                            setCmdSlot2(null);
                            setActiveCmdSlot(1);
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <div className={`ms-cmd-slot-value ${cmdSlot1 ? '' : 'empty'}`}>
                      {cmdSlot1 ? cmdSlot1.name : 'Click to choose...'}
                    </div>
                  </div>

                  <div
                    className={`ms-cmd-slot-card ${activeCmdSlot === 2 ? 'active' : ''}`}
                    onClick={() => setActiveCmdSlot(2)}
                  >
                    <div className="ms-cmd-slot-top">
                      <span className="ms-cmd-slot-label">Partner (optional)</span>
                      {cmdSlot2 && (
                        <button
                          type="button"
                          className="ms-cmd-slot-clear"
                          onClick={(e) => {
                            e.stopPropagation();
                            setCmdSlot2(null);
                            setActiveCmdSlot(2);
                          }}
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <div className={`ms-cmd-slot-value ${cmdSlot2 ? '' : 'empty'}`}>
                      {cmdSlot2 ? cmdSlot2.name : '+ Add Partner'}
                    </div>
                  </div>
                </div>

                <input
                  type="text"
                  className="ms-input"
                  placeholder={
                    activeCmdSlot === 1
                      ? 'Search Commander on Scryfall...'
                      : 'Search Partner / Background on Scryfall...'
                  }
                  value={cmdQuery}
                  onChange={(e) => setCmdQuery(e.target.value)}
                />

                {cmdLoading && <div className="ms-muted">Searching Scryfall...</div>}

                {cmdResults.length > 0 && (
                  <div className="ms-search-visual-grid" style={{ maxHeight: 240, overflowY: 'auto' }}>
                    {cmdResults.map((sc) => {
                      const img =
                        sc.image_uris?.normal || sc.card_faces?.[0]?.image_uris?.normal || '';
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          className="ms-search-grid-tile"
                          onClick={() => handlePickNewCommander(sc)}
                        >
                          <div className="ms-search-tile-art">
                            {img ? (
                              <img src={img} alt={sc.name} loading="lazy" />
                            ) : (
                              <div className="ms-hover-placeholder">{sc.name}</div>
                            )}
                          </div>
                          <div className="ms-grid-tile-name" title={sc.name}>
                            {sc.name}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            <label className="ms-checkbox-row">
              <input
                type="checkbox"
                checked={newPublic}
                onChange={(e) => setNewPublic(e.target.checked)}
              />
              <span>Show immediately in the Decks tab on your public profile</span>
            </label>

            <div className="ms-modal-footer">
              <button type="button" className="ms-btn-ghost" onClick={closeCreateModal}>
                Cancel
              </button>
              <button type="submit" className="ms-btn-primary" disabled={creating}>
                {creating ? 'Creating...' : 'Create Deck'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}