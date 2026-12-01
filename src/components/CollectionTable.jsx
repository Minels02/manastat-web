import { useEffect, useRef, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Eye,
  Minus,
  MoreVertical,
  Plus,
  Trash2,
} from "lucide-react";

const CONDITIONS = ["NM", "LP", "MP", "HP", "DMG"];
const LANGUAGES = ["EN", "IT", "DE", "FR", "ES", "JP", "PT", "KO", "RU", "ZHS"];

function getUnitPrice(it) {
  const raw = it.foil ? (it.price_eur_foil ?? it.price_eur) : (it.price_eur ?? it.price_eur_foil);
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isNaN(n) ? null : n;
}

function SortIcon({ colKey, sortConfig }) {
  if (sortConfig.key !== colKey) return <ArrowUpDown size={13} className="sort-ic muted" />;
  return sortConfig.dir === "asc"
    ? <ArrowUp size={13} className="sort-ic active" />
    : <ArrowDown size={13} className="sort-ic active" />;
}

export default function CollectionTable({
  cards,
  sortConfig,
  onSort,
  cardBindersMap,
  showSet = true,
  showBinder = true,
  onSelectCard,
  onOpenExpansion,
  onChangeQty,
  onUpdateMeta,
  onRemove,
}) {
  const [openMenuId, setOpenMenuId] = useState(null);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!openMenuId) return;
    function onDocClick(e) {
      if (menuRef.current && !menuRef.current.contains(e.target)) {
        setOpenMenuId(null);
      }
    }
    document.addEventListener("mousedown", onDocClick);
    return () => document.removeEventListener("mousedown", onDocClick);
  }, [openMenuId]);

  return (
    <div className="col-table-wrap">
      <table className="col-table">
        <thead>
          <tr>
            <th className="col-th-center" style={{ width: 76 }}>
              <button type="button" className="th-sort-btn center" onClick={() => onSort("qty")}>
                <span>Qty</span>
                <SortIcon colKey="qty" sortConfig={sortConfig} />
              </button>
            </th>
            <th>
              <button type="button" className="th-sort-btn" onClick={() => onSort("name")}>
                <span>Name</span>
                <SortIcon colKey="name" sortConfig={sortConfig} />
              </button>
            </th>
            {showSet && <th>Set</th>}
            {showBinder && <th>Binder</th>}
            <th className="col-th-center" style={{ width: 112 }}>
              <button type="button" className="th-sort-btn center" onClick={() => onSort("condition")}>
                <span>Condition</span>
                <SortIcon colKey="condition" sortConfig={sortConfig} />
              </button>
            </th>
            <th className="col-th-center" style={{ width: 112 }}>
              <button type="button" className="th-sort-btn center" onClick={() => onSort("language")}>
                <span>Language</span>
                <SortIcon colKey="language" sortConfig={sortConfig} />
              </button>
            </th>
            <th className="col-th-right" style={{ width: 96 }}>
              <button type="button" className="th-sort-btn right" onClick={() => onSort("price")}>
                <span>Price</span>
                <SortIcon colKey="price" sortConfig={sortConfig} />
              </button>
            </th>
            <th className="col-th-right" style={{ width: 96 }}>Total</th>
            <th style={{ width: 44 }} />
          </tr>
        </thead>

        <tbody>
          {cards.map((it) => {
            const qty = Math.max(1, Number(it.quantity || 1));
            const unitPrice = getUnitPrice(it);
            const totalPrice = unitPrice !== null ? unitPrice * qty : null;
            const binderNames = cardBindersMap.get(it.id) || [];
            const setCode = String(it.set_code || "").toUpperCase();
            const setName = it.set_name || setCode;
            const cond = it.condition || "NM";
            const lang = it.language || "EN";

            return (
              <tr key={it.id} className="col-tr">
                {/* Qty */}
                <td className="col-td-center">
                  <div className="tbl-qty-cell">
                    <button
                      type="button"
                      className="tbl-qty-step"
                      disabled={qty <= 1}
                      onClick={() => onChangeQty(it, -1)}
                      title="Riduci quantità"
                    >
                      −
                    </button>
                    <span className="tbl-qty-val">{qty}</span>
                    <button
                      type="button"
                      className="tbl-qty-step"
                      onClick={() => onChangeQty(it, 1)}
                      title="Aumenta quantità"
                    >
                      +
                    </button>
                  </div>
                </td>

                {/* Name #cn */}
                <td>
                  <div className="tbl-name-cell">
                    <button
                      type="button"
                      className="tbl-card-link"
                      onClick={() => onSelectCard(it)}
                    >
                      {it.name}
                    </button>
                    {it.collector_number && (
                      <span className="tbl-cn">#{it.collector_number}</span>
                    )}
                    {it.foil && <span className="foil-pill">FOIL</span>}
                  </div>
                </td>

                {/* Set */}
                {showSet && (
                  <td>
                    <button
                      type="button"
                      className="tbl-set-btn"
                      title="Apri completamento espansione"
                      onClick={() => onOpenExpansion?.({ code: setCode, name: setName })}
                    >
                      <span className="set-badge">{setCode}</span>
                      <span>{setName}</span>
                    </button>
                  </td>
                )}

                {/* Binder */}
                {showBinder && (
                  <td>
                    {binderNames.length > 0 ? (
                      <span className="tbl-binder-text">{binderNames.join(", ")}</span>
                    ) : (
                      <span className="tbl-binder-dash">-</span>
                    )}
                  </td>
                )}

                {/* Condition */}
                <td className="col-td-center">
                  <select
                    className="tbl-inline-select"
                    value={cond}
                    onChange={(e) => onUpdateMeta(it, { condition: e.target.value })}
                    aria-label="Condition"
                  >
                    {CONDITIONS.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </td>

                {/* Language */}
                <td className="col-td-center">
                  <select
                    className="tbl-inline-select"
                    value={lang}
                    onChange={(e) => onUpdateMeta(it, { language: e.target.value })}
                    aria-label="Language"
                  >
                    {LANGUAGES.map((l) => (
                      <option key={l} value={l}>{l}</option>
                    ))}
                  </select>
                </td>

                {/* Price */}
                <td className="col-td-right tbl-price">
                  {unitPrice !== null ? `€${unitPrice.toFixed(2)}` : "—"}
                </td>

                {/* Total */}
                <td className="col-td-right tbl-price total">
                  {totalPrice !== null ? `€${totalPrice.toFixed(2)}` : "—"}
                </td>

                {/* Menu 3 puntini */}
                <td className="col-td-center" style={{ position: "relative" }}>
                  <button
                    type="button"
                    className="tbl-more-btn"
                    onClick={(e) => {
                      e.stopPropagation();
                      setOpenMenuId((cur) => (cur === it.id ? null : it.id));
                    }}
                    title="Azioni"
                  >
                    <MoreVertical size={16} />
                  </button>

                  {openMenuId === it.id && (
                    <div className="tbl-row-menu" ref={menuRef} onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        className="export-dd-item"
                        onClick={() => {
                          setOpenMenuId(null);
                          onSelectCard(it);
                        }}
                      >
                        <Eye size={14} /> Dettagli carta
                      </button>
                      <button
                        type="button"
                        className="export-dd-item"
                        onClick={() => {
                          setOpenMenuId(null);
                          onChangeQty(it, 1);
                        }}
                      >
                        <Plus size={14} /> Aggiungi copia (+1)
                      </button>
                      <button
                        type="button"
                        className="export-dd-item"
                        disabled={qty <= 1}
                        onClick={() => {
                          setOpenMenuId(null);
                          onChangeQty(it, -1);
                        }}
                      >
                        <Minus size={14} /> Riduci copia (−1)
                      </button>
                      <button
                        type="button"
                        className="export-dd-item"
                        style={{ color: "#f87171" }}
                        onClick={() => {
                          setOpenMenuId(null);
                          onRemove(it);
                        }}
                      >
                        <Trash2 size={14} /> Rimuovi
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}