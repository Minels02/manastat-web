import React, { useState, useEffect, useMemo, useCallback } from 'react';
import { supabase } from '../lib/supabase';

const CATEGORY_ORDER = [
  'Commander',
  'Creatures',
  'Planeswalkers',
  'Artifacts',
  'Enchantments',
  'Instants',
  'Sorceries',
  'Battles',
  'Lands',
  'Other',
];

function getCardCategory(card) {
  if (card.is_commander) return 'Commander';
  const tl = String(card.type_line || '').toLowerCase();
  if (tl.includes('creature')) return 'Creatures';
  if (tl.includes('planeswalker')) return 'Planeswalkers';
  if (tl.includes('battle')) return 'Battles';
  if (tl.includes('instant')) return 'Instants';
  if (tl.includes('sorcery')) return 'Sorceries';
  if (tl.includes('enchantment')) return 'Enchantments';
  if (tl.includes('artifact')) return 'Artifacts';
  if (tl.includes('land')) return 'Lands';
  return 'Other';
}

function toNormalImage(url) {
  if (!url) return '';
  return url.includes('/art_crop/') ? url.replace('/art_crop/', '/normal/') : url;
}

function todayIso() {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

function nowTimeStr() {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function extractScryfallPrice(sc, foil = false) {
  if (!sc?.prices) return null;
  const raw = foil
    ? sc.prices.eur_foil || sc.prices.eur
    : sc.prices.eur || sc.prices.eur_foil;
  const num = parseFloat(raw);
  return Number.isFinite(num) ? num : null;
}

/* ===== CHANGELOG HELPERS (DESKTOP + WEB COMPATIBLE) ===== */
function extractLogDateAndTime(entry) {
  if (!entry || typeof entry !== 'object') return { day: '', time: '' };
  const raw = String(entry.date || entry.day || entry.timestamp || '').trim();
  let day = '';
  let time = String(entry.time || '').trim();

  // YYYY-MM-DD or YYYY/MM/DD
  const isoMatch = raw.match(/^(\d{4})[-/](\d{2})[-/](\d{2})/);
  if (isoMatch) {
    day = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  } else {
    // DD/MM/YYYY or DD-MM-YYYY
    const itMatch = raw.match(/^(\d{2})[-/](\d{2})[-/](\d{4})/);
    if (itMatch) {
      day = `${itMatch[3]}-${itMatch[2]}-${itMatch[1]}`;
    }
  }

  if (!time) {
    const timeMatch = raw.match(/(\d{2}:\d{2})/);
    if (timeMatch) time = timeMatch[1];
  }

  return { day, time };
}

function parseChangeToken(token) {
  const s = String(token || '').trim();
  const m = s.match(/^(\d+)\s*x?\s+(.+)$/i);
  if (m) return { name: m[2].trim(), qty: Math.max(1, parseInt(m[1], 10)) };
  return { name: s, qty: 1 };
}

function reconstructDeckAtDate(currentCards, changelog, targetDayYmd) {
  const state = new Map();
  for (const c of currentCards || []) {
    if (!c || !c.name) continue;
    const name = String(c.name).trim();
    const qty = Math.max(1, Number(c.quantity || 1));
    const key = name.toLowerCase();
    if (state.has(key)) {
      state.get(key).qty += qty;
    } else {
      state.set(key, { name, qty, is_commander: Boolean(c.is_commander) });
    }
  }

  const sortedLogs = [...(Array.isArray(changelog) ? changelog : [])]
    .map((e) => {
      const { day, time } = extractLogDateAndTime(e);
      return { ...e, _day: day, _sortKey: `${day} ${time || '00:00'}` };
    })
    .filter((e) => e._day)
    .sort((a, b) => b._sortKey.localeCompare(a._sortKey));

  for (const entry of sortedLogs) {
    if (entry._day <= targetDayYmd) continue;

    for (const rawAdd of entry.added || []) {
      const { name, qty } = parseChangeToken(rawAdd);
      const key = name.toLowerCase();
      if (state.has(key)) {
        state.get(key).qty -= qty;
        if (state.get(key).qty <= 0) state.delete(key);
      }
    }

    for (const rawRem of entry.removed || []) {
      const { name, qty } = parseChangeToken(rawRem);
      const key = name.toLowerCase();
      if (state.has(key)) {
        state.get(key).qty += qty;
      } else {
        state.set(key, { name, qty, is_commander: false });
      }
    }

    const chgList = [...(entry.changed || []), ...(entry.updated || [])];
    for (const rawChg of chgList) {
      const s = String(rawChg || '').trim();
      const m = s.match(/^(.+?):\s*(\d+)x?\s*(?:->|→)\s*(\d+)x?$/i);
      if (m) {
        const cname = m[1].trim();
        const oldQty = Math.max(0, parseInt(m[2], 10));
        const key = cname.toLowerCase();
        if (oldQty <= 0) {
          state.delete(key);
        } else if (state.has(key)) {
          state.get(key).qty = oldQty;
        } else {
          state.set(key, { name: cname, qty: oldQty, is_commander: false });
        }
      }
    }
  }

  return Array.from(state.values()).sort((a, b) => {
    if (a.is_commander !== b.is_commander) return a.is_commander ? -1 : 1;
    return a.name.localeCompare(b.name, 'en');
  });
}

function formatDecklistText(list) {
  const commanders = list.filter((c) => c.is_commander);
  const others = list.filter((c) => !c.is_commander);
  const lines = [];

  if (commanders.length > 0) {
    lines.push('Commander');
    for (const c of commanders) {
      lines.push(`${Math.max(1, Number(c.qty ?? c.quantity ?? 1))} ${c.name}`);
    }
    lines.push('');
    lines.push('Deck');
  }

  for (const c of others) {
    lines.push(`${Math.max(1, Number(c.qty ?? c.quantity ?? 1))} ${c.name}`);
  }
  return lines.join('\n').trim();
}

function parseDecklistText(rawText) {
  const lines = String(rawText || '').split(/\r?\n/);
  const parsed = [];
  let inCommander = false;
  let skipSection = false;

  const sectionRx =
    /^(commander|comandante|deck|mainboard|main|sideboard|maybeboard|considering|companion|creatures?|planeswalkers?|instants?|sorceries|sorcery|artifacts?|enchantments?|battles?|lands?|other|about)s?(?:\s*\(\d+\))?:?$/i;

  for (const rawLine of lines) {
    let line = rawLine.trim();
    if (!line) {
      if (inCommander && parsed.some((p) => p.isCommander)) inCommander = false;
      continue;
    }
    if (line.startsWith('//') || line.startsWith('#')) continue;

    if (!/^\d/.test(line) && sectionRx.test(line)) {
      const lower = line.toLowerCase();
      inCommander = lower.startsWith('commander') || lower.startsWith('comandante');
      skipSection =
        lower.startsWith('sideboard') ||
        lower.startsWith('maybeboard') ||
        lower.startsWith('considering');
      continue;
    }
    if (skipSection) continue;

    let isFoil = false;
    let finish = 'nonfoil'; // nonfoil | foil | etched
    let isProxy = false;
    let isCommander = inCommander;

    // 1. Tag colore/stato Archidekt (es. ^Have,#37d67a^)
    line = line.replace(/\^[^^]+\^/g, ' ').trim();

    // 2. Commander esplicito (*CMDR*, (Commander), [Commander{top}], #commander)
    if (
      /\*(?:cmdr|commander)\*|\((?:cmdr|commander)\)|\[(?:cmdr|commander)(?:\{[^}]*\})?\]|#commander\b/i.test(
        line
      )
    ) {
      isCommander = true;
      line = line
        .replace(
          /\*(?:cmdr|commander)\*|\((?:cmdr|commander)\)|\[(?:cmdr|commander)(?:\{[^}]*\})?\]|#commander\b/gi,
          ' '
        )
        .trim();
    }

    // 3. Proxy (*P*, *PROXY*, (Proxy), [Proxy], #proxy)
    if (/\*(?:p|proxy)\*|\((?:p|proxy)\)|\[(?:p|proxy)\]|#proxy\b/i.test(line)) {
      isProxy = true;
      line = line
        .replace(/\*(?:p|proxy)\*|\((?:p|proxy)\)|\[(?:p|proxy)\]|#proxy\b/gi, ' ')
        .trim();
    }

    // 4. Etched (*E*, *EF*, *FE*, *ETCHED*, (E), (Etched), [E], [Etched], <E>, <Etched>)
    if (
      /\*(?:e|ef|fe|etched)\*|\((?:e|ef|fe|etched)\)|\[(?:e|ef|fe|etched)\]|<(?:e|ef|fe|etched)>/i.test(
        line
      )
    ) {
      isFoil = true;
      finish = 'etched';
      line = line
        .replace(
          /\*(?:e|ef|fe|etched)\*|\((?:e|ef|fe|etched)\)|\[(?:e|ef|fe|etched)\]|<(?:e|ef|fe|etched)>/gi,
          ' '
        )
        .trim();
    }

    // 5. Foil e foil speciali (*F*, *FOIL*, *SF*, *HF*, *CF*, *GF*, *RF*, *TF*, (F), (Foil), [F], [Foil], <F>, <Foil>)
    if (
      /\*(?:f|foil|sf|hf|cf|gf|rf|tf)\*|\((?:f|foil)\)|\[(?:f|foil)\]|<(?:f|foil)>/i.test(line)
    ) {
      isFoil = true;
      if (finish === 'nonfoil') finish = 'foil';
      line = line
        .replace(
          /\*(?:f|foil|sf|hf|cf|gf|rf|tf)\*|\((?:f|foil)\)|\[(?:f|foil)\]|<(?:f|foil)>/gi,
          ' '
        )
        .trim();
    }

    // 6. Altri marker tra asterischi (*A* altered, *S* signed, *M* misprint, *PH* placeholder, ecc.)
    line = line.replace(/\s*\*[A-Z0-9]{1,8}\*\s*/gi, ' ').trim();

    // 7. Tag inline (#Ramp, #!Draw, ecc.)
    line = line.replace(/\s+#!?[^\s]+/g, '').trim();

    // 8. Categorie Archidekt tra quadre (es. [Ramp,Artifact]) preservando eventuale [SET]
    if (/\([A-Za-z0-9]{3,6}\)/.test(line)) {
      line = line.replace(/\s*\[[^\]]+\]/g, '').trim();
    } else {
      line = line.replace(/\s*\[(?:[^\]]*[,{}\s][^\]]*|[^\]]{7,})\]/g, '').trim();
    }

    // 9. Quantità iniziale (es. 1, 4x, 36)
    let qty = 1;
    const qtyMatch = line.match(/^(\d+)\s*x?\s+(.+)$/i);
    if (qtyMatch) {
      qty = Math.max(1, parseInt(qtyMatch[1], 10));
      line = qtyMatch[2].trim();
    }

    // 10. Set (SET) o [SET], collector number ed eventuale suffisso finish finale (es. "(CMM) 396 F" o "(CMM) 396 E")
    let setCode = '';
    let collectorNum = '';
    const setNumMatch = line.match(
      /^(.+?)\s*(?:\(([A-Za-z0-9]{3,6})\)|\[([A-Za-z0-9]{3,6})\])(?:\s+#?([A-Za-z0-9\-★†]+))?(?:\s+(f|foil|e|ef|fe|etched))?\s*$/i
    );
    if (setNumMatch) {
      line = setNumMatch[1].trim();
      setCode = (setNumMatch[2] || setNumMatch[3] || '').toLowerCase();
      const rawNum = (setNumMatch[4] || '').trim();
      const trailingFinish = (setNumMatch[5] || '').toLowerCase();

      if (rawNum && !trailingFinish && /^(f|foil|e|ef|fe|etched)$/i.test(rawNum)) {
        const tf = rawNum.toLowerCase();
        isFoil = true;
        finish = tf === 'e' || tf === 'ef' || tf === 'fe' || tf === 'etched' ? 'etched' : 'foil';
      } else {
        collectorNum = rawNum;
        if (trailingFinish) {
          isFoil = true;
          finish =
            trailingFinish === 'e' ||
            trailingFinish === 'ef' ||
            trailingFinish === 'fe' ||
            trailingFinish === 'etched'
              ? 'etched'
              : 'foil';
        }
      }
    }

    // 11. Converte "/" singolo (es. "Walk-In Closet / Forgotten Cellar") in " // " per Scryfall
    const name = line.replace(/\s*\/+\s*/g, ' // ').replace(/\s{2,}/g, ' ').trim();
    if (!name) continue;

    parsed.push({
      name,
      qty,
      setCode,
      collectorNum,
      isFoil,
      finish,
      isProxy,
      isCommander,
    });
  }
  return parsed;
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

function ColorIdentityPips({ colors, size = 18 }) {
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
  const r = 46;
  const circ = 2 * Math.PI * r;
  const winDash = (winPct / 100) * circ;

  return (
    <svg width="122" height="122" viewBox="0 0 122 122">
      <circle
        cx="61"
        cy="61"
        r={r}
        fill="none"
        stroke={total > 0 ? '#e74c3c' : '#2c3344'}
        strokeWidth="12"
      />
      {total > 0 && (
        <circle
          cx="61"
          cy="61"
          r={r}
          fill="none"
          stroke="#2ecc71"
          strokeWidth="12"
          strokeDasharray={`${winDash} ${circ}`}
          transform="rotate(-90 61 61)"
        />
      )}
      <text x="61" y="58" textAnchor="middle" fill="#fff" fontSize="18" fontWeight="700">
        {total > 0 ? `${winPct.toFixed(1)}%` : '—'}
      </text>
      <text x="61" y="75" textAnchor="middle" fill="#9aa4b8" fontSize="11">
        {total > 0 ? `${wins}W - ${losses}L` : 'No matches'}
      </text>
    </svg>
  );
}

function WinrateTrendChart({ history, mode, rangeDays, changelog, onClickModDay }) {
  const points = useMemo(() => {
    if (!history.length) return [];

    const byDay = new Map();
    for (const row of history) {
      const day = String(row.played_on || '').slice(0, 10);
      if (!day) continue;
      const m = Math.max(0, Number(row.match || 0));
      const w = Math.max(0, Math.min(Number(row.win || 0), m));
      if (!m) continue;
      const prev = byDay.get(day) || { day, matches: 0, wins: 0 };
      prev.matches += m;
      prev.wins += w;
      byDay.set(day, prev);
    }

    let sorted = Array.from(byDay.values()).sort((a, b) => a.day.localeCompare(b.day));

    if (rangeDays > 0 && sorted.length > 0) {
      const cutoff = new Date();
      cutoff.setDate(cutoff.getDate() - rangeDays);
      const cutIso = cutoff.toISOString().slice(0, 10);
      sorted = sorted.filter((p) => p.day >= cutIso);
    }

    let cumM = 0;
    let cumW = 0;
    return sorted.map((p) => {
      cumM += p.matches;
      cumW += p.wins;
      const wr = mode === 'cumulative' ? (cumW / cumM) * 100 : (p.wins / p.matches) * 100;
      return { ...p, cumM, cumW, wr };
    });
  }, [history, mode, rangeDays]);

  const width = 960;
  const height = 185;
  const padL = 38;
  const padR = 32;
  const padT = 18;
  const padB = 28;
  const plotW = width - padL - padR;
  const plotH = height - padT - padB;

  const getX = (i) =>
    points.length === 1 ? padL + plotW / 2 : padL + (i / (points.length - 1)) * plotW;
  const getY = (wr) => padT + plotH - (wr / 100) * plotH;

  // Vertical edit markers (reads both date and timestamp)
  const modMarkers = useMemo(() => {
    if (!points.length || !Array.isArray(changelog) || !changelog.length) return [];

    const byDay = new Map();
    for (const entry of changelog) {
      const { day } = extractLogDateAndTime(entry);
      if (!day) continue;
      if (!byDay.has(day)) byDay.set(day, []);
      byDay.get(day).push(entry);
    }

    const sortedDays = Array.from(byDay.keys()).sort();
    if (!sortedDays.length) return [];

    const minDay = points[0].day;
    const maxDay = points[points.length - 1].day;
    const lastPtX = getX(points.length - 1);
    const futureDays = sortedDays.filter((d) => d >= maxDay);

    const out = [];
    sortedDays.forEach((mDay, idx) => {
      const isLatest = idx === sortedDays.length - 1;
      let mx = lastPtX;

      if (mDay <= minDay) {
        mx = getX(0);
      } else if (mDay >= maxDay) {
        const fIdx = futureDays.indexOf(mDay);
        const step = Math.min(10, (width - padR - lastPtX + 18) / Math.max(1, futureDays.length));
        mx = lastPtX + 7 + fIdx * Math.max(7, step);
      } else {
        for (let k = 0; k < points.length - 1; k++) {
          const d0 = points[k].day;
          const d1 = points[k + 1].day;
          if (d0 <= mDay && mDay <= d1) {
            const t0 = new Date(d0).getTime();
            const t1 = new Date(d1).getTime();
            const tm = new Date(mDay).getTime();
            const ratio = t1 > t0 ? (tm - t0) / (t1 - t0) : 0;
            mx = getX(k) + ratio * (getX(k + 1) - getX(k));
            break;
          }
        }
      }

      const entries = byDay.get(mDay);
      out.push({ day: mDay, x: mx, isLatest, count: entries.length });
    });

    return out;
  }, [points, changelog]);

  if (points.length === 0) {
    return (
      <div className="ms-chart-empty">
        Log at least one session to view performance over time.
      </div>
    );
  }

  const pathD = points
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${getX(i).toFixed(1)} ${getY(p.wr).toFixed(1)}`)
    .join(' ');

  return (
    <div className="ms-trend-svg-wrap">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="ms-trend-svg"
        style={{ width: '100%', height: 'auto', display: 'block' }}
      >
        {[0, 25, 50, 75, 100].map((v) => {
          const y = getY(v);
          return (
            <g key={v}>
              <line
                x1={padL}
                y1={y}
                x2={width - padR}
                y2={y}
                stroke={v === 50 ? '#4b5568' : '#252c3b'}
                strokeDasharray={v === 50 ? '4 4' : undefined}
              />
              <text x={padL - 8} y={y + 4} textAnchor="end" fill="#8892a6" fontSize="10">
                {v}%
              </text>
            </g>
          );
        })}

        {modMarkers.map((m) => (
          <g
            key={`mod-${m.day}`}
            style={{ cursor: 'pointer' }}
            onClick={() => onClickModDay?.(m.day)}
          >
            <line
              x1={m.x}
              y1={padT}
              x2={m.x}
              y2={height - padB}
              stroke={m.isLatest ? '#ffd166' : 'rgba(148, 163, 184, 0.5)'}
              strokeWidth={m.isLatest ? 2 : 1.3}
              strokeDasharray="4 3"
            />
            <circle
              cx={m.x}
              cy={padT}
              r={m.isLatest ? 4 : 3}
              fill={m.isLatest ? '#ffd166' : '#94a3b8'}
            >
              <title>{`Deck edit on ${m.day} (click to open changelog)`}</title>
            </circle>
          </g>
        ))}

        <path d={pathD} fill="none" stroke="#2e86de" strokeWidth="2.5" />

        {points.map((p, i) => {
          const cx = getX(i);
          const cy = getY(p.wr);
          return (
            <g key={p.day}>
              <circle cx={cx} cy={cy} r="4.5" fill="#2e86de" stroke="#161b26" strokeWidth="1.5">
                <title>{`${p.day} — ${p.wins}W/${p.matches}M (${p.wr.toFixed(1)}%)`}</title>
              </circle>
              {(points.length <= 8 ||
                i === 0 ||
                i === points.length - 1 ||
                i % Math.ceil(points.length / 6) === 0) && (
                <text x={cx} y={height - 8} textAnchor="middle" fill="#8892a6" fontSize="10">
                  {p.day.slice(5)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* ===== SESSION HISTORY CALENDAR ===== */
function SessionHistoryCalendar({ history, onDeleteRow }) {
  const byDay = useMemo(() => {
    const map = new Map();
    for (const r of history) {
      const day = String(r.played_on || '').slice(0, 10);
      if (!day) continue;
      if (!map.has(day)) map.set(day, { rows: [], matches: 0, wins: 0 });
      const entry = map.get(day);
      const m = Math.max(0, Number(r.match || 0));
      const w = Math.max(0, Math.min(Number(r.win || 0), m));
      entry.rows.push(r);
      entry.matches += m;
      entry.wins += w;
    }
    return map;
  }, [history]);

  const initialDate = useMemo(() => {
    if (history.length > 0 && history[0].played_on) {
      const d = new Date(`${String(history[0].played_on).slice(0, 10)}T12:00:00`);
      if (!Number.isNaN(d.getTime())) return d;
    }
    return new Date();
  }, [history]);

  const [viewYear, setViewYear] = useState(initialDate.getFullYear());
  const [viewMonth, setViewMonth] = useState(initialDate.getMonth());
  const [selectedDay, setSelectedDay] = useState(
    history.length > 0 ? String(history[0].played_on || '').slice(0, 10) : todayIso()
  );

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7; // Mon = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const arr = [];
    for (let i = 0; i < startOffset; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      arr.push({ dayNum: d, iso, info: byDay.get(iso) || null });
    }
    return arr;
  }, [viewYear, viewMonth, byDay]);

  const selectedInfo = byDay.get(selectedDay) || null;

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function goToToday() {
    const d = new Date();
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDay(todayIso());
  }

  return (
    <div className="ms-cal-layout">
      <div>
        <div className="ms-cal-header">
          <button type="button" className="ms-btn-ghost ms-btn-sm" onClick={prevMonth}>
            ←
          </button>
          <span className="ms-cal-month-label">{monthLabel}</span>
          <div style={{ display: 'flex', gap: 6 }}>
            <button type="button" className="ms-btn-ghost ms-btn-sm" onClick={goToToday}>
              Today
            </button>
            <button type="button" className="ms-btn-ghost ms-btn-sm" onClick={nextMonth}>
              →
            </button>
          </div>
        </div>

        <div className="ms-cal-weekdays">
          {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
            <div key={w}>{w}</div>
          ))}
        </div>

        <div className="ms-cal-grid">
          {cells.map((cell, idx) => {
            if (!cell) return <div key={`empty-${idx}`} className="ms-cal-cell empty" />;
            const hasGames = Boolean(cell.info && cell.info.matches > 0);
            const losses = hasGames ? Math.max(0, cell.info.matches - cell.info.wins) : 0;
            const wr = hasGames ? (cell.info.wins / cell.info.matches) * 100 : 0;

            return (
              <button
                key={cell.iso}
                type="button"
                className={`ms-cal-cell ${hasGames ? 'has-games' : ''} ${
                  selectedDay === cell.iso ? 'selected' : ''
                }`}
                onClick={() => setSelectedDay(cell.iso)}
              >
                <span className="ms-cal-day-num">{cell.dayNum}</span>
                {hasGames && (
                  <span className={`ms-cal-day-badge ${wr >= 50 ? 'win' : 'loss'}`}>
                    {cell.info.wins}W-{losses}L
                  </span>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div className="ms-cal-day-detail">
        <div className="ms-cal-detail-head">
          <strong>Sessions on {selectedDay}</strong>
          {selectedInfo && (
            <span className="ms-count-pill">
              {selectedInfo.wins}W - {Math.max(0, selectedInfo.matches - selectedInfo.wins)}L
            </span>
          )}
        </div>

        {!selectedInfo || selectedInfo.rows.length === 0 ? (
          <p className="ms-muted">No sessions recorded on this date.</p>
        ) : (
          <div className="ms-history-list">
            {selectedInfo.rows.map((r) => {
              const m = Math.max(0, Number(r.match || 0));
              const w = Math.max(0, Math.min(Number(r.win || 0), m));
              const l = Math.max(0, m - w);
              const wr = m > 0 ? ((w / m) * 100).toFixed(0) : '0';
              return (
                <div key={r.id} className="ms-history-row" style={{ alignItems: 'flex-start' }}>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <span className="ms-history-score">
                      {w}W - {l}L <span className="ms-muted">({m}M · {wr}%)</span>
                    </span>
                    {r.notes && (
                      <span
                        className="ms-muted"
                        style={{ fontSize: '0.82rem', whiteSpace: 'pre-wrap' }}
                      >
                        {r.notes}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    className="ms-btn-ghost ms-btn-sm"
                    onClick={() => onDeleteRow(r.id)}
                  >
                    Delete
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
/* ===== LOG SESSION MODAL (CALENDAR + MATCHES/WINS + NOTES) ===== */
function LogSessionModal({ deckName, onClose, onSave }) {
  const now = new Date();
  const [viewYear, setViewYear] = useState(now.getFullYear());
  const [viewMonth, setViewMonth] = useState(now.getMonth());
  const [selectedDay, setSelectedDay] = useState(todayIso());
  const [matches, setMatches] = useState(1);
  const [wins, setWins] = useState(0);
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  const monthLabel = new Date(viewYear, viewMonth, 1).toLocaleDateString('en-US', {
    month: 'long',
    year: 'numeric',
  });

  const cells = useMemo(() => {
    const first = new Date(viewYear, viewMonth, 1);
    const startOffset = (first.getDay() + 6) % 7; // Mon = 0
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const arr = [];
    for (let i = 0; i < startOffset; i++) arr.push(null);
    for (let d = 1; d <= daysInMonth; d++) {
      const iso = `${viewYear}-${String(viewMonth + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
      arr.push({ dayNum: d, iso });
    }
    return arr;
  }, [viewYear, viewMonth]);

  function prevMonth() {
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((y) => y - 1);
    } else {
      setViewMonth((m) => m - 1);
    }
  }

  function nextMonth() {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((y) => y + 1);
    } else {
      setViewMonth((m) => m + 1);
    }
  }

  function handleSelectToday() {
    const d = new Date();
    setViewYear(d.getFullYear());
    setViewMonth(d.getMonth());
    setSelectedDay(todayIso());
  }

  function updateMatches(nextVal) {
    const clamped = Math.max(1, Number(nextVal) || 1);
    setMatches(clamped);
    if (wins > clamped) setWins(clamped);
  }

  function updateWins(nextVal) {
    const clamped = Math.max(0, Math.min(Number(nextVal) || 0, matches));
    setWins(clamped);
  }

  const losses = Math.max(0, matches - wins);
  const wr = matches > 0 ? ((wins / matches) * 100).toFixed(0) : '0';

  async function handleSubmit(e) {
    e.preventDefault();
    setSaving(true);
    try {
      await onSave({
        playedOn: selectedDay || todayIso(),
        matches,
        wins,
        notes: notes.trim() || null,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="ms-modal-backdrop" onClick={onClose}>
      <div
        className="ms-modal"
        style={{ maxWidth: 740, width: '95%', overflowX: 'hidden' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="ms-modal-header">
          <div>
            <h3>Log Match Session</h3>
            <p className="ms-muted">{deckName}</p>
          </div>
          <button type="button" className="ms-icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit}>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
              gap: 20,
              alignItems: 'start',
            }}
          >
            {/* Colonna sinistra: Calendario + tasto Today */}
            <div style={{ minWidth: 0 }}>
              <div className="ms-cal-header" style={{ marginBottom: 10 }}>
                <button type="button" className="ms-btn-ghost ms-btn-sm" onClick={prevMonth}>
                  ←
                </button>
                <span className="ms-cal-month-label">{monthLabel}</span>
                <div style={{ display: 'flex', gap: 6 }}>
                  <button
                    type="button"
                    className="ms-btn-ghost ms-btn-sm"
                    onClick={handleSelectToday}
                  >
                    Today
                  </button>
                  <button type="button" className="ms-btn-ghost ms-btn-sm" onClick={nextMonth}>
                    →
                  </button>
                </div>
              </div>

              <div className="ms-cal-weekdays">
                {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => (
                  <div key={w}>{w}</div>
                ))}
              </div>

              <div className="ms-cal-grid">
                {cells.map((cell, idx) => {
                  if (!cell) {
                    return (
                      <div
                        key={`empty-${idx}`}
                        className="ms-cal-cell empty"
                        style={{ minHeight: 38, height: 38 }}
                      />
                    );
                  }
                  const isToday = cell.iso === todayIso();
                  const isSelected = cell.iso === selectedDay;
                  return (
                    <button
                      key={cell.iso}
                      type="button"
                      className={`ms-cal-cell ${isSelected ? 'selected' : ''}`}
                      style={{
                        minHeight: 38,
                        height: 38,
                        justifyContent: 'center',
                        borderColor: isToday && !isSelected ? '#3b82f6' : undefined,
                      }}
                      onClick={() => setSelectedDay(cell.iso)}
                    >
                      <span className="ms-cal-day-num">{cell.dayNum}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Colonna destra: Partite, Vittorie e Note */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14, minWidth: 0 }}>
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  padding: '8px 12px',
                  borderRadius: 8,
                  background: 'rgba(255,255,255,0.04)',
                  border: '1px solid rgba(148,163,184,0.16)',
                }}
              >
                <span className="ms-muted" style={{ fontSize: '0.85rem' }}>
                  Selected date
                </span>
                <strong>{selectedDay}</strong>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', marginBottom: 6 }}>
                    Matches
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="ms-qty-btn"
                      style={{ flexShrink: 0 }}
                      disabled={matches <= 1}
                      onClick={() => updateMatches(matches - 1)}
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min="1"
                      className="ms-input"
                      style={{ width: 58, minWidth: 0, textAlign: 'center', padding: '6px 4px' }}
                      value={matches}
                      onChange={(e) => updateMatches(e.target.value)}
                    />
                    <button
                      type="button"
                      className="ms-qty-btn"
                      style={{ flexShrink: 0 }}
                      onClick={() => updateMatches(matches + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>

                <div style={{ minWidth: 0 }}>
                  <label style={{ display: 'block', fontSize: '0.82rem', marginBottom: 6 }}>
                    Wins (max {matches})
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                    <button
                      type="button"
                      className="ms-qty-btn"
                      style={{ flexShrink: 0 }}
                      disabled={wins <= 0}
                      onClick={() => updateWins(wins - 1)}
                    >
                      −
                    </button>
                    <input
                      type="number"
                      min="0"
                      max={matches}
                      className="ms-input"
                      style={{ width: 58, minWidth: 0, textAlign: 'center', padding: '6px 4px' }}
                      value={wins}
                      onChange={(e) => updateWins(e.target.value)}
                    />
                    <button
                      type="button"
                      className="ms-qty-btn"
                      style={{ flexShrink: 0 }}
                      disabled={wins >= matches}
                      onClick={() => updateWins(wins + 1)}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>

              <div className="ms-muted" style={{ fontSize: '0.85rem' }}>
                Result preview:{' '}
                <strong style={{ color: '#e2e8f0' }}>
                  {wins}W - {losses}L ({wr}%)
                </strong>
              </div>

              <div>
                <label style={{ display: 'block', fontSize: '0.82rem', marginBottom: 6 }}>
                  Notes (optional)
                </label>
                <textarea
                  className="ms-textarea"
                  style={{ minHeight: 96 }}
                  placeholder="Matchups, pod notes, mana issues, MVP cards..."
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
            </div>
          </div>

          <div className="ms-modal-footer" style={{ marginTop: 18 }}>
            <button type="button" className="ms-btn-ghost" onClick={onClose} disabled={saving}>
              Cancel
            </button>
            <button type="submit" className="ms-btn-primary" disabled={saving}>
              {saving ? 'Saving...' : 'Save Session'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
/* ===== COMMANDER + PARTNER PICKER MODAL ===== */
function CommanderPickerModal({ currentCommanders, onClose, onSaveCommanders }) {
  const [slot1, setSlot1] = useState(currentCommanders[0] || null);
  const [slot2, setSlot2] = useState(currentCommanders[1] || null);
  const [activeSlot, setActiveSlot] = useState(currentCommanders.length === 1 ? 2 : 1);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setLoading(true);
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
        setResults(json.data || []);
      } catch {
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [query]);

  function handlePickCard(sc) {
    const picked = { _fromScryfall: true, sc, name: sc.name };
    if (activeSlot === 1) {
      if (slot2 && String(slot2.name || '').toLowerCase() === sc.name.toLowerCase()) {
        setSlot2(null);
      }
      setSlot1(picked);
    } else {
      if (slot1 && String(slot1.name || '').toLowerCase() === sc.name.toLowerCase()) return;
      if (!slot1) setSlot1(picked);
      else setSlot2(picked);
    }
    setQuery('');
    setResults([]);
  }

  return (
    <div className="ms-modal-backdrop" onClick={onClose}>
      <div className="ms-modal ms-cmd-picker-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ms-modal-header">
          <div>
            <h3>Manage Commander &amp; Partner</h3>
            <p className="ms-muted">
              Select a slot (Commander or optional Partner) and search for the card on Scryfall.
            </p>
          </div>
          <button type="button" className="ms-icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <div className="ms-cmd-slots-grid">
          <div
            className={`ms-cmd-slot-card ${activeSlot === 1 ? 'active' : ''}`}
            onClick={() => setActiveSlot(1)}
          >
            <div className="ms-cmd-slot-top">
              <span className="ms-cmd-slot-label">Commander</span>
              {slot1 && (
                <button
                  type="button"
                  className="ms-cmd-slot-clear"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSlot1(slot2);
                    setSlot2(null);
                    setActiveSlot(1);
                  }}
                >
                  ×
                </button>
              )}
            </div>
            <div className={`ms-cmd-slot-value ${slot1 ? '' : 'empty'}`}>
              {slot1 ? slot1.name : 'Click to choose...'}
            </div>
          </div>

          <div
            className={`ms-cmd-slot-card ${activeSlot === 2 ? 'active' : ''}`}
            onClick={() => setActiveSlot(2)}
          >
            <div className="ms-cmd-slot-top">
              <span className="ms-cmd-slot-label">Partner (optional)</span>
              {slot2 && (
                <button
                  type="button"
                  className="ms-cmd-slot-clear"
                  onClick={(e) => {
                    e.stopPropagation();
                    setSlot2(null);
                    setActiveSlot(2);
                  }}
                >
                  ×
                </button>
              )}
            </div>
            <div className={`ms-cmd-slot-value ${slot2 ? '' : 'empty'}`}>
              {slot2 ? slot2.name : '+ Add Partner'}
            </div>
          </div>
        </div>

        <input
          type="text"
          className="ms-input"
          placeholder={
            activeSlot === 1
              ? 'Search Commander on Scryfall...'
              : 'Search Partner / Background on Scryfall...'
          }
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          autoFocus
        />

        {loading && <div className="ms-muted">Searching Scryfall...</div>}

        {results.length > 0 && (
          <div className="ms-search-visual-grid">
            {results.map((sc) => {
              const img =
                sc.image_uris?.normal || sc.card_faces?.[0]?.image_uris?.normal || '';
              const pr = extractScryfallPrice(sc, false);
              return (
                <button
                  key={sc.id}
                  type="button"
                  className="ms-search-grid-tile"
                  onClick={() => handlePickCard(sc)}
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
                  <div className="ms-grid-tile-price">
                    {pr !== null ? `€ ${pr.toFixed(2)}` : '—'}
                  </div>
                </button>
              );
            })}
          </div>
        )}

        <div className="ms-modal-footer">
          <button type="button" className="ms-btn-ghost" onClick={onClose}>
            Cancel
          </button>
          <button
            type="button"
            className="ms-btn-primary"
            disabled={saving}
            onClick={async () => {
              setSaving(true);
              try {
                await onSaveCommanders([slot1, slot2].filter(Boolean));
                onClose();
              } finally {
                setSaving(false);
              }
            }}
          >
            {saving ? 'Saving...' : 'Save Commanders'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ===== IMPORT DECKLIST MODAL ===== */
function ImportDeckModal({ onClose, onImport }) {
  const [text, setText] = useState('');
  const [mode, setMode] = useState('merge'); // merge | replace
  const [running, setRunning] = useState(false);
  const [msg, setMsg] = useState('');

  async function handleRun() {
    const parsed = parseDecklistText(text);
    if (parsed.length === 0) {
      setMsg('No valid cards found in the text.');
      return;
    }
    setRunning(true);
    setMsg(`Searching ${parsed.length} lines on Scryfall...`);
    try {
      const summary = await onImport(parsed, mode);
      setMsg(summary);
      setTimeout(() => onClose(), 700);
    } catch (err) {
      setMsg(err.message || 'Error during import.');
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="ms-modal-backdrop" onClick={onClose}>
      <div className="ms-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ms-modal-header">
          <div>
            <h3>Import Decklist</h3>
            <p className="ms-muted">
              Paste a list from Moxfield, Archidekt, ManaBox, or plain text (e.g. 1 Sol Ring).
            </p>
          </div>
          <button type="button" className="ms-icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <textarea
          className="ms-textarea"
          placeholder={'Commander\n1 Atraxa, Praetors\' Voice\n\nDeck\n1 Sol Ring\n1 Arcane Signet'}
          value={text}
          onChange={(e) => setText(e.target.value)}
        />

        <div className="ms-radio-row">
          <label className="ms-checkbox-row">
            <input
              type="radio"
              name="imp-mode"
              checked={mode === 'merge'}
              onChange={() => setMode('merge')}
            />
            <span>Add to current list</span>
          </label>
          <label className="ms-checkbox-row">
            <input
              type="radio"
              name="imp-mode"
              checked={mode === 'replace'}
              onChange={() => setMode('replace')}
            />
            <span>Replace entire list</span>
          </label>
        </div>

        {msg && <div className="ms-muted">{msg}</div>}

        <div className="ms-modal-footer">
          <button type="button" className="ms-btn-ghost" onClick={onClose} disabled={running}>
            Cancel
          </button>
          <button type="button" className="ms-btn-primary" onClick={handleRun} disabled={running}>
            {running ? 'Importing...' : 'Import Cards'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ===== EXPORT DECKLIST MODAL (CURRENT OR HISTORICAL) ===== */
function ExportDeckModal({ title, filename, content, onClose }) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // fallback
    }
  }

  function handleDownload() {
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="ms-modal-backdrop" onClick={onClose}>
      <div className="ms-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ms-modal-header">
          <h3>{title}</h3>
          <button type="button" className="ms-icon-btn" onClick={onClose}>
            ✕
          </button>
        </div>

        <textarea className="ms-textarea" value={content} readOnly />

        <div className="ms-modal-footer">
          <button type="button" className="ms-btn-ghost" onClick={onClose}>
            Close
          </button>
          <button type="button" className="ms-btn-ghost" onClick={handleDownload}>
            Download .txt
          </button>
          <button type="button" className="ms-btn-primary" onClick={handleCopy}>
            {copied ? 'Copied!' : 'Copy to Clipboard'}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ===== CARD DETAIL MODAL ===== */
function DeckCardModal({
  card,
  onClose,
  onChangeQty,
  onRemoveCard,
  onUpdateCardMeta,
  onOpenCommanderPicker,
}) {
  const [prints, setPrints] = useState([]);
  const [loadingPrints, setLoadingPrints] = useState(false);
  const [printFilter, setPrintFilter] = useState('');
  const [selectedPrint, setSelectedPrint] = useState(null);
  const [isFoil, setIsFoil] = useState(Boolean(card.foil));
  const [isProxy, setIsProxy] = useState(Boolean(card.is_proxy));
  const [savingMeta, setSavingMeta] = useState(false);

  useEffect(() => {
    setIsFoil(Boolean(card.foil));
    setIsProxy(Boolean(card.is_proxy));
    setSelectedPrint(null);
    setPrintFilter('');

    let cancelled = false;
    async function fetchPrints() {
      if (!card.name) return;
      setLoadingPrints(true);
      try {
        const res = await fetch(
          `https://api.scryfall.com/cards/search?q=${encodeURIComponent(
            `!"${card.name}"`
          )}&unique=prints`
        );
        if (!res.ok) return;
        const json = await res.json();
        if (!cancelled) setPrints(json.data || []);
      } catch {
        // ignore
      } finally {
        if (!cancelled) setLoadingPrints(false);
      }
    }
    fetchPrints();
    return () => {
      cancelled = true;
    };
  }, [card.id, card.name]);

  const filteredPrints = useMemo(() => {
    const q = printFilter.trim().toLowerCase();
    if (!q) return prints;
    return prints.filter(
      (p) =>
        (p.set_name || '').toLowerCase().includes(q) ||
        (p.set || '').toLowerCase().includes(q) ||
        String(p.collector_number || '').toLowerCase().includes(q)
    );
  }, [prints, printFilter]);

  const activePrint =
    selectedPrint || prints.find((p) => p.id === card.scryfall_id) || prints[0] || null;
  const previewImg = toNormalImage(
    selectedPrint?.image_uris?.normal ||
      selectedPrint?.card_faces?.[0]?.image_uris?.normal ||
      card.card_image_url ||
      card.image_url ||
      activePrint?.image_uris?.normal ||
      ''
  );
  const livePrice = selectedPrint
    ? extractScryfallPrice(selectedPrint, isFoil)
    : activePrint
    ? extractScryfallPrice(activePrint, isFoil)
    : typeof card.price_eur === 'number'
    ? card.price_eur
    : null;

  const qty = Math.max(1, Number(card.quantity || 1));

  async function handleSaveChanges() {
    setSavingMeta(true);
    try {
      const updates = { foil: isFoil, is_proxy: isProxy };
      if (selectedPrint) {
        const img =
          selectedPrint.image_uris?.normal ||
          selectedPrint.card_faces?.[0]?.image_uris?.normal ||
          selectedPrint.image_uris?.art_crop ||
          card.image_url;
        updates.scryfall_id = selectedPrint.id;
        updates.image_url = img;
        updates.card_image_url = img;
        updates.set = (selectedPrint.set || '').toLowerCase();
        updates.set_name = selectedPrint.set_name || '';
        updates.collector_number = selectedPrint.collector_number || '';
        updates.rarity = selectedPrint.rarity || '';
        updates.price_eur = extractScryfallPrice(selectedPrint, isFoil);
      } else if (activePrint) {
        updates.price_eur = extractScryfallPrice(activePrint, isFoil);
      }
      await onUpdateCardMeta(card, updates);
      onClose();
    } finally {
      setSavingMeta(false);
    }
  }

  return (
    <div className="ms-modal-backdrop" onClick={onClose}>
      <div className="ms-modal ms-card-detail-modal" onClick={(e) => e.stopPropagation()}>
        <div className="ms-modal-header">
          <div>
            <div className="ms-card-modal-title-row">
              <h3>{card.name}</h3>
              <ManaSymbols cost={card.mana_cost} size={17} />
            </div>
            <p className="ms-muted">
              {card.type_line || ''}
              {activePrint?.set_name
                ? ` • ${activePrint.set_name} (${(activePrint.set || '').toUpperCase()} #${activePrint.collector_number})`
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
              {previewImg ? (
                <img src={previewImg} alt={card.name} className="ms-card-detail-img" />
              ) : (
                <div className="ms-hover-placeholder">No image</div>
              )}
              {isProxy && <span className="ms-proxy-badge-overlay">PROXY</span>}
            </div>
            <div className="ms-card-price-summary">
              <span>Unit price:</span>
              <strong className="ms-price-green">
                {isProxy
                  ? 'Proxy (€ 0.00)'
                  : livePrice !== null
                  ? `€ ${livePrice.toFixed(2)}`
                  : 'N/A'}
              </strong>
            </div>
          </div>

          <div className="ms-card-detail-info">
            <div className="ms-oracle-box">
              <p className="ms-oracle-text">
                {card.oracle_text || activePrint?.oracle_text || 'No Oracle text.'}
              </p>
              {(activePrint?.power || activePrint?.loyalty) && (
                <div className="ms-card-pt">
                  {activePrint.power
                    ? `${activePrint.power}/${activePrint.toughness}`
                    : `Loyalty: ${activePrint.loyalty}`}
                </div>
              )}
            </div>

            <div className="ms-detail-control-row">
              <span>Copies in deck</span>
              <div className="ms-qty-controls">
                <button
                  type="button"
                  className="ms-qty-btn"
                  disabled={qty <= 1}
                  onClick={() => onChangeQty(card, -1)}
                >
                  −
                </button>
                <strong className="ms-qty-num">{qty}x</strong>
                <button
                  type="button"
                  className="ms-qty-btn"
                  onClick={() => onChangeQty(card, 1)}
                >
                  +
                </button>
                <button
                  type="button"
                  className="ms-btn-danger ms-btn-sm"
                  onClick={() => onRemoveCard(card)}
                >
                  Remove
                </button>
              </div>
            </div>

            <div className="ms-detail-toggles-row">
              <label className="ms-checkbox-row">
                <input
                  type="checkbox"
                  checked={isFoil}
                  onChange={(e) => setIsFoil(e.target.checked)}
                />
                <span>Foil</span>
              </label>
              <label className="ms-checkbox-row">
                <input
                  type="checkbox"
                  checked={isProxy}
                  onChange={(e) => setIsProxy(e.target.checked)}
                />
                <span>Mark as Proxy</span>
              </label>
            </div>

            <div className="ms-edition-picker">
              <div className="ms-section-mini-label">Edition / Printing ({prints.length})</div>
              <input
                type="text"
                className="ms-input ms-input-sm"
                placeholder="Filter edition by name or set code..."
                value={printFilter}
                onChange={(e) => setPrintFilter(e.target.value)}
              />
              {loadingPrints ? (
                <div className="ms-muted">Loading editions from Scryfall...</div>
              ) : (
                <select
                  className="ms-select"
                  value={selectedPrint?.id || activePrint?.id || ''}
                  onChange={(e) => {
                    const found = prints.find((p) => p.id === e.target.value);
                    if (found) setSelectedPrint(found);
                  }}
                >
                  {filteredPrints.map((p) => {
                    const pr = extractScryfallPrice(p, isFoil);
                    return (
                      <option key={p.id} value={p.id}>
                        {p.set_name} ({(p.set || '').toUpperCase()} #{p.collector_number})
                        {pr !== null ? ` — € ${pr.toFixed(2)}` : ''}
                      </option>
                    );
                  })}
                </select>
              )}
            </div>

            {card.is_commander && (
              <div className="ms-cmd-change-box">
                <button
                  type="button"
                  className="ms-btn-ghost ms-btn-sm"
                  onClick={() => {
                    onClose();
                    onOpenCommanderPicker();
                  }}
                >
                  Change Commander / Partner
                </button>
              </div>
            )}
          </div>
        </div>

        <div className="ms-modal-footer">
          <button type="button" className="ms-btn-ghost" onClick={onClose}>
            Close
          </button>
          <button
            type="button"
            className="ms-btn-primary"
            onClick={handleSaveChanges}
            disabled={savingMeta}
          >
            {savingMeta ? 'Saving...' : 'Save Changes'}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function DeckDetailPage({ user, deck, onBack, onDeckUpdated, onDeckDeleted }) {
  const [deckData, setDeckData] = useState(deck);
  const [activeTab, setActiveTab] = useState('stats'); // stats | cards | changelog
  const [viewMode, setViewMode] = useState('list'); // list | grid
  const [history, setHistory] = useState([]);
  const [cards, setCards] = useState([]);
  const [changelog, setChangelog] = useState(
    Array.isArray(deck.changelog_json) ? deck.changelog_json : []
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [statusMsg, setStatusMsg] = useState('');

  // Quick session logging
  const [showLogModal, setShowLogModal] = useState(false);

  // Chart controls
  const [chartMode, setChartMode] = useState('cumulative');
  const [chartRange, setChartRange] = useState(0);

  // Scryfall card search
  const [cardSearch, setCardSearch] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchingCards, setSearchingCards] = useState(false);

  // Hover preview & modals
  const [hoverCard, setHoverCard] = useState(null);
  const [selectedCard, setSelectedCard] = useState(null);
  const [showCommanderPicker, setShowCommanderPicker] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [exportModalData, setExportModalData] = useState(null);

  const isCommanderFormat = /commander|brawl|edh/i.test(deckData.type || '');
  const commandersList = useMemo(() => cards.filter((c) => c.is_commander), [cards]);
  const commanderCi = useMemo(() => extractCommanderColorIdentity(cards), [cards]);

  const loadAll = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const [{ data: histData, error: histErr }, { data: cardsData, error: cardsErr }] =
        await Promise.all([
          supabase
            .from('deck_history')
            .select('id, played_on, match, win, notes, created_at')
            .eq('deck_id', deck.id)
            .order('played_on', { ascending: false }),
          supabase
            .from('deck_cards')
            .select(
              'id, name, type_line, oracle_text, mana_cost, image_url, quantity, is_commander, scryfall_id'
            )
            .eq('deck_id', deck.id),
        ]);

      if (histErr) throw histErr;
      if (cardsErr) throw cardsErr;

      setHistory(histData || []);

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
          return {
            ...extra,
            ...c,
            foil: Boolean(extra.foil),
            is_proxy: Boolean(extra.is_proxy),
            price_eur: typeof extra.price_eur === 'number' ? extra.price_eur : null,
          };
        });
      } else if (Array.isArray(deck.cards_json) && deck.cards_json.length > 0) {
        merged = deck.cards_json;
      }

      setCards(merged);
      setChangelog(Array.isArray(deck.changelog_json) ? deck.changelog_json : []);
    } catch (err) {
      setError(err.message || 'Error loading deck.');
    } finally {
      setLoading(false);
    }
  }, [deck.id]);

  useEffect(() => {
    setDeckData(deck);
  }, [deck]);

  useEffect(() => {
    loadAll();
  }, [loadAll]);

  useEffect(() => {
    if (!statusMsg) return;
    const t = setTimeout(() => setStatusMsg(''), 5000);
    return () => clearTimeout(t);
  }, [statusMsg]);

  // Fetch missing prices from Scryfall
  useEffect(() => {
    const missing = cards.filter((c) => c.price_eur === null || c.price_eur === undefined);
    if (missing.length === 0) return;

    let cancelled = false;
    async function fetchMissingPrices() {
      const identifiers = missing.slice(0, 75).map((c) =>
        c.scryfall_id ? { id: c.scryfall_id } : { name: c.name }
      );
      try {
        const res = await fetch('https://api.scryfall.com/cards/collection', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifiers }),
        });
        if (!res.ok) return;
        const json = await res.json();
        const foundById = new Map();
        const foundByName = new Map();
        for (const sc of json.data || []) {
          foundById.set(sc.id, sc);
          foundByName.set(String(sc.name || '').toLowerCase(), sc);
        }

        if (!cancelled) {
          setCards((prev) =>
            prev.map((c) => {
              if (typeof c.price_eur === 'number') return c;
              const sc =
                (c.scryfall_id && foundById.get(c.scryfall_id)) ||
                foundByName.get(String(c.name || '').toLowerCase());
              if (!sc) return c;
              const pr = extractScryfallPrice(sc, Boolean(c.foil));
              return {
                ...c,
                price_eur: pr ?? 0,
                color_identity: c.color_identity || sc.color_identity || [],
                set: c.set || (sc.set || '').toLowerCase(),
                set_name: c.set_name || sc.set_name || '',
                collector_number: c.collector_number || sc.collector_number || '',
              };
            })
          );
        }
      } catch {
        // ignore
      }
    }
    fetchMissingPrices();
    return () => {
      cancelled = true;
    };
  }, [cards.length]);

  // Scryfall search
  useEffect(() => {
    const q = cardSearch.trim();
    if (q.length < 2) {
      setSearchResults([]);
      return;
    }
    const t = setTimeout(async () => {
      setSearchingCards(true);
      try {
        let finalQuery = q;
        if (isCommanderFormat && commanderCi.length > 0) {
          const ciToken =
            commanderCi.length === 1 && commanderCi[0] === 'C'
              ? 'id<=c'
              : `id<=${commanderCi.join('').toLowerCase()}`;
          finalQuery = `${q} ${ciToken}`;
        }

        const resp = await fetch(
          `https://api.scryfall.com/cards/search?q=${encodeURIComponent(finalQuery)}&unique=cards`
        );
        if (!resp.ok) {
          setSearchResults([]);
          return;
        }
        const json = await resp.json();
        setSearchResults(json.data || []);
      } catch {
        setSearchResults([]);
      } finally {
        setSearchingCards(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [cardSearch, isCommanderFormat, commanderCi]);

  // Group changelog by day (compatible with desktop timestamp and web date)
  const groupedChangelog = useMemo(() => {
    const map = new Map();
    changelog.forEach((entry, origIdx) => {
      const { day, time } = extractLogDateAndTime(entry);
      const dayKey = day || 'Unknown date';
      if (!map.has(dayKey)) {
        map.set(dayKey, {
          day: dayKey,
          times: [],
          added: [],
          removed: [],
          updated: [],
          origIndices: [],
        });
      }
      const grp = map.get(dayKey);
      if (time) grp.times.push(time);
      if (Array.isArray(entry.added)) grp.added.push(...entry.added);
      if (Array.isArray(entry.removed)) grp.removed.push(...entry.removed);
      if (Array.isArray(entry.changed)) grp.updated.push(...entry.changed);
      if (Array.isArray(entry.updated)) grp.updated.push(...entry.updated);
      grp.origIndices.push(origIdx);
    });

    return Array.from(map.values()).sort((a, b) => b.day.localeCompare(a.day));
  }, [changelog]);

  async function recordChangelog({ added = [], removed = [], updated = [] }) {
    const day = todayIso();
    const time = nowTimeStr();

    const nextLog = [...changelog];
    const todayIdx = nextLog.findIndex((e) => extractLogDateAndTime(e).day === day);

    if (todayIdx >= 0) {
      const existing = { ...nextLog[todayIdx] };
      existing.timestamp = `${day} ${time}`;
      existing.date = day;
      existing.time = time;
      existing.added = [...(existing.added || []), ...added];
      existing.removed = [...(existing.removed || []), ...removed];
      existing.changed = [...(existing.changed || []), ...updated];
      nextLog[todayIdx] = existing;
    } else {
      nextLog.unshift({
        id: `${day}-${Date.now()}`,
        timestamp: `${day} ${time}`,
        date: day,
        time,
        added,
        removed,
        changed: updated,
      });
    }

    setChangelog(nextLog);
    const updatedDeck = { ...deckData, changelog_json: nextLog };
    setDeckData(updatedDeck);
    onDeckUpdated?.(updatedDeck);

    await supabase
      .from('decks')
      .update({ changelog_json: nextLog })
      .eq('id', deckData.id)
      .eq('owner_id', user.id);
  }

  async function handleDeleteChangelogDay(origIndices) {
    const toDrop = new Set(origIndices);
    const nextLog = changelog.filter((_, i) => !toDrop.has(i));
    setChangelog(nextLog);
    const updatedDeck = { ...deckData, changelog_json: nextLog };
    setDeckData(updatedDeck);
    onDeckUpdated?.(updatedDeck);

    await supabase
      .from('decks')
      .update({ changelog_json: nextLog })
      .eq('id', deckData.id)
      .eq('owner_id', user.id);
  }

  // Aggregated stats
  const stats = useMemo(() => {
    let matches = 0;
    let wins = 0;
    for (const r of history) {
      const m = Math.max(0, Number(r.match || 0));
      const w = Math.max(0, Math.min(Number(r.win || 0), m));
      matches += m;
      wins += w;
    }
    const losses = Math.max(0, matches - wins);
    const winrate = matches > 0 ? (wins / matches) * 100 : null;
    return { matches, wins, losses, winrate };
  }, [history]);

  // Card count, total price, and grouping
  const { totalCards, totalPrice, groupedCards } = useMemo(() => {
    let total = 0;
    let sumEur = 0;
    const groups = new Map();

    if (isCommanderFormat) {
      groups.set('Commander', []);
    }

    for (const c of cards) {
      const qty = Math.max(1, Number(c.quantity || 1));
      total += qty;
      if (!c.is_proxy && typeof c.price_eur === 'number') {
        sumEur += c.price_eur * qty;
      }
      const cat = getCardCategory(c);
      if (!groups.has(cat)) groups.set(cat, []);
      groups.get(cat).push(c);
    }

    const ordered = CATEGORY_ORDER.filter((cat) => groups.has(cat)).map((cat) => {
      const list = groups
        .get(cat)
        .slice()
        .sort((a, b) => String(a.name || '').localeCompare(String(b.name || ''), 'en'));
      const count = list.reduce((s, c) => s + Math.max(1, Number(c.quantity || 1)), 0);
      return { category: cat, count, list };
    });

    return { totalCards: total, totalPrice: sumEur, groupedCards: ordered };
  }, [cards, isCommanderFormat]);

  async function syncCardsJson(nextCards) {
    const payload = nextCards.map((c) => ({
      name: c.name,
      quantity: Math.max(1, Number(c.quantity || 1)),
      type_line: c.type_line || '',
      mana_cost: c.mana_cost || '',
      oracle_text: c.oracle_text || '',
      image_url: c.image_url || '',
      scryfall_id: c.scryfall_id || '',
      is_commander: Boolean(c.is_commander),
      color_identity: Array.isArray(c.color_identity) ? c.color_identity : [],
      foil: Boolean(c.foil),
      is_proxy: Boolean(c.is_proxy),
      price_eur: typeof c.price_eur === 'number' ? c.price_eur : null,
      set: c.set || '',
      set_name: c.set_name || '',
      collector_number: c.collector_number || '',
    }));
    await supabase
      .from('decks')
      .update({ cards_json: payload })
      .eq('id', deckData.id)
      .eq('owner_id', user.id);
  }

  async function handleSaveSession({ playedOn, matches, wins, notes }) {
  const m = Math.max(1, Number(matches || 1));
  const w = Math.max(0, Math.min(Number(wins || 0), m));
  setError('');
  setStatusMsg('');
  const { data, error: insErr } = await supabase
    .from('deck_history')
    .insert({
      deck_id: deckData.id,
      user_id: user.id,
      played_on: playedOn || todayIso(),
      match: m,
      win: w,
      notes: notes || null,
    })
    .select('id, played_on, match, win, notes, created_at')
    .single();

  if (insErr) {
    setError(insErr.message || 'Error saving session.');
    throw insErr;
  }
  setHistory((prev) => [data, ...prev]);
  setStatusMsg('Session added!');
}

  async function handleDeleteHistoryRow(rowId) {
    const { error: delErr } = await supabase.from('deck_history').delete().eq('id', rowId);
    if (delErr) {
      setError(delErr.message);
      return;
    }
    setHistory((prev) => prev.filter((r) => r.id !== rowId));
  }

  async function handleAddCard(sc) {
    setError('');
    const existing = cards.find(
      (c) =>
        (sc.id && c.scryfall_id === sc.id) ||
        String(c.name || '').toLowerCase() === String(sc.name || '').toLowerCase()
    );
    if (existing) {
      await handleChangeQty(existing, 1);
      setCardSearch('');
      setSearchResults([]);
      return;
    }

    const img =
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

    const row = {
      deck_id: deckData.id,
      scryfall_id: sc.id || '',
      name: sc.name || '',
      type_line: sc.type_line || '',
      oracle_text: ot,
      mana_cost: mc,
      image_url: img,
      quantity: 1,
      is_commander: false,
    };

    const { data, error: insErr } = await supabase
      .from('deck_cards')
      .insert(row)
      .select(
        'id, name, type_line, oracle_text, mana_cost, image_url, quantity, is_commander, scryfall_id'
      )
      .single();

    if (insErr) {
      setError(insErr.message);
      return;
    }

    const enriched = {
      ...(data || row),
      color_identity: sc.color_identity || [],
      foil: false,
      is_proxy: false,
      price_eur: extractScryfallPrice(sc, false) ?? 0,
      set: (sc.set || '').toLowerCase(),
      set_name: sc.set_name || '',
      collector_number: sc.collector_number || '',
    };

    const next = [...cards, enriched];
    setCards(next);
    setCardSearch('');
    setSearchResults([]);
    await syncCardsJson(next);
    await recordChangelog({ added: [sc.name] });
  }

  // Save Commander + Partner (1 or 2 slots)
  async function handleSaveCommanders(chosenSlots) {
    setError('');
    const chosenNames = new Set(chosenSlots.map((s) => String(s.name || '').toLowerCase()));
    let next = [...cards];
    const addedLog = [];
    const updatedLog = [];

    // Demote old commanders no longer selected
    for (let i = 0; i < next.length; i++) {
      const c = next[i];
      if (c.is_commander && !chosenNames.has(String(c.name || '').toLowerCase())) {
        if (c.id) {
          await supabase.from('deck_cards').update({ is_commander: false }).eq('id', c.id);
        }
        next[i] = { ...c, is_commander: false };
        updatedLog.push(`Removed Commander role: ${c.name}`);
      }
    }

    for (const slotObj of chosenSlots) {
      if (!slotObj._fromScryfall) continue;
      const sc = slotObj.sc;
      const img =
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

      const existingIdx = next.findIndex(
        (c) =>
          (sc.id && c.scryfall_id === sc.id) ||
          String(c.name || '').toLowerCase() === String(sc.name || '').toLowerCase()
      );

      if (existingIdx >= 0) {
        const ex = next[existingIdx];
        if (ex.id) {
          await supabase
            .from('deck_cards')
            .update({ is_commander: true, quantity: 1 })
            .eq('id', ex.id);
        }
        next[existingIdx] = {
          ...ex,
          is_commander: true,
          quantity: 1,
          color_identity: sc.color_identity || ex.color_identity || [],
        };
        updatedLog.push(`Set Commander: ${sc.name}`);
      } else {
        const newRow = {
          deck_id: deckData.id,
          scryfall_id: sc.id || '',
          name: sc.name || '',
          type_line: sc.type_line || '',
          oracle_text: ot,
          mana_cost: mc,
          image_url: img,
          quantity: 1,
          is_commander: true,
        };
        const { data, error: insErr } = await supabase
          .from('deck_cards')
          .insert(newRow)
          .select(
            'id, name, type_line, oracle_text, mana_cost, image_url, quantity, is_commander, scryfall_id'
          )
          .single();
        if (insErr) {
          setError(insErr.message);
          continue;
        }
        next.unshift({
          ...(data || newRow),
          card_image_url: img,
          color_identity: sc.color_identity || [],
          foil: false,
          is_proxy: false,
          price_eur: extractScryfallPrice(sc, false) ?? 0,
          set: (sc.set || '').toLowerCase(),
          set_name: sc.set_name || '',
          collector_number: sc.collector_number || '',
        });
        addedLog.push(sc.name);
      }
    }

    setCards(next);
    await syncCardsJson(next);
    if (addedLog.length || updatedLog.length) {
      await recordChangelog({ added: addedLog, updated: updatedLog });
    }
  }

  // Import list from Moxfield / Archidekt / ManaBox
  async function handleImportDecklist(parsedItems, mode) {
    const foundMap = new Map();

    function registerCardInMap(sc, extraAlias = '') {
      if (!sc) return;
      const keys = new Set();
      if (sc.name) {
        keys.add(sc.name.toLowerCase());
        if (sc.name.includes(' // ')) {
          keys.add(sc.name.replace(/\s*\/\/\s*/g, ' / ').toLowerCase());
          keys.add(sc.name.replace(/\s*\/\/\s*/g, '/').toLowerCase());
          keys.add(sc.name.split(' // ')[0].trim().toLowerCase());
        }
      }
      if (sc.flavor_name) {
        keys.add(sc.flavor_name.toLowerCase());
        if (sc.flavor_name.includes(' // ')) {
          keys.add(sc.flavor_name.replace(/\s*\/\/\s*/g, ' / ').toLowerCase());
          keys.add(sc.flavor_name.replace(/\s*\/\/\s*/g, '/').toLowerCase());
          keys.add(sc.flavor_name.split(' // ')[0].trim().toLowerCase());
        }
      }
      if (Array.isArray(sc.card_faces)) {
        for (const face of sc.card_faces) {
          if (face?.name) keys.add(face.name.toLowerCase());
          if (face?.flavor_name) keys.add(face.flavor_name.toLowerCase());
        }
      }
      if (extraAlias) {
        keys.add(extraAlias.toLowerCase());
      }
      for (const k of keys) {
        if (k) foundMap.set(k, sc);
      }
    }

    // 1. Ricerca massiva su Scryfall (/cards/collection)
    for (let i = 0; i < parsedItems.length; i += 75) {
      const chunk = parsedItems.slice(i, i + 75);
      const identifiers = chunk.map((item) =>
        item.setCode && item.collectorNum
          ? { set: item.setCode, collector_number: item.collectorNum }
          : { name: item.name }
      );
      const res = await fetch('https://api.scryfall.com/cards/collection', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifiers }),
      });
      if (!res.ok) throw new Error('Error in Scryfall response.');
      const json = await res.json();
      for (const sc of json.data || []) {
        registerCardInMap(sc);
      }
    }

    // 2. Fallback per reskin / Universes Beyond (es. Princess Sarah (FCA)) o nomi non trovati nel batch
    const missingItems = parsedItems.filter(
      (item) => !foundMap.has(item.name.toLowerCase())
    );

    for (const item of missingItems) {
      if (foundMap.has(item.name.toLowerCase())) continue;

      let resolved = null;
      const queries = [];
      if (item.setCode) {
        queries.push(
          `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(item.name)}&set=${encodeURIComponent(item.setCode)}`
        );
      }
      queries.push(
        `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(item.name)}`
      );

      for (const url of queries) {
        try {
          const r = await fetch(url);
          if (r.ok) {
            resolved = await r.json();
            break;
          }
        } catch {
          // passa al tentativo successivo
        }
      }

      if (!resolved) {
        try {
          const flavorQ = item.setCode
            ? `flavor:"${item.name}" set:${item.setCode}`
            : `flavor:"${item.name}"`;
          const r = await fetch(
            `https://api.scryfall.com/cards/search?q=${encodeURIComponent(flavorQ)}&unique=prints`
          );
          if (r.ok) {
            const j = await r.json();
            if (Array.isArray(j.data) && j.data.length > 0) {
              resolved = j.data[0];
            }
          }
        } catch {
          // ignora
        }
      }

      if (resolved) {
        registerCardInMap(resolved, item.name);
      }
    }

    let nextCards = mode === 'replace' ? [] : [...cards];
    if (mode === 'replace') {
      const { error: delErr } = await supabase
        .from('deck_cards')
        .delete()
        .eq('deck_id', deckData.id);
      if (delErr) throw delErr;
    }

    const toUpsertMap = new Map();
    const addedNames = [];
    const notFoundNames = [];

    for (const item of parsedItems) {
      const sc = foundMap.get(item.name.toLowerCase());
      if (!sc || !sc.id) {
        notFoundNames.push(item.name);
        continue;
      }

      const img =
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

      if (toUpsertMap.has(sc.id)) {
        toUpsertMap.get(sc.id).dbRow.quantity += item.qty;
        continue;
      }

      const existingIdx = nextCards.findIndex(
        (c) =>
          (c.scryfall_id && c.scryfall_id === sc.id) ||
          String(c.name || '').toLowerCase() === sc.name.toLowerCase()
      );

      if (existingIdx >= 0) {
        const newQty = Math.max(1, Number(nextCards[existingIdx].quantity || 1)) + item.qty;
        nextCards[existingIdx] = { ...nextCards[existingIdx], quantity: newQty };
        if (nextCards[existingIdx].id) {
          const { error: upErr } = await supabase
            .from('deck_cards')
            .update({ quantity: newQty })
            .eq('id', nextCards[existingIdx].id);
          if (upErr) throw upErr;
        }
        addedNames.push(item.qty > 1 ? `${item.qty}x ${sc.name}` : sc.name);
      } else {
        const dbRow = {
          deck_id: deckData.id,
          scryfall_id: sc.id,
          name: sc.name || '',
          type_line: sc.type_line || '',
          oracle_text: ot,
          mana_cost: mc,
          image_url: img,
          quantity: item.qty,
          is_commander: Boolean(item.isCommander),
        };
        toUpsertMap.set(sc.id, {
          dbRow,
          meta: {
            color_identity: sc.color_identity || [],
            foil: Boolean(item.isFoil),
            finish: item.finish || (item.isFoil ? 'foil' : 'nonfoil'),
            is_proxy: Boolean(item.isProxy),
            price_eur: extractScryfallPrice(sc, Boolean(item.isFoil)) ?? 0,
            set: (sc.set || '').toLowerCase(),
            set_name: sc.set_name || '',
            collector_number: sc.collector_number || '',
          },
        });
        addedNames.push(item.qty > 1 ? `${item.qty}x ${sc.name}` : sc.name);
      }
    }

    const toUpsertList = Array.from(toUpsertMap.values());
    if (toUpsertList.length > 0) {
      const { data: upserted, error: upErr } = await supabase
        .from('deck_cards')
        .upsert(
          toUpsertList.map((x) => x.dbRow),
          { onConflict: 'deck_id,scryfall_id' }
        )
        .select(
          'id, name, type_line, oracle_text, mana_cost, image_url, quantity, is_commander, scryfall_id'
        );
      if (upErr) throw upErr;

      for (const row of upserted || []) {
        const meta = toUpsertMap.get(row.scryfall_id)?.meta || {};
        const idx = nextCards.findIndex((c) => c.scryfall_id === row.scryfall_id);
        if (idx >= 0) {
          nextCards[idx] = { ...nextCards[idx], ...row, ...meta };
        } else {
          nextCards.push({ ...row, ...meta });
        }
      }
    }

    if (addedNames.length === 0 && notFoundNames.length > 0) {
      throw new Error(`Cards not found on Scryfall: ${notFoundNames.join(', ')}`);
    }

    setCards(nextCards);
    await syncCardsJson(nextCards);
    if (addedNames.length > 0) {
      await recordChangelog({ added: addedNames });
    }

    if (notFoundNames.length > 0) {
      return `Imported ${addedNames.length} cards (not found: ${notFoundNames.join(', ')})`;
    }
    return `Successfully imported ${addedNames.length} cards!`;
  }

  async function handleChangeQty(card, delta) {
    const cur = Math.max(1, Number(card.quantity || 1));
    const nextQty = Math.max(1, cur + delta);
    if (nextQty === cur) return;

    if (card.id) {
      const { error: upErr } = await supabase
        .from('deck_cards')
        .update({ quantity: nextQty })
        .eq('id', card.id);
      if (upErr) {
        setError(upErr.message);
        return;
      }
    }

    const next = cards.map((c) => (c === card ? { ...c, quantity: nextQty } : c));
    setCards(next);
    if (selectedCard === card) setSelectedCard({ ...card, quantity: nextQty });
    await syncCardsJson(next);
    await recordChangelog({ updated: [`${card.name}: ${cur} -> ${nextQty}`] });
  }

  async function handleRemoveCard(card) {
    if (!window.confirm(`Remove "${card.name}" from the deck?`)) return;
    if (card.id) {
      const { error: delErr } = await supabase.from('deck_cards').delete().eq('id', card.id);
      if (delErr) {
        setError(delErr.message);
        return;
      }
    }
    const next = cards.filter((c) => c !== card);
    setCards(next);
    setSelectedCard(null);
    await syncCardsJson(next);
    const qty = Math.max(1, Number(card.quantity || 1));
    await recordChangelog({ removed: [qty > 1 ? `${qty}x ${card.name}` : card.name] });
  }

  async function handleUpdateCardMeta(card, updates) {
    if (card.id && (updates.scryfall_id || updates.image_url)) {
      await supabase
        .from('deck_cards')
        .update({
          scryfall_id: updates.scryfall_id || card.scryfall_id,
          image_url: updates.image_url || card.image_url,
        })
        .eq('id', card.id);
    }

    const next = cards.map((c) => (c === card ? { ...c, ...updates } : c));
    setCards(next);
    await syncCardsJson(next);
  }

  async function handleRenameDeck() {
    const nextName = window.prompt('New deck name:', deckData.name);
    if (!nextName || !nextName.trim() || nextName.trim() === deckData.name) return;
    const trimmed = nextName.trim();
    const { error: upErr } = await supabase
      .from('decks')
      .update({ name: trimmed })
      .eq('id', deckData.id)
      .eq('owner_id', user.id);

    if (upErr) {
      setError(upErr.message);
      return;
    }
    const updated = { ...deckData, name: trimmed };
    setDeckData(updated);
    onDeckUpdated?.(updated);
  }

  async function handleDeleteDeck() {
    if (!window.confirm(`Permanently delete the deck "${deckData.name}"?`)) return;
    const { error: delErr } = await supabase
      .from('decks')
      .delete()
      .eq('id', deckData.id)
      .eq('owner_id', user.id);

    if (delErr) {
      setError(delErr.message);
      return;
    }
    onDeckDeleted?.(deckData.id);
    onBack();
  }

  function handleOpenExportCurrent() {
    const safeName = String(deckData.name || 'deck').replace(/[^a-z0-9_-]+/gi, '_');
    setExportModalData({
      title: `Export List — ${deckData.name}`,
      filename: `${safeName}.txt`,
      content: formatDecklistText(cards),
    });
  }

  function handleOpenExportForDay(dayYmd) {
    const snapshot = reconstructDeckAtDate(cards, changelog, dayYmd);
    const safeName = String(deckData.name || 'deck').replace(/[^a-z0-9_-]+/gi, '_');
    setExportModalData({
      title: `List from ${dayYmd} — ${deckData.name}`,
      filename: `${safeName}_${dayYmd}.txt`,
      content: formatDecklistText(snapshot),
    });
  }
  async function handleShareDeck() {
    setError('');
    setStatusMsg('');
    if (!deckData.share_enabled) {
      const { error: upErr } = await supabase
        .from('decks')
        .update({ share_enabled: true })
        .eq('id', deckData.id)
        .eq('owner_id', user.id);

      if (upErr) {
        setError('Error enabling share link: ' + upErr.message);
        return;
      }
      const updated = { ...deckData, share_enabled: true };
      setDeckData(updated);
      onDeckUpdated?.(updated);
    }

    const shareUrl = `${window.location.origin}/deck/${deckData.id}`;
    try {
      await navigator.clipboard.writeText(shareUrl);
      setStatusMsg('Share link copied to clipboard!');
    } catch {
      window.prompt('Copy this share link:', shareUrl);
    }
  }

  return (
    <div className="ms-page">
      <div className="ms-detail-topbar">
        <button type="button" className="ms-btn-ghost" onClick={onBack}>
          ← My Decks
        </button>
        <div className="ms-header-actions">
          <button type="button" className="ms-btn-ghost" onClick={handleShareDeck}>
            Share Link
          </button>
          <button type="button" className="ms-btn-ghost" onClick={handleRenameDeck}>
            Rename
          </button>
          <button type="button" className="ms-btn-danger" onClick={handleDeleteDeck}>
            Delete
          </button>
        </div>
      </div>

      {/* Hero Banner */}
      <section className="ms-detail-hero">
        {deckData.bg_image_url && (
          <img
            src={deckData.bg_image_url}
            alt=""
            className="ms-detail-hero-bg"
            style={{
              objectPosition: `center ${Math.round((deckData.bg_offset_y ?? 0.5) * 100)}%`,
            }}
          />
        )}
        <div className="ms-detail-hero-gradient" />
        <div
          className="ms-detail-hero-content"
          style={{
            display: 'flex',
            flexDirection: 'row',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            flexWrap: 'wrap',
            gap: 16,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <div className="ms-deck-title-with-ci">
              <h1>{deckData.name}</h1>
              <ColorIdentityPips colors={commanderCi} size={21} />
            </div>
            <div className="ms-detail-hero-meta">
              <span className="ms-format-badge">{deckData.type || 'Other'}</span>
              <span className="ms-count-pill">{totalCards} cards</span>
              {totalPrice > 0 && (
                <span className="ms-price-pill">€ {totalPrice.toFixed(2)}</span>
              )}
              {stats.matches > 0 && (
                <span className="ms-deck-stats">
                  {stats.wins}W - {stats.losses}L{' '}
                  <strong className={stats.winrate >= 50 ? 'ms-text-green' : 'ms-text-red'}>
                    ({stats.winrate.toFixed(1)}%)
                  </strong>
                </span>
              )}
            </div>
          </div>

          <button
            type="button"
            className="ms-btn-primary"
            onClick={() => setShowLogModal(true)}
          >
            + Log Session
          </button>
        </div>
      </section>

      {error && <div className="ms-alert-error">{error}</div>}
      {statusMsg && (
        <div
          style={{
            position: 'fixed',
            bottom: 24,
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 1000,
            background: '#14532d',
            color: '#f0fdf4',
            border: '1px solid #22c55e',
            padding: '10px 22px',
            borderRadius: 10,
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
            fontWeight: 600,
            fontSize: '0.9rem',
            pointerEvents: 'none',
          }}
        >
          {statusMsg}
        </div>
      )}

      

      {/* Tabs */}
      <div className="ms-folder-tabs">
        <button
          type="button"
          className={`ms-folder-tab ${activeTab === 'stats' ? 'active' : ''}`}
          onClick={() => setActiveTab('stats')}
        >
          Stats &amp; History
        </button>
        <button
          type="button"
          className={`ms-folder-tab ${activeTab === 'cards' ? 'active' : ''}`}
          onClick={() => setActiveTab('cards')}
        >
          Card List ({totalCards})
        </button>
        <button
          type="button"
          className={`ms-folder-tab ${activeTab === 'changelog' ? 'active' : ''}`}
          onClick={() => setActiveTab('changelog')}
        >
          Changelog ({groupedChangelog.length})
        </button>
      </div>

      {loading ? (
        <div className="ms-empty-state">Loading deck data...</div>
      ) : activeTab === 'stats' ? (
        <div className="ms-detail-stats-layout">
          <div className="ms-stats-top-grid" style={{ alignItems: 'stretch' }}>
            <div className="ms-panel ms-donut-panel" style={{ justifyContent: 'center' }}>
              <h3>Win/Loss Summary</h3>
              <WinLossDonut wins={stats.wins} losses={stats.losses} />
              <div className="ms-mini-kpis">
                <div>
                  <span className="ms-muted">Matches</span>
                  <strong>{stats.matches}</strong>
                </div>
                <div>
                  <span className="ms-muted">Wins</span>
                  <strong className="ms-text-green">{stats.wins}</strong>
                </div>
                <div>
                  <span className="ms-muted">Losses</span>
                  <strong className="ms-text-red">{stats.losses}</strong>
                </div>
              </div>
            </div>

            <div className="ms-panel">
              <div className="ms-panel-header">
                <h3>Winrate Trend</h3>
                <div className="ms-chart-controls">
                  <select
                    className="ms-select ms-select-sm"
                    value={chartRange}
                    onChange={(e) => setChartRange(Number(e.target.value))}
                  >
                    <option value={0}>All Time</option>
                    <option value={30}>Last 30d</option>
                    <option value={90}>Last 90d</option>
                  </select>
                  <select
                    className="ms-select ms-select-sm"
                    value={chartMode}
                    onChange={(e) => setChartMode(e.target.value)}
                  >
                    <option value="cumulative">Cumulative</option>
                    <option value="daily">Daily</option>
                  </select>
                </div>
              </div>
              <WinrateTrendChart
                history={history}
                mode={chartMode}
                rangeDays={chartRange}
                changelog={changelog}
                onClickModDay={() => setActiveTab('changelog')}
              />
            </div>
          </div>

          <div className="ms-panel">
            <h3>Session Calendar</h3>
            <SessionHistoryCalendar history={history} onDeleteRow={handleDeleteHistoryRow} />
          </div>
        </div>
      ) : activeTab === 'changelog' ? (
        <div className="ms-panel">
          <div className="ms-panel-header">
            <h3>Deck Changelog</h3>
            <span className="ms-muted">
              Export the exact decklist as it was on each edit date.
            </span>
          </div>

          {groupedChangelog.length === 0 ? (
            <div className="ms-empty-state">
              No edits recorded yet. Add, remove, or modify cards to populate the changelog.
            </div>
          ) : (
            <div className="ms-changelog-list">
              {groupedChangelog.map((grp) => (
                <div key={grp.day} className="ms-changelog-card">
                  <div className="ms-changelog-card-head">
                    <div>
                      <strong>{grp.day}</strong>
                      {grp.times.length > 0 && (
                        <span className="ms-muted"> · {grp.times[0]}</span>
                      )}
                    </div>
                    <div className="ms-header-actions">
                      <button
                        type="button"
                        className="ms-btn-ghost ms-btn-sm"
                        onClick={() => handleOpenExportForDay(grp.day)}
                      >
                        Export List
                      </button>
                      <button
                        type="button"
                        className="ms-btn-ghost ms-btn-sm"
                        onClick={() => handleDeleteChangelogDay(grp.origIndices)}
                      >
                        Delete
                      </button>
                    </div>
                  </div>

                  {grp.added.length > 0 && (
                    <div className="ms-cl-line ms-cl-added">+ {grp.added.join(', ')}</div>
                  )}
                  {grp.removed.length > 0 && (
                    <div className="ms-cl-line ms-cl-removed">− {grp.removed.join(', ')}</div>
                  )}
                  {grp.updated.length > 0 && (
                    <div className="ms-cl-line ms-cl-updated">~ {grp.updated.join(', ')}</div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className={viewMode === 'list' ? 'ms-cards-tab-layout' : 'ms-cards-grid-full'}>
          <div className="ms-cards-main">
            {/* Search bar + Import / Export + List/Grid toggle */}
            <div className="ms-panel ms-add-card-box">
              <div className="ms-cards-toolbar-row">
                <input
                  type="text"
                  className="ms-input ms-search-input"
                  placeholder={
                    isCommanderFormat && commanderCi.length > 0
                      ? `Search card on Scryfall (identity ${commanderCi.join('')} only)...`
                      : 'Search a card on Scryfall to add to the deck...'
                  }
                  value={cardSearch}
                  onChange={(e) => setCardSearch(e.target.value)}
                />
                <button
                  type="button"
                  className="ms-btn-ghost ms-btn-sm"
                  onClick={() => setShowImportModal(true)}
                >
                  Import
                </button>
                <button
                  type="button"
                  className="ms-btn-ghost ms-btn-sm"
                  onClick={handleOpenExportCurrent}
                  disabled={cards.length === 0}
                >
                  Export
                </button>
                <div className="ms-view-toggle">
                  <button
                    type="button"
                    className={`ms-view-btn ${viewMode === 'list' ? 'active' : ''}`}
                    onClick={() => setViewMode('list')}
                  >
                    List
                  </button>
                  <button
                    type="button"
                    className={`ms-view-btn ${viewMode === 'grid' ? 'active' : ''}`}
                    onClick={() => setViewMode('grid')}
                  >
                    Grid
                  </button>
                </div>
              </div>

              {searchingCards && <span className="ms-muted">Searching Scryfall...</span>}

              {searchResults.length > 0 && (
                <div className="ms-search-visual-grid">
                  {searchResults.map((sc) => {
                    const img =
                      sc.image_uris?.normal || sc.card_faces?.[0]?.image_uris?.normal || '';
                    const pr = extractScryfallPrice(sc, false);
                    return (
                      <button
                        key={sc.id}
                        type="button"
                        className="ms-search-grid-tile"
                        onClick={() => handleAddCard(sc)}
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
                        <div className="ms-grid-tile-price">
                          {pr !== null ? `€ ${pr.toFixed(2)}` : '—'}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {groupedCards.length === 0 ? (
              <div className="ms-empty-state">
                This deck has no cards yet. Use the bar above to add some or import a list!
              </div>
            ) : viewMode === 'list' ? (
              <div className="ms-decklist-masonry">
                {groupedCards.map((sec) => (
                  <div key={sec.category} className="ms-panel ms-cat-card">
                    <div className="ms-cat-header">
                      <div className="ms-cat-header-left">
                        <h4>{sec.category}</h4>
                        {sec.category === 'Commander' && (
                          <button
                            type="button"
                            className="ms-btn-ghost ms-btn-xs"
                            onClick={() => setShowCommanderPicker(true)}
                          >
                            {sec.list.length > 0 ? 'Change / Partner' : '+ Set'}
                          </button>
                        )}
                      </div>
                      <span className="ms-count-pill">{sec.count}</span>
                    </div>

                    {sec.list.length === 0 && sec.category === 'Commander' ? (
                      <p className="ms-muted" style={{ fontSize: '0.84rem' }}>
                        No commander set.
                      </p>
                    ) : (
                      <div className="ms-cat-list">
                        {sec.list.map((c, idx) => {
                          const qty = Math.max(1, Number(c.quantity || 1));
                          const rowPrice =
                            !c.is_proxy && typeof c.price_eur === 'number'
                              ? c.price_eur * qty
                              : null;

                          return (
                            <div
                              key={c.id || `${c.name}-${idx}`}
                              className="ms-deck-card-row"
                              onMouseEnter={() => setHoverCard(c)}
                              onClick={() => setSelectedCard(c)}
                            >
                              <span className="ms-deck-card-name-txt">
                                {qty > 1 ? <strong className="ms-qty-prefix">{qty}x </strong> : null}
                                {c.name}
                                {c.is_proxy && <span className="ms-proxy-pill">PROXY</span>}
                              </span>
                              <div className="ms-card-row-right">
                                <ManaSymbols cost={c.mana_cost} size={15} />
                                <span className="ms-card-row-price">
                                  {c.is_proxy
                                    ? '—'
                                    : rowPrice !== null
                                    ? `€ ${rowPrice.toFixed(2)}`
                                    : ''}
                                </span>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="ms-deckgrid-sections">
                {groupedCards.map((sec) => (
                  <div key={sec.category} className="ms-panel">
                    <div className="ms-cat-header">
                      <div className="ms-cat-header-left">
                        <h4>{sec.category}</h4>
                        {sec.category === 'Commander' && (
                          <button
                            type="button"
                            className="ms-btn-ghost ms-btn-xs"
                            onClick={() => setShowCommanderPicker(true)}
                          >
                            {sec.list.length > 0 ? 'Change / Partner' : '+ Set'}
                          </button>
                        )}
                      </div>
                      <span className="ms-count-pill">{sec.count}</span>
                    </div>

                    {sec.list.length === 0 && sec.category === 'Commander' ? (
                      <p className="ms-muted">No commander set.</p>
                    ) : (
                      <div className="ms-deck-visual-grid">
                        {sec.list.map((c, idx) => {
                          const qty = Math.max(1, Number(c.quantity || 1));
                          const img = toNormalImage(c.card_image_url || c.image_url || '');
                          const rowPrice =
                            !c.is_proxy && typeof c.price_eur === 'number'
                              ? c.price_eur * qty
                              : null;

                          return (
                            <div
                              key={c.id || `${c.name}-${idx}`}
                              className="ms-deck-grid-tile"
                              onClick={() => setSelectedCard(c)}
                            >
                              <div className={`ms-deck-grid-art ${c.foil ? 'foil-sheen' : ''}`}>
                                {img ? (
                                  <img src={img} alt={c.name} loading="lazy" />
                                ) : (
                                  <div className="ms-hover-placeholder">{c.name}</div>
                                )}
                                {qty > 1 && <span className="ms-grid-qty-badge">{qty}x</span>}
                                {c.is_proxy && (
                                  <span className="ms-proxy-badge-overlay">PROXY</span>
                                )}
                              </div>
                              <div className="ms-grid-tile-name" title={c.name}>
                                {c.name}
                              </div>
                              <div className="ms-grid-tile-price">
                                {c.is_proxy
                                  ? 'Proxy'
                                  : rowPrice !== null
                                  ? `€ ${rowPrice.toFixed(2)}`
                                  : '—'}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {viewMode === 'list' && (
            <aside className="ms-card-hover-sidebar">
              <div className="ms-panel ms-hover-box">
                <div className="ms-section-mini-label">Card Preview</div>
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
                      <div className="ms-hover-price-row">
                        <span className="ms-muted">Price:</span>
                        <strong className="ms-price-green">
                          {hoverCard.is_proxy
                            ? 'Proxy'
                            : typeof hoverCard.price_eur === 'number'
                            ? `€ ${hoverCard.price_eur.toFixed(2)}`
                            : 'N/A'}
                        </strong>
                      </div>
                      {hoverCard.oracle_text && (
                        <p className="ms-hover-oracle">{hoverCard.oracle_text}</p>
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
          )}
        </div>
      )}

      {selectedCard && (
        <DeckCardModal
          card={selectedCard}
          onClose={() => setSelectedCard(null)}
          onChangeQty={handleChangeQty}
          onRemoveCard={handleRemoveCard}
          onUpdateCardMeta={handleUpdateCardMeta}
          onOpenCommanderPicker={() => setShowCommanderPicker(true)}
        />
      )}

      {showCommanderPicker && (
        <CommanderPickerModal
          currentCommanders={commandersList}
          onClose={() => setShowCommanderPicker(false)}
          onSaveCommanders={handleSaveCommanders}
        />
      )}

      {showImportModal && (
        <ImportDeckModal
          onClose={() => setShowImportModal(false)}
          onImport={handleImportDecklist}
        />
      )}

      {exportModalData && (
        <ExportDeckModal
          title={exportModalData.title}
          filename={exportModalData.filename}
          content={exportModalData.content}
          onClose={() => setExportModalData(null)}
        />
      )}
      {showLogModal && (
        <LogSessionModal
          deckName={deckData.name}
          onClose={() => setShowLogModal(false)}
          onSave={handleSaveSession}
        />
      )}
    </div>
  );
}