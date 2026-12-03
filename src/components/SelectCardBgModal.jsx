import React, { useState, useEffect } from 'react';

export default function SelectCardBgModal({ deck, onClose, onSave }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedUrl, setSelectedUrl] = useState(deck.bg_image_url || '');
  const [offsetY, setOffsetY] = useState(
    typeof deck.bg_offset_y === 'number' ? deck.bg_offset_y : 0.5
  );
  const [saving, setSaving] = useState(false);

  // Extract any cards already in the deck (from cards_json) as initial suggestions
  const deckCards = React.useMemo(() => {
    if (!Array.isArray(deck.cards_json)) return [];
    const seen = new Set();
    return deck.cards_json.filter((c) => {
      const name = c?.name;
      if (!name || seen.has(name)) return false;
      seen.add(name);
      return true;
    });
  }, [deck.cards_json]);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }

    const timer = setTimeout(async () => {
      setLoading(true);
      try {
        const res = await fetch(
          `https://api.scryfall.com/cards/search?q=${encodeURIComponent(trimmed)}&unique=art`
        );
        if (!res.ok) {
          setResults([]);
          return;
        }
        const data = await res.json();
        const mapped = (data.data || [])
          .map((card) => {
            const art =
              card.image_uris?.art_crop ||
              card.card_faces?.[0]?.image_uris?.art_crop ||
              null;
            return art
              ? {
                  id: card.id,
                  name: card.name,
                  set_name: card.set_name,
                  art_crop: art,
                }
              : null;
          })
          .filter(Boolean)
          .slice(0, 18);
        setResults(mapped);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 350);

    return () => clearTimeout(timer);
  }, [query]);

  async function pickDeckCard(cardName) {
    setLoading(true);
    try {
      const res = await fetch(
        `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(cardName)}`
      );
      if (!res.ok) return;
      const data = await res.json();
      const art =
        data.image_uris?.art_crop ||
        data.card_faces?.[0]?.image_uris?.art_crop ||
        '';
      if (art) setSelectedUrl(art);
    } finally {
      setLoading(false);
    }
  }

  async function handleConfirm() {
    setSaving(true);
    try {
      await onSave(deck.id, selectedUrl || null, offsetY);
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ms-modal-backdrop" onClick={onClose}>
      <div className="ms-modal ms-bg-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ms-modal-header">
          <div>
            <h3>Deck Background — {deck.name}</h3>
            <p className="ms-muted">
              Choose a card from the deck or search one on Scryfall and adjust the framing.
            </p>
          </div>
          <button className="ms-icon-btn" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>

        {/* Live preview matching the deck card */}
        <div className="ms-bg-preview-wrapper">
          <div className="ms-deck-card ms-deck-card-preview">
            {selectedUrl && (
              <img
                src={selectedUrl}
                alt="Background preview"
                className="ms-deck-card-bg"
                style={{ objectPosition: `center ${Math.round(offsetY * 100)}%` }}
              />
            )}
            <div className="ms-deck-card-gradient" />
            <div className="ms-deck-card-content">
              <div className="ms-deck-card-title">{deck.name}</div>
              <span className="ms-format-badge">{deck.deck_type || 'Other'}</span>
            </div>
          </div>

          <div className="ms-slider-row">
            <label htmlFor="bg-offset-slider">
              Vertical framing ({Math.round(offsetY * 100)}%)
            </label>
            <input
              id="bg-offset-slider"
              type="range"
              min="0"
              max="1"
              step="0.01"
              value={offsetY}
              onChange={(e) => setOffsetY(parseFloat(e.target.value))}
              disabled={!selectedUrl}
            />
            {selectedUrl && (
              <button
                type="button"
                className="ms-btn-ghost ms-btn-sm"
                onClick={() => setSelectedUrl('')}
              >
                Remove background
              </button>
            )}
          </div>
        </div>

        {/* Scryfall search */}
        <div className="ms-search-box">
          <input
            type="text"
            className="ms-input"
            placeholder="Search any card on Scryfall (e.g. Sol Ring, Atraxa...)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          {loading && <span className="ms-muted">Searching...</span>}
        </div>

        {/* Scryfall results */}
        {results.length > 0 && (
          <div className="ms-art-grid">
            {results.map((item) => (
              <button
                key={item.id}
                type="button"
                className={`ms-art-option ${selectedUrl === item.art_crop ? 'selected' : ''}`}
                onClick={() => setSelectedUrl(item.art_crop)}
                title={`${item.name} (${item.set_name})`}
              >
                <img src={item.art_crop} alt={item.name} loading="lazy" />
                <span>{item.name}</span>
              </button>
            ))}
          </div>
        )}

        {/* Cards already in the deck (shown when not searching) */}
        {results.length === 0 && deckCards.length > 0 && (
          <div className="ms-deck-cards-picker">
            <div className="ms-section-mini-label">Cards in deck</div>
            <div className="ms-chips-wrap">
              {deckCards.slice(0, 30).map((c) => (
                <button
                  key={c.name}
                  type="button"
                  className="ms-chip-btn"
                  onClick={() => pickDeckCard(c.name)}
                >
                  {c.is_commander ? '★ ' : ''}
                  {c.name}
                </button>
              ))}
            </div>
          </div>
        )}

        <div className="ms-modal-footer">
          <button type="button" className="ms-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="ms-btn-primary"
            onClick={handleConfirm}
            disabled={saving}
          >
            {saving ? 'Saving...' : 'Save Background'}
          </button>
        </div>
      </div>
    </div>
  );
}