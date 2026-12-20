import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  BookOpen,
  FolderPlus,
  LayoutGrid,
  List,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { supabase } from "../lib/supabase";
import { parseEurPrice } from "../lib/scryfall";
import ExpansionView from "../components/ExpansionView";
import CardDetailModal from "../components/CardDetailModal";
import AddCardModal from "../components/AddCardModal";
import ImportCollectionModal from "../components/ImportCollectionModal";
import BinderCardsModal from "../components/BinderCardsModal";
import ExportDropdown from "../components/ExportDropdown";
import CollectionTable from "../components/CollectionTable";

const RARITY_RANK = { mythic: 0, rare: 1, uncommon: 2, common: 3 };
const COND_RANK = { NM: 0, LP: 1, MP: 2, HP: 3, DMG: 4 };
const TYPE_LABELS = [
  "Creatures",
  "Planeswalkers",
  "Instants",
  "Sorceries",
  "Artifacts",
  "Enchantments",
  "Battles",
  "Lands",
  "Other",
];

function SetSymbolIcon({ code, size = 20 }) {
  const [hidden, setHidden] = useState(false);
  const clean = String(code || "").trim().toLowerCase();
  if (!clean || clean === "???" || hidden) return null;
  return (
    <img
      src={`https://svgs.scryfall.io/sets/${encodeURIComponent(clean)}.svg`}
      alt={code}
      width={size}
      height={size}
      className="set-symbol-icon"
      loading="lazy"
      onError={() => setHidden(true)}
    />
  );
}

function getUnitPrice(it) {
  const raw = it.foil ? (it.price_eur_foil ?? it.price_eur) : (it.price_eur ?? it.price_eur_foil);
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isNaN(n) ? null : n;
}

function getCardImg(it) {
  const raw = it.card_image_url || it.image_url || "";
  return raw.includes("/art_crop/") ? raw.replace("/art_crop/", "/normal/") : raw;
}

function parseCn(cn) {
  const s = String(cn || "").trim();
  const m = s.match(/^(\d+)/);
  return [m ? parseInt(m[1], 10) : 999999, s.toLowerCase()];
}

function getTypeRank(typeLine) {
  const tl = String(typeLine || "").toLowerCase();
  if (tl.includes("creature")) return 0;
  if (tl.includes("planeswalker")) return 1;
  if (tl.includes("instant")) return 2;
  if (tl.includes("sorcery")) return 3;
  if (tl.includes("artifact")) return 4;
  if (tl.includes("enchantment")) return 5;
  if (tl.includes("battle")) return 6;
  if (tl.includes("land")) return 7;
  return 8;
}

function getRarityGroupInfo(rarity) {
  const r = String(rarity || "").toLowerCase();
  if (r === "mythic") return { rank: 0, label: "Mythic" };
  if (r === "rare") return { rank: 1, label: "Rare" };
  if (r === "uncommon") return { rank: 2, label: "Uncommon" };
  if (r === "common") return { rank: 3, label: "Common" };
  return { rank: 4, label: "Other" };
}

function buildCategorizedSections(cards, sortConfig) {
  const key = sortConfig?.key;
  if (key !== "type" && key !== "rarity") return null;

  const groups = new Map();
  for (const it of cards) {
    const info =
      key === "type"
        ? (() => {
            const rank = getTypeRank(it.type_line);
            return { rank, label: TYPE_LABELS[rank] || "Other" };
          })()
        : getRarityGroupInfo(it.rarity);

    if (!groups.has(info.label)) {
      groups.set(info.label, { rank: info.rank, label: info.label, cards: [], copies: 0 });
    }
    const g = groups.get(info.label);
    g.cards.push(it);
    g.copies += Math.max(1, Number(it.quantity || 1));
  }

  const mult = sortConfig?.dir === "desc" ? -1 : 1;
  return Array.from(groups.values()).sort((a, b) => (a.rank - b.rank) * mult);
}

function sortCards(cards, sortConfig) {
  const { key, dir } = sortConfig || { key: "name", dir: "asc" };
  const mult = dir === "desc" ? -1 : 1;

  return cards.slice().sort((a, b) => {
    let cmp = 0;
    if (key === "qty") {
      cmp = Number(a.quantity || 1) - Number(b.quantity || 1);
    } else if (key === "type") {
      cmp = getTypeRank(a.type_line) - getTypeRank(b.type_line);
    } else if (key === "condition") {
      cmp = (COND_RANK[a.condition || "NM"] ?? 9) - (COND_RANK[b.condition || "NM"] ?? 9);
    } else if (key === "language") {
      cmp = String(a.language || "EN").localeCompare(String(b.language || "EN"));
    } else if (key === "price") {
      cmp = (getUnitPrice(a) ?? -1) - (getUnitPrice(b) ?? -1);
    } else if (key === "rarity") {
      const ra = RARITY_RANK[String(a.rarity || "").toLowerCase()] ?? 9;
      const rb = RARITY_RANK[String(b.rarity || "").toLowerCase()] ?? 9;
      cmp = ra - rb;
    } else if (key === "set_num") {
      const [na, sa] = parseCn(a.collector_number);
      const [nb, sb] = parseCn(b.collector_number);
      cmp = na !== nb ? na - nb : sa.localeCompare(sb);
    }

    if (cmp !== 0) return cmp * mult;
    return String(a.name || "").localeCompare(String(b.name || "")) * mult;
  });
}

export default function CollectionPage({ userId }) {
  const [items, setItems] = useState([]);
  const [binders, setBinders] = useState([]);
  const [binderItemsMap, setBinderItemsMap] = useState(() => new Map());
  const [loading, setLoading] = useState(true);

  const [query, setQuery] = useState("");
  const [setFilter, setSetFilter] = useState("ALL");
  const [colorFilter, setColorFilter] = useState("ALL");
  const [sortConfig, setSortConfig] = useState({ key: "name", dir: "asc" });
  const [viewMode, setViewMode] = useState("list");

  const [groupMode, setGroupMode] = useState("all"); // "all" | "sets" | "binders"
  const [selectedSetCode, setSelectedSetCode] = useState(null);
  const [selectedBinderId, setSelectedBinderId] = useState(null);

  const [activeExpansion, setActiveExpansion] = useState(null);
  const [selectedCard, setSelectedCard] = useState(null);
  const [showAddModal, setShowAddModal] = useState(false);
  const [showImportModal, setShowImportModal] = useState(false);
  const [editingBinder, setEditingBinder] = useState(null);
  const [liveToast, setLiveToast] = useState("");
  const [syncingPrices, setSyncingPrices] = useState(false);
  const pricesSyncedForUserRef = useRef(null);
  const silentPriceSyncIdsRef = useRef(new Set());

  function changeGroupMode(nextMode) {
    setGroupMode(nextMode);
    setSelectedSetCode(null);
    setSelectedBinderId(null);
  }

  function handleSort(colKey) {
    setSortConfig((prev) =>
      prev.key === colKey
        ? { key: colKey, dir: prev.dir === "asc" ? "desc" : "asc" }
        : { key: colKey, dir: ["price", "qty"].includes(colKey) ? "desc" : "asc" }
    );
  }

  const syncAllCollectionPrices = useCallback(async (rows) => {
    if (!userId || !Array.isArray(rows) || rows.length === 0) return;

    const idEntries = [];
    const seen = new Set();

    for (const it of rows) {
      const sid = String(it.scryfall_id || "").trim();
      let ident = null;
      let dedupKey = "";

      if (sid && /^[0-9a-f-]{36}$/i.test(sid)) {
        ident = { id: sid };
        dedupKey = `id:${sid.toLowerCase()}`;
      } else if (it.set_code && it.collector_number) {
        const sc = String(it.set_code).trim().toLowerCase();
        const cn = String(it.collector_number).trim();
        ident = { set: sc, collector_number: cn };
        dedupKey = `set:${sc}#${cn.toLowerCase()}`;
      } else if (it.name) {
        const cleanName = String(it.name).split("//")[0].trim();
        if (cleanName) {
          ident = { name: cleanName };
          dedupKey = `name:${cleanName.toLowerCase()}`;
        }
      }

      if (ident && !seen.has(dedupKey)) {
        seen.add(dedupKey);
        idEntries.push(ident);
      }
    }

    if (idEntries.length === 0) return;

    setSyncingPrices(true);
    try {
      const byId = new Map();
      const bySetCn = new Map();
      const byName = new Map();

      for (let i = 0; i < idEntries.length; i += 75) {
        const chunk = idEntries.slice(i, i + 75);
        try {
          const resp = await fetch("https://api.scryfall.com/cards/collection", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ identifiers: chunk }),
          });
          if (resp.ok) {
            const body = await resp.json();
            for (const sc of body.data || []) {
              if (sc.id) byId.set(String(sc.id).toLowerCase(), sc);
              if (sc.set && sc.collector_number) {
                bySetCn.set(
                  `${String(sc.set).toLowerCase()}::${String(sc.collector_number).toLowerCase()}`,
                  sc
                );
              }
              if (sc.name) {
                byName.set(String(sc.name).toLowerCase(), sc);
                byName.set(String(sc.name).split("//")[0].trim().toLowerCase(), sc);
              }
            }
          }
        } catch {
          // ignora eventuali errori di rete sul singolo blocco
        }

        if (i + 75 < idEntries.length) {
          await new Promise((r) => setTimeout(r, 120));
        }
      }

      const patchesById = new Map();
      for (const it of rows) {
        const sid = String(it.scryfall_id || "").trim().toLowerCase();
        const setCnKey =
          it.set_code && it.collector_number
            ? `${String(it.set_code).trim().toLowerCase()}::${String(it.collector_number).trim().toLowerCase()}`
            : "";
        const nameKey = String(it.name || "").toLowerCase();
        const frontNameKey = String(it.name || "").split("//")[0].trim().toLowerCase();

        const sc =
          (sid && byId.get(sid)) ||
          (setCnKey && bySetCn.get(setCnKey)) ||
          byName.get(nameKey) ||
          byName.get(frontNameKey);

        if (!sc) continue;

        const nextEur = parseEurPrice(sc.prices?.eur);
        const nextEurFoil = parseEurPrice(sc.prices?.eur_foil);
        const curEur = parseEurPrice(it.price_eur);
        const curEurFoil = parseEurPrice(it.price_eur_foil);

        const patch = {};
        if (nextEur !== null && nextEur !== curEur) patch.price_eur = nextEur;
        if (nextEurFoil !== null && nextEurFoil !== curEurFoil) patch.price_eur_foil = nextEurFoil;

        if (Object.keys(patch).length > 0) {
          patchesById.set(it.id, patch);
        }
      }

      if (patchesById.size === 0) return;

      // Aggiorna subito tutta la lista, i KPI e l'ordinamento in un colpo solo
      setItems((prev) =>
        prev.map((x) => {
          const p = patchesById.get(x.id);
          return p ? { ...x, ...p } : x;
        })
      );

      // Salva su Supabase solo le carte cambiate (senza far scattare i toast)
      const nowIso = new Date().toISOString();
      const entries = Array.from(patchesById.entries());
      for (const [id] of entries) silentPriceSyncIdsRef.current.add(id);

      for (let i = 0; i < entries.length; i += 10) {
        const batch = entries.slice(i, i + 10);
        await Promise.all(
          batch.map(([id, patch]) =>
            supabase
              .from("user_collection")
              .update({ ...patch, updated_at: nowIso })
              .eq("id", id)
              .eq("user_id", userId)
          )
        );
      }

      setTimeout(() => {
        for (const [id] of entries) silentPriceSyncIdsRef.current.delete(id);
      }, 4000);
    } finally {
      setSyncingPrices(false);
    }
  }, [userId]);

  const loadCollection = useCallback(async () => {
    if (!userId) return;
    setLoading(true);
    const { data, error } = await supabase
      .from("user_collection")
      .select("*")
      .eq("user_id", userId)
      .order("name", { ascending: true });
    if (!error) {
      const rows = data || [];
      setItems(rows);
      if (pricesSyncedForUserRef.current !== userId) {
        pricesSyncedForUserRef.current = userId;
        syncAllCollectionPrices(rows);
      }
    }
    setLoading(false);
  }, [userId, syncAllCollectionPrices]);
  const loadBinders = useCallback(async () => {
    if (!userId) return;
    const { data: bRows, error: bErr } = await supabase
      .from("user_binders")
      .select("id, name, created_at")
      .eq("user_id", userId)
      .order("created_at", { ascending: true });

    if (bErr) return;
    const list = bRows || [];
    setBinders(list);

    if (!list.length) {
      setBinderItemsMap(new Map());
      return;
    }

    const ids = list.map((b) => b.id);
    const { data: biRows } = await supabase
      .from("user_binder_items")
      .select("binder_id, collection_item_id")
      .in("binder_id", ids);

    const map = new Map();
    for (const b of list) map.set(b.id, new Set());
    for (const r of biRows || []) {
      if (!map.has(r.binder_id)) map.set(r.binder_id, new Set());
      map.get(r.binder_id).add(r.collection_item_id);
    }
    setBinderItemsMap(map);
  }, [userId]);

  useEffect(() => {
    loadCollection();
    loadBinders();
  }, [loadCollection, loadBinders]);

  // Live sync with scanner
  useEffect(() => {
    if (!userId) return;
    let toastTimer = null;
    const showToast = (msg) => {
      setLiveToast(msg);
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => setLiveToast(""), 3200);
    };

    const channel = supabase
      .channel(`user_collection_live_${userId}`)
      .on(
        "postgres_changes",
        {
          event: "*",
          schema: "public",
          table: "user_collection",
          filter: `user_id=eq.${userId}`,
        },
        (payload) => {
          if (payload.eventType === "INSERT" && payload.new) {
            const row = payload.new;
            setItems((prev) => (prev.some((x) => x.id === row.id) ? prev : [...prev, row]));
            showToast(`Added ${row.name} [${row.set_code || ""}]`);
          } else if (payload.eventType === "UPDATE" && payload.new) {
            const row = payload.new;
            setItems((prev) => prev.map((x) => (x.id === row.id ? row : x)));
            setSelectedCard((prev) => (prev && prev.id === row.id ? row : prev));
            if (!silentPriceSyncIdsRef.current.has(row.id)) {
              showToast(`Updated ${row.name} (${row.quantity}x)`);
            }
          } else if (payload.eventType === "DELETE" && payload.old) {
            const oldId = payload.old.id;
            setItems((prev) => prev.filter((x) => x.id !== oldId));
          }
        }
      )
      .subscribe();

    return () => {
      if (toastTimer) clearTimeout(toastTimer);
      supabase.removeChannel(channel);
    };
  }, [userId]);

  const kpis = useMemo(() => {
    let copies = 0;
    let totalEur = 0;
    const sets = new Set();
    for (const it of items) {
      const qty = Math.max(1, Number(it.quantity || 1));
      copies += qty;
      if (it.set_code) sets.add(String(it.set_code).toUpperCase());
      const p = getUnitPrice(it);
      if (p !== null) totalEur += p * qty;
    }
    return { copies, unique: items.length, sets: sets.size, totalEur };
  }, [items]);

  const availableSets = useMemo(() => {
    const map = new Map();
    for (const it of items) {
      const code = String(it.set_code || "").toUpperCase();
      if (code && !map.has(code)) map.set(code, it.set_name || code);
    }
    return Array.from(map.entries()).sort((a, b) => a[1].localeCompare(b[1]));
  }, [items]);

  const filteredItems = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((it) => {
      if (groupMode === "all" && setFilter !== "ALL" && String(it.set_code || "").toUpperCase() !== setFilter) {
        return false;
      }
      if (colorFilter !== "ALL") {
        const cols = Array.isArray(it.colors) ? it.colors.map((c) => String(c).toUpperCase()) : [];
        if (colorFilter === "C" && cols.length !== 0) return false;
        if (colorFilter === "M" && cols.length < 2) return false;
        if (["W", "U", "B", "R", "G"].includes(colorFilter) && !cols.includes(colorFilter)) return false;
      }
      if (q) {
        const hay = `${it.name || ""} ${it.set_name || ""} ${it.set_code || ""} ${it.collector_number || ""} ${it.type_line || ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [items, groupMode, query, setFilter, colorFilter]);

  const cardBindersMap = useMemo(() => {
    const map = new Map();
    for (const b of binders) {
      const idSet = binderItemsMap.get(b.id);
      if (!idSet) continue;
      for (const itemId of idSet) {
        if (!map.has(itemId)) map.set(itemId, []);
        map.get(itemId).push(b.name);
      }
    }
    return map;
  }, [binders, binderItemsMap]);

  const sortedFlatItems = useMemo(
    () => sortCards(filteredItems, sortConfig),
    [filteredItems, sortConfig]
  );

  const setsSummary = useMemo(() => {
    const groups = new Map();
    for (const it of items) {
      const code = String(it.set_code || "???").toUpperCase();
      if (!groups.has(code)) {
        groups.set(code, { code, name: it.set_name || code, totalCopies: 0, uniqueCount: 0, totalVal: 0 });
      }
      const g = groups.get(code);
      const qty = Math.max(1, Number(it.quantity || 1));
      g.totalCopies += qty;
      g.uniqueCount += 1;
      const p = getUnitPrice(it);
      if (p !== null) g.totalVal += p * qty;
    }
    const q = query.trim().toLowerCase();
    return Array.from(groups.values())
      .filter((g) => !q || g.name.toLowerCase().includes(q) || g.code.toLowerCase().includes(q))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [items, query]);

  const activeSetObj = useMemo(() => {
    if (!selectedSetCode) return null;
    const setCards = filteredItems.filter(
      (it) => String(it.set_code || "").toUpperCase() === selectedSetCode
    );
    const allSetCards = items.filter(
      (it) => String(it.set_code || "").toUpperCase() === selectedSetCode
    );
    const totalCopies = allSetCards.reduce((s, it) => s + Math.max(1, Number(it.quantity || 1)), 0);
    const totalVal = allSetCards.reduce((s, it) => {
      const p = getUnitPrice(it);
      return s + (p !== null ? p * Math.max(1, Number(it.quantity || 1)) : 0);
    }, 0);
    const name = allSetCards[0]?.set_name || selectedSetCode;
    return {
      code: selectedSetCode,
      name,
      cards: sortCards(setCards, sortConfig),
      totalCopies,
      uniqueCount: allSetCards.length,
      totalVal,
    };
  }, [selectedSetCode, filteredItems, items, sortConfig]);

  const bindersSummary = useMemo(() => {
    const allMap = new Map(items.map((it) => [it.id, it]));
    const q = query.trim().toLowerCase();
    return binders
      .map((b) => {
        const idSet = binderItemsMap.get(b.id) || new Set();
        let totalCopies = 0;
        let uniqueCount = 0;
        let totalVal = 0;
        for (const id of idSet) {
          const it = allMap.get(id);
          if (!it) continue;
          uniqueCount += 1;
          const qty = Math.max(1, Number(it.quantity || 1));
          totalCopies += qty;
          const p = getUnitPrice(it);
          if (p !== null) totalVal += p * qty;
        }
        return { ...b, totalCopies, uniqueCount, totalVal };
      })
      .filter((b) => !q || b.name.toLowerCase().includes(q));
  }, [binders, binderItemsMap, items, query]);

  const activeBinderObj = useMemo(() => {
    if (!selectedBinderId) return null;
    const b = binders.find((x) => x.id === selectedBinderId);
    if (!b) return null;
    const idSet = binderItemsMap.get(b.id) || new Set();
    const filteredCards = filteredItems.filter((it) => idSet.has(it.id));
    const allBinderCards = items.filter((it) => idSet.has(it.id));
    const totalCopies = allBinderCards.reduce((s, it) => s + Math.max(1, Number(it.quantity || 1)), 0);
    const totalVal = allBinderCards.reduce((s, it) => {
      const p = getUnitPrice(it);
      return s + (p !== null ? p * Math.max(1, Number(it.quantity || 1)) : 0);
    }, 0);
    return {
      ...b,
      cards: sortCards(filteredCards, sortConfig),
      totalCopies,
      uniqueCount: allBinderCards.length,
      totalVal,
    };
  }, [selectedBinderId, binders, binderItemsMap, filteredItems, items, sortConfig]);

  async function handleUpdateCard(item, patch) {
    const nextSid = patch.scryfall_id !== undefined ? patch.scryfall_id : item.scryfall_id;
    const nextFoil = patch.foil !== undefined ? Boolean(patch.foil) : Boolean(item.foil);

    const duplicate = items.find(
      (x) =>
        x.id !== item.id &&
        String(x.scryfall_id || "") === String(nextSid || "") &&
        Boolean(x.foil) === nextFoil
    );

    if (duplicate) {
      const mergedQty = Math.max(1, Number(duplicate.quantity || 1)) + Math.max(1, Number(item.quantity || 1));
      const mergedPatch = {
        ...patch,
        quantity: mergedQty,
        updated_at: new Date().toISOString(),
      };
      const { error: updErr } = await supabase
        .from("user_collection")
        .update(mergedPatch)
        .eq("id", duplicate.id)
        .eq("user_id", userId);
      if (updErr) {
        window.alert(`Error updating card: ${updErr.message}`);
        return;
      }
      await supabase.from("user_collection").delete().eq("id", item.id).eq("user_id", userId);

      const updatedDup = { ...duplicate, ...mergedPatch };
      setItems((prev) => prev.filter((x) => x.id !== item.id).map((x) => (x.id === duplicate.id ? updatedDup : x)));
      setSelectedCard((prev) => (prev && prev.id === item.id ? updatedDup : prev));
      return;
    }

    const fullPatch = { ...patch, updated_at: new Date().toISOString() };
    const updatedItem = { ...item, ...fullPatch };
    setItems((prev) => prev.map((x) => (x.id === item.id ? updatedItem : x)));
    setSelectedCard((prev) => (prev && prev.id === item.id ? updatedItem : prev));

    const { error } = await supabase
      .from("user_collection")
      .update(fullPatch)
      .eq("id", item.id)
      .eq("user_id", userId);

    if (error) {
      window.alert(`Error saving changes: ${error.message}`);
      loadCollection();
    }
  }
  async function handleSyncCardPrices(item, pricePatch) {
    if (!item?.id || !pricePatch || Object.keys(pricePatch).length === 0) return;

    setItems((prev) =>
      prev.map((x) => (x.id === item.id ? { ...x, ...pricePatch } : x))
    );
    setSelectedCard((prev) =>
      prev && prev.id === item.id ? { ...prev, ...pricePatch } : prev
    );

    await supabase
      .from("user_collection")
      .update({ ...pricePatch, updated_at: new Date().toISOString() })
      .eq("id", item.id)
      .eq("user_id", userId);
  }
  async function handleCreateBinder() {
    const name = window.prompt("New Binder name (e.g., Trade Binder, Lands, Foils):");
    if (!name || !name.trim()) return;
    const { data, error } = await supabase
      .from("user_binders")
      .insert({ user_id: userId, name: name.trim() })
      .select("id, name, created_at")
      .single();
    if (error) {
      window.alert(`Error creating binder: ${error.message}`);
      return;
    }
    setBinders((prev) => [...prev, data]);
    setBinderItemsMap((prev) => {
      const next = new Map(prev);
      next.set(data.id, new Set());
      return next;
    });
  }

  async function handleRenameBinder(binder) {
    const nextName = window.prompt("New binder name:", binder.name);
    if (!nextName || !nextName.trim() || nextName.trim() === binder.name) return;
    const clean = nextName.trim();
    const { error } = await supabase
      .from("user_binders")
      .update({ name: clean })
      .eq("id", binder.id)
      .eq("user_id", userId);
    if (!error) {
      setBinders((prev) => prev.map((b) => (b.id === binder.id ? { ...b, name: clean } : b)));
    }
  }

  async function handleDeleteBinder(binder) {
    if (!window.confirm(`Delete binder "${binder.name}"? (Cards will remain in your collection)`)) return;
    const { error } = await supabase
      .from("user_binders")
      .delete()
      .eq("id", binder.id)
      .eq("user_id", userId);
    if (!error) {
      setBinders((prev) => prev.filter((b) => b.id !== binder.id));
      setBinderItemsMap((prev) => {
        const next = new Map(prev);
        next.delete(binder.id);
        return next;
      });
      if (selectedBinderId === binder.id) setSelectedBinderId(null);
    }
  }

  async function handleSaveBinderCards(binderId, nextItemIds) {
    const prevSet = binderItemsMap.get(binderId) || new Set();
    const nextSet = new Set(nextItemIds);

    const toAdd = nextItemIds.filter((id) => !prevSet.has(id));
    const toRemove = Array.from(prevSet).filter((id) => !nextSet.has(id));

    if (toRemove.length > 0) {
      await supabase
        .from("user_binder_items")
        .delete()
        .eq("binder_id", binderId)
        .in("collection_item_id", toRemove);
    }

    if (toAdd.length > 0) {
      const rows = toAdd.map((collection_item_id) => ({
        binder_id: binderId,
        collection_item_id,
      }));
      await supabase.from("user_binder_items").insert(rows);
    }

    setBinderItemsMap((prev) => {
      const next = new Map(prev);
      next.set(binderId, nextSet);
      return next;
    });
  }

  async function handleToggleCardBinder(item, binderId, shouldAdd) {
    if (!item?.id || !binderId) return;

    setBinderItemsMap((prev) => {
      const next = new Map(prev);
      const cur = new Set(next.get(binderId) || []);
      if (shouldAdd) cur.add(item.id);
      else cur.delete(item.id);
      next.set(binderId, cur);
      return next;
    });

    if (shouldAdd) {
      await supabase
        .from("user_binder_items")
        .upsert({ binder_id: binderId, collection_item_id: item.id });
    } else {
      await supabase
        .from("user_binder_items")
        .delete()
        .eq("binder_id", binderId)
        .eq("collection_item_id", item.id);
    }
  }

  async function changeQty(item, delta) {
    const cur = Math.max(1, Number(item.quantity || 1));
    const nextQty = cur + delta;
    if (nextQty < 1) return;

    setItems((prev) => prev.map((x) => (x.id === item.id ? { ...x, quantity: nextQty } : x)));
    setSelectedCard((prev) => (prev && prev.id === item.id ? { ...prev, quantity: nextQty } : prev));

    await supabase
      .from("user_collection")
      .update({ quantity: nextQty, updated_at: new Date().toISOString() })
      .eq("id", item.id)
      .eq("user_id", userId);
  }

  async function removeItem(item) {
    if (!window.confirm(`Remove "${item.name}" from your collection?`)) return;
    setItems((prev) => prev.filter((x) => x.id !== item.id));
    if (selectedCard?.id === item.id) setSelectedCard(null);
    await supabase.from("user_collection").delete().eq("id", item.id).eq("user_id", userId);
  }

  function renderSingleCardsView(cards) {
    if (viewMode === "grid") {
      return (
        <div className="cards-grid-7">
          {cards.map((it) => {
            const qty = Math.max(1, Number(it.quantity || 1));
            const price = getUnitPrice(it);
            return (
              <div className="mtg-tile" key={it.id}>
                <div
                  className={`mtg-art-wrap ${it.foil ? "foil-sheen" : ""}`}
                  style={{ cursor: "pointer" }}
                  onClick={() => setSelectedCard(it)}
                >
                  <img src={getCardImg(it)} alt={it.name} loading="lazy" />
                  {it.foil && <span className="foil-badge">FOIL</span>}
                </div>

                <div className="tile-name" title={it.name} onClick={() => setSelectedCard(it)}>
                  {it.name}
                </div>

                <div className="tile-price-center">
                  {price !== null ? `€ ${(price * qty).toFixed(2)}` : "—"}
                </div>

                <div className="qty-bar">
                  <button
                    type="button"
                    className="qty-btn"
                    disabled={qty <= 1}
                    title={qty <= 1 ? "Use the trash icon to remove the last copy" : "Decrease quantity"}
                    onClick={() => changeQty(it, -1)}
                  >
                    −
                  </button>
                  <span style={{ fontSize: "0.84rem", fontWeight: 700 }}>{qty}x</span>
                  <button type="button" className="qty-btn" onClick={() => changeQty(it, 1)}>+</button>
                  <button
                    type="button"
                    className="qty-btn"
                    title="Remove"
                    onClick={() => removeItem(it)}
                    style={{ color: "#f87171" }}
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      );
    }

    return (
      <CollectionTable
        cards={cards}
        sortConfig={sortConfig}
        onSort={handleSort}
        cardBindersMap={cardBindersMap}
        showSet={groupMode !== "sets"}
        showBinder={groupMode !== "binders"}
        onSelectCard={setSelectedCard}
        onOpenExpansion={setActiveExpansion}
        onChangeQty={changeQty}
        onUpdateMeta={handleUpdateCard}
        onRemove={removeItem}
      />
    );
  }

  function renderCardsBlock(cards) {
    const sections = buildCategorizedSections(cards, sortConfig);
    if (!sections) return renderSingleCardsView(cards);

    return (
      <div className="col-cat-sections">
        {sections.map((sec) => (
          <div key={sec.label} className="col-cat-group">
            <div className="col-cat-divider">
              <span className="col-cat-divider-label">{sec.label}</span>
              <span className="col-cat-divider-count">
                {sec.copies} {sec.copies === 1 ? "card" : "cards"}
              </span>
              <span className="col-cat-divider-line" />
            </div>
            {renderSingleCardsView(sec.cards)}
          </div>
        ))}
      </div>
    );
  }

  if (activeExpansion) {
    return (
      <ExpansionView
        setCode={activeExpansion.code}
        setName={activeExpansion.name}
        ownedItems={items}
        onBack={() => setActiveExpansion(null)}
      />
    );
  }

  const showingCardsList =
    groupMode === "all" ||
    (groupMode === "sets" && Boolean(selectedSetCode)) ||
    (groupMode === "binders" && Boolean(selectedBinderId));

  return (
    <div>
      <div className="toolbar-row" style={{ justifyContent: "space-between", marginBottom: 16 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <h2 style={{ fontSize: "1.45rem" }}>Personal Collection</h2>
          {syncingPrices && (
            <span style={{ fontSize: "0.8rem", color: "var(--muted)" }}>
              Updating prices...
            </span>
          )}
        </div>
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
          <ExportDropdown
            items={sortedFlatItems}
            baseName="manastat_collection"
            label="Export Collection"
          />
          <button type="button" className="btn" onClick={() => setShowImportModal(true)}>
            <Upload size={16} /> Import List / CSV
          </button>
          <button type="button" className="btn primary" onClick={() => setShowAddModal(true)}>
            <Plus size={16} /> Add Card
          </button>
        </div>
      </div>

      <div className="kpi-grid">
        <div className="kpi-box">
          <div className="kpi-label">Total Cards</div>
          <div className="kpi-val">{kpis.copies}</div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Unique Printings</div>
          <div className="kpi-val">{kpis.unique}</div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Sets</div>
          <div className="kpi-val">{kpis.sets}</div>
        </div>
        <div className="kpi-box">
          <div className="kpi-label">Estimated Value</div>
          <div className="kpi-val" style={{ color: "#7ee787" }}>€ {kpis.totalEur.toFixed(2)}</div>
        </div>
      </div>

      {/* Unified toolbar: Mode | Search & Filters | List / Grid */}
      <div className="col-unified-toolbar">
        <div className="seg-toggle">
          <button
            type="button"
            className={`seg-btn ${groupMode === "all" ? "active" : ""}`}
            onClick={() => changeGroupMode("all")}
          >
            All Cards
          </button>
          <button
            type="button"
            className={`seg-btn ${groupMode === "sets" ? "active" : ""}`}
            onClick={() => changeGroupMode("sets")}
          >
            Sets ({availableSets.length})
          </button>
          <button
            type="button"
            className={`seg-btn ${groupMode === "binders" ? "active" : ""}`}
            onClick={() => changeGroupMode("binders")}
          >
            Binders ({binders.length})
          </button>
        </div>

        <div className="col-toolbar-filters">
          <input
            className="input"
            placeholder={
              !showingCardsList
                ? groupMode === "sets"
                  ? "Search set..."
                  : "Search binder..."
                : "Search by card name, set, or type..."
            }
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />

          {groupMode === "all" && (
            <select className="select-input" value={setFilter} onChange={(e) => setSetFilter(e.target.value)}>
              <option value="ALL">All sets</option>
              {availableSets.map(([code, name]) => (
                <option key={code} value={code}>{name} ({code})</option>
              ))}
            </select>
          )}

          {showingCardsList && (
            <>
              <select className="select-input" value={colorFilter} onChange={(e) => setColorFilter(e.target.value)}>
                <option value="ALL">All colors</option>
                <option value="W">White</option>
                <option value="U">Blue</option>
                <option value="B">Black</option>
                <option value="R">Red</option>
                <option value="G">Green</option>
                <option value="M">Multicolor</option>
                <option value="C">Colorless</option>
              </select>

              <select
                className="select-input"
                value={sortConfig.key}
                onChange={(e) => {
                  const key = e.target.value;
                  setSortConfig({
                    key,
                    dir: ["price", "qty"].includes(key) ? "desc" : "asc",
                  });
                }}
              >
                <option value="name">Sort: Name (A–Z)</option>
                <option value="type">Sort: Type</option>
                <option value="set_num">Sort: Number (#)</option>
                <option value="price">Sort: Price</option>
                <option value="rarity">Sort: Rarity</option>
                <option value="qty">Sort: Quantity</option>
              </select>
            </>
          )}
        </div>

        <div className="col-toolbar-right">
          {groupMode === "binders" && (
            <button type="button" className="btn primary" onClick={handleCreateBinder}>
              <FolderPlus size={16} /> New Binder
            </button>
          )}
          {showingCardsList && (
            <div className="seg-toggle">
              <button
                type="button"
                className={`seg-btn ${viewMode === "list" ? "active" : ""}`}
                onClick={() => setViewMode("list")}
              >
                <List size={15} /> List
              </button>
              <button
                type="button"
                className={`seg-btn ${viewMode === "grid" ? "active" : ""}`}
                onClick={() => setViewMode("grid")}
              >
                <LayoutGrid size={15} /> Grid
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Content */}
      {loading ? (
        <p style={{ color: "var(--muted)" }}>Loading collection...</p>
      ) : groupMode === "all" ? (
        sortedFlatItems.length === 0 ? (
          <div className="card-panel" style={{ color: "var(--muted)" }}>No cards found.</div>
        ) : (
          renderCardsBlock(sortedFlatItems)
        )
      ) : groupMode === "sets" ? (
        !selectedSetCode ? (
          setsSummary.length === 0 ? (
            <div className="card-panel" style={{ color: "var(--muted)" }}>No sets found.</div>
          ) : (
            <div className="folder-grid">
              {setsSummary.map((s) => (
                <button
                  key={s.code}
                  type="button"
                  className="folder-btn-card"
                  onClick={() => {
                    setSelectedSetCode(s.code);
                    setQuery("");
                  }}
                >
                  <div className="folder-btn-top">
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 7 }}>
                      <SetSymbolIcon code={s.code} size={20} />
                      <span className="set-badge">{s.code}</span>
                    </span>
                    <span className="folder-btn-val">€ {s.totalVal.toFixed(2)}</span>
                  </div>
                  <div className="folder-btn-title">{s.name}</div>
                  <div className="folder-btn-sub">
                    {s.totalCopies} cards · {s.uniqueCount} printings
                  </div>
                </button>
              ))}
            </div>
          )
        ) : (
          <div>
            <div className="subview-bar">
              <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => {
                    setSelectedSetCode(null);
                    setQuery("");
                  }}
                >
                  <ArrowLeft size={14} /> Sets
                </button>
                <SetSymbolIcon code={activeSetObj.code} size={22} />
                <span className="set-badge">{activeSetObj.code}</span>
                <strong style={{ fontSize: "1.05rem" }}>{activeSetObj.name}</strong>
                <span style={{ color: "var(--muted)", fontSize: "0.86rem" }}>
                  {activeSetObj.totalCopies} cards ({activeSetObj.uniqueCount} printings) · € {activeSetObj.totalVal.toFixed(2)}
                </span>
              </div>

              <div className="set-header-actions">
                <button
                  type="button"
                  className="btn btn-compact"
                  onClick={() => setActiveExpansion({ code: activeSetObj.code, name: activeSetObj.name })}
                >
                  Set Completion
                </button>
                <ExportDropdown
                  items={activeSetObj.cards}
                  baseName={`set_${activeSetObj.code}`}
                  label="Export"
                  compact
                />
              </div>
            </div>

            {activeSetObj.cards.length === 0 ? (
              <div className="card-panel" style={{ color: "var(--muted)" }}>No cards found in this set.</div>
            ) : (
              renderCardsBlock(activeSetObj.cards)
            )}
          </div>
        )
      ) : !selectedBinderId ? (
        bindersSummary.length === 0 ? (
          <div className="card-panel" style={{ color: "var(--muted)" }}>
            You haven&apos;t created any Binders yet. Click <strong>New Binder</strong> above to get started.
          </div>
        ) : (
          <div className="folder-grid">
            {bindersSummary.map((b) => (
              <button
                key={b.id}
                type="button"
                className="folder-btn-card"
                onClick={() => {
                  setSelectedBinderId(b.id);
                  setQuery("");
                }}
              >
                <div className="folder-btn-top">
                  <span className="set-badge" style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <BookOpen size={12} /> BINDER
                  </span>
                  <span className="folder-btn-val">€ {b.totalVal.toFixed(2)}</span>
                </div>
                <div className="folder-btn-title">{b.name}</div>
                <div className="folder-btn-sub">
                  {b.totalCopies} cards · {b.uniqueCount} printings
                </div>
              </button>
            ))}
          </div>
        )
      ) : activeBinderObj ? (
        <div>
          <div className="subview-bar">
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
              <button
                type="button"
                className="btn btn-compact"
                onClick={() => {
                  setSelectedBinderId(null);
                  setQuery("");
                }}
              >
                <ArrowLeft size={14} /> Binders
              </button>
              <strong style={{ fontSize: "1.05rem" }}>{activeBinderObj.name}</strong>
              <span style={{ color: "var(--muted)", fontSize: "0.86rem" }}>
                {activeBinderObj.totalCopies} cards ({activeBinderObj.uniqueCount} printings) · € {activeBinderObj.totalVal.toFixed(2)}
              </span>
            </div>

            <div className="set-header-actions">
              <button
                type="button"
                className="btn btn-compact"
                onClick={() => setEditingBinder(activeBinderObj)}
              >
                <Plus size={14} /> Manage Cards
              </button>
              <ExportDropdown
                items={activeBinderObj.cards}
                baseName={`binder_${activeBinderObj.name}`}
                label="Export"
                compact
              />
              <button
                type="button"
                className="qty-btn"
                title="Rename binder"
                onClick={() => handleRenameBinder(activeBinderObj)}
              >
                <Pencil size={13} />
              </button>
              <button
                type="button"
                className="qty-btn"
                title="Delete binder"
                onClick={() => handleDeleteBinder(activeBinderObj)}
                style={{ color: "#f87171" }}
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>

          {activeBinderObj.cards.length === 0 ? (
            <div className="card-panel" style={{ color: "var(--muted)" }}>
              No cards in this binder. Click <strong>+ Manage Cards</strong> to add some.
            </div>
          ) : (
            renderCardsBlock(activeBinderObj.cards)
          )}
        </div>
      ) : null}

      {selectedCard && (
        <CardDetailModal
          card={selectedCard}
          binders={binders}
          cardBinderIds={binders
            .filter((b) => binderItemsMap.get(b.id)?.has(selectedCard.id))
            .map((b) => b.id)}
          onToggleBinder={handleToggleCardBinder}
          onClose={() => setSelectedCard(null)}
          onChangeQty={changeQty}
          onUpdateCard={handleUpdateCard}
          onSyncPrices={handleSyncCardPrices}
        />
      )}

      {showAddModal && (
        <AddCardModal
          userId={userId}
          onClose={() => setShowAddModal(false)}
          onSaved={loadCollection}
        />
      )}

      {showImportModal && (
        <ImportCollectionModal
          userId={userId}
          onClose={() => setShowImportModal(false)}
          onSaved={loadCollection}
        />
      )}

      {editingBinder && (
        <BinderCardsModal
          binder={editingBinder}
          allItems={items}
          initialItemIds={Array.from(binderItemsMap.get(editingBinder.id) || [])}
          onClose={() => setEditingBinder(null)}
          onSave={handleSaveBinderCards}
        />
      )}

      {liveToast && <div className="live-toast">{liveToast}</div>}
    </div>
  );
}