import { useEffect, useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { supabase } from "../lib/supabase";
import { scryfallToCollectionRow } from "../lib/scryfall";

const SECTION_HEADER_RX =
  /^(deck|mainboard|main|sideboard|commander|comandante|companion|maybeboard|considering|tokens?|collection|binder|creatures?|planeswalkers?|instants?|sorceries|sorcery|artifacts?|enchantments?|battles?|lands?|other|about)s?(?:\s*\(\d+\))?:?$/i;

function normalizeCardName(name) {
  return String(name || "")
    .replace(/\s*\/+\s*/g, " // ")
    .replace(/\s{2,}/g, " ")
    .trim();
}

function isFoilCsvValue(raw) {
  const v = String(raw || "").trim().toLowerCase();
  if (!v || /^(non[- ]?foil|normal|regular|false|0|no)$/.test(v)) return false;
  return (
    ["foil", "etched", "true", "1", "yes", "si", "sì", "f", "e", "ef", "fe"].includes(v) ||
    v.includes("foil") ||
    v.includes("etched")
  );
}

function parseCollectionText(rawText) {
  const entries = [];
  for (const rawLine of String(rawText || "").split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith("//") || line.startsWith("#")) continue;
    if (!/^\d/.test(line) && SECTION_HEADER_RX.test(line)) continue;

    let foil = false;

    // 1. Tag colore/stato Archidekt (es. ^Have,#37d67a^)
    line = line.replace(/\^[^^]+\^/g, " ").trim();

    // 2. Rimuove marker non-finish come Commander o Proxy
    line = line
      .replace(
        /\*(?:cmdr|commander|p|proxy)\*|\((?:cmdr|commander|p|proxy)\)|\[(?:cmdr|commander|p|proxy)(?:\{[^}]*\})?\]|#(commander|proxy)\b/gi,
        " "
      )
      .trim();

    // 3. Etched (*E*, *EF*, *FE*, *ETCHED*, (E), (Etched), [E], [Etched], <E>, <Etched>)
    if (
      /\*(?:e|ef|fe|etched)\*|\((?:e|ef|fe|etched)\)|\[(?:e|ef|fe|etched)\]|<(?:e|ef|fe|etched)>/i.test(
        line
      )
    ) {
      foil = true;
      line = line
        .replace(
          /\*(?:e|ef|fe|etched)\*|\((?:e|ef|fe|etched)\)|\[(?:e|ef|fe|etched)\]|<(?:e|ef|fe|etched)>/gi,
          " "
        )
        .trim();
    }

    // 4. Foil e foil speciali (*F*, *FOIL*, *SF*, *HF*, *CF*, *GF*, *RF*, *TF*, (F), (Foil), [F], [Foil], <F>, <Foil>)
    if (
      /\*(?:f|foil|sf|hf|cf|gf|rf|tf)\*|\((?:f|foil)\)|\[(?:f|foil)\]|<(?:f|foil)>/i.test(line)
    ) {
      foil = true;
      line = line
        .replace(
          /\*(?:f|foil|sf|hf|cf|gf|rf|tf)\*|\((?:f|foil)\)|\[(?:f|foil)\]|<(?:f|foil)>/gi,
          " "
        )
        .trim();
    }

    // 5. Altri marker tra asterischi (*A* altered, *S* signed, *M* misprint, *PH* placeholder, ecc.)
    line = line.replace(/\s*\*[A-Z0-9]{1,8}\*\s*/gi, " ").trim();

    // 6. Tag inline (#Ramp, #!Draw, ecc.)
    line = line.replace(/\s+#!?[^\s]+/g, "").trim();

    // 7. Categorie Archidekt tra quadre (es. [Ramp,Artifact]) preservando eventuale [SET]
    if (/\([A-Za-z0-9]{2,6}\)/.test(line)) {
      line = line.replace(/\s*\[[^\]]+\]/g, "").trim();
    } else {
      line = line.replace(/\s*\[(?:[^\]]*[,{}\s][^\]]*|[^\]]{7,})\]/g, "").trim();
    }

    // 8. Quantità iniziale (es. 1, 4x, 36)
    let qty = 1;
    let rest = line;
    const mQty = line.match(/^(\d+)\s*[xX]?\s+(.+)$/);
    if (mQty) {
      qty = Math.max(1, parseInt(mQty[1], 10));
      rest = mQty[2].trim();
    }

    // 9. Set (SET) o [SET], collector number ed eventuale suffisso finish finale (es. "(CMM) 396 F" o "(CMM) 396 E")
    let setCode = "";
    let collectorNumber = "";
    let name = rest;
    const mSet = rest.match(
      /^(.+?)\s*(?:\(([A-Za-z0-9]{2,6})\)|\[([A-Za-z0-9]{2,6})\])(?:\s+#?([A-Za-z0-9\-★†]+))?(?:\s+(f|foil|e|ef|fe|etched))?\s*$/i
    );
    if (mSet) {
      name = mSet[1].trim();
      setCode = (mSet[2] || mSet[3] || "").toLowerCase();
      const rawNum = (mSet[4] || "").trim();
      const trailingFinish = (mSet[5] || "").toLowerCase();

      if (rawNum && !trailingFinish && /^(f|foil|e|ef|fe|etched)$/i.test(rawNum)) {
        foil = true;
      } else {
        collectorNumber = rawNum;
        if (trailingFinish) foil = true;
      }
    } else {
      name = rest.replace(/\s*[(\[].*?[)\]]\s*$/, "").trim();
    }

    name = normalizeCardName(name);
    if (!name) continue;

    entries.push({
      quantity: qty,
      name,
      set_code: setCode,
      collector_number: collectorNumber,
      foil,
    });
  }
  return entries;
}

function splitCsvLine(line, delim) {
  const out = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === delim && !inQuotes) {
      out.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur.trim());
  return out;
}

function parseCollectionCsv(csvText) {
  const lines = String(csvText || "")
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const delim =
    headerLine.split(";").length > headerLine.split(",").length
      ? ";"
      : headerLine.split("\t").length > headerLine.split(",").length
      ? "\t"
      : ",";

  const headers = splitCsvLine(headerLine, delim).map((h) => h.toLowerCase());
  const idxOf = (...cands) => headers.findIndex((h) => cands.includes(h));

  const iName = idxOf("name", "card name", "card");
  const iQty = idxOf("quantity", "count", "qty");
  const iSet = idxOf("set code", "edition code", "set", "edition");
  const iCn = idxOf("collector number", "card number", "number");
  const iFoil = idxOf("foil", "finish", "printing");

  if (iName < 0) return [];

  const entries = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i], delim);
    const name = normalizeCardName(cols[iName] || "");
    if (!name) continue;

    const qty = Math.max(1, parseInt(cols[iQty] || "1", 10) || 1);
    let setCode = iSet >= 0 ? String(cols[iSet] || "").trim().toLowerCase() : "";
    if (setCode.length > 6) setCode = "";
    const collectorNumber = iCn >= 0 ? String(cols[iCn] || "").trim() : "";
    const foilRaw = iFoil >= 0 ? String(cols[iFoil] || "") : "";
    const foil = isFoilCsvValue(foilRaw);

    entries.push({
      quantity: qty,
      name,
      set_code: setCode,
      collector_number: collectorNumber,
      foil,
    });
  }
  return entries;
}

function getScryfallMatchVariants(card) {
  const variants = new Set();
  const add = (raw) => {
    const s = String(raw || "").trim().toLowerCase();
    if (!s) return;
    variants.add(s);
    if (s.includes(" // ")) {
      variants.add(s.replace(/\s*\/\/\s*/g, " / "));
      variants.add(s.replace(/\s*\/\/\s*/g, "/"));
      variants.add(s.split(" // ")[0].trim());
    }
  };

  add(card?.name);
  add(card?.flavor_name);
  if (Array.isArray(card?.card_faces)) {
    for (const face of card.card_faces) {
      add(face?.name);
      add(face?.flavor_name);
    }
  }
  return Array.from(variants);
}

async function postScryfallBatch(identifiers) {
  const resp = await fetch("https://api.scryfall.com/cards/collection", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ identifiers }),
  });
  if (!resp.ok) throw new Error(`Scryfall HTTP ${resp.status}`);
  const json = await resp.json();
  return json.data || [];
}

async function resolveSingleFallbackCard(ent) {
  const queries = [];
  if (ent.set_code) {
    queries.push(
      `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(ent.name)}&set=${encodeURIComponent(ent.set_code)}`
    );
  }
  queries.push(
    `https://api.scryfall.com/cards/named?fuzzy=${encodeURIComponent(ent.name)}`
  );

  for (const url of queries) {
    try {
      const r = await fetch(url, { headers: { Accept: "application/json" } });
      if (r.ok) return await r.json();
    } catch {
      // passa al tentativo successivo
    }
  }

  try {
    const flavorQ = ent.set_code
      ? `flavor:"${ent.name}" set:${ent.set_code}`
      : `flavor:"${ent.name}"`;
    const r = await fetch(
      `https://api.scryfall.com/cards/search?q=${encodeURIComponent(flavorQ)}&unique=prints`,
      { headers: { Accept: "application/json" } }
    );
    if (r.ok) {
      const j = await r.json();
      if (Array.isArray(j.data) && j.data.length > 0) return j.data[0];
    }
  } catch {
    // ignora
  }

  return null;
}

export default function ImportCollectionModal({ userId, onClose, onSaved }) {
  const [text, setText] = useState("");
  const [importing, setImporting] = useState(false);
  const [progress, setProgress] = useState({ cur: 0, total: 0 });
  const [status, setStatus] = useState({ msg: "", type: "" });
  const fileRef = useRef(null);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape" && !importing) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, importing]);

  async function handleFileChange(e) {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const content = await file.text();
      const entries = parseCollectionCsv(content);
      if (!entries.length) {
        setStatus({ msg: "No valid cards found in the CSV file.", type: "err" });
        return;
      }
      const normalized = entries.map((ent) => {
        let line = `${ent.quantity} ${ent.name}`;
        if (ent.set_code) {
          line += ` (${ent.set_code.toUpperCase()})`;
          if (ent.collector_number) line += ` ${ent.collector_number}`;
        }
        if (ent.foil) line += " *F*";
        return line;
      });
      setText(normalized.join("\n"));
      setStatus({
        msg: `Loaded ${entries.length} rows from CSV. Click "Import to Collection" to confirm.`,
        type: "ok",
      });
    } catch (err) {
      setStatus({ msg: `Error reading CSV: ${err.message}`, type: "err" });
    } finally {
      e.target.value = "";
    }
  }

  async function handleImport() {
    const entries = parseCollectionText(text);
    if (!entries.length) {
      setStatus({ msg: "Paste at least one valid card or upload a CSV.", type: "err" });
      return;
    }

    setImporting(true);
    setProgress({ cur: 0, total: entries.length });
    setStatus({ msg: "Resolving cards on Scryfall...", type: "" });

    const resolved = [];
    const pendingSingleFallback = [];
    const notFound = [];
    const batchSize = 70;

    try {
      for (let start = 0; start < entries.length; start += batchSize) {
        const chunk = entries.slice(start, start + batchSize);
        const doneCount = Math.min(start + chunk.length, entries.length);
        setProgress({ cur: doneCount, total: entries.length });
        setStatus({
          msg: `Resolving on Scryfall (${doneCount}/${entries.length})...`,
          type: "",
        });

        const idToEntries = new Map();
        const identifiers = [];

        for (const ent of chunk) {
          let key;
          let ident;
          if (ent.set_code && ent.collector_number) {
            key = `set:${ent.set_code}|cn:${ent.collector_number.toLowerCase()}`;
            ident = { set: ent.set_code, collector_number: ent.collector_number };
          } else if (ent.set_code) {
            key = `set:${ent.set_code}|name:${ent.name.toLowerCase()}`;
            ident = { name: ent.name, set: ent.set_code };
          } else {
            key = `name:${ent.name.toLowerCase()}`;
            ident = { name: ent.name };
          }

          if (!idToEntries.has(key)) {
            idToEntries.set(key, []);
            identifiers.push(ident);
          }
          idToEntries.get(key).push(ent);
        }

        const found = await postScryfallBatch(identifiers);
        const matchedKeys = new Set();

        for (const c of found) {
          const cSet = String(c.set || "").toLowerCase();
          const cCn = String(c.collector_number || "").toLowerCase();
          const variants = getScryfallMatchVariants(c);

          const candidateKeys = [`set:${cSet}|cn:${cCn}`];
          for (const v of variants) {
            candidateKeys.push(`set:${cSet}|name:${v}`);
            candidateKeys.push(`name:${v}`);
          }

          for (const k of candidateKeys) {
            if (idToEntries.has(k) && !matchedKeys.has(k)) {
              matchedKeys.add(k);
              for (const ent of idToEntries.get(k)) {
                resolved.push(scryfallToCollectionRow(c, userId, ent.foil, ent.quantity));
              }
            }
          }
        }

        // Name-only batch fallback if (set + collector_number / set + name) found nothing
        const retryByName = [];
        for (const [k, ents] of idToEntries.entries()) {
          if (!matchedKeys.has(k)) {
            if (k.startsWith("set:")) retryByName.push(...ents);
            else pendingSingleFallback.push(...ents);
          }
        }

        if (retryByName.length > 0) {
          const fbMap = new Map();
          const fbIds = [];
          for (const ent of retryByName) {
            const nk = ent.name.toLowerCase();
            if (!fbMap.has(nk)) {
              fbMap.set(nk, []);
              fbIds.push({ name: ent.name });
            }
            fbMap.get(nk).push(ent);
          }
          const fbFound = await postScryfallBatch(fbIds);
          const fbMatched = new Set();
          for (const c of fbFound) {
            for (const cand of getScryfallMatchVariants(c)) {
              if (fbMap.has(cand) && !fbMatched.has(cand)) {
                fbMatched.add(cand);
                for (const ent of fbMap.get(cand)) {
                  resolved.push(scryfallToCollectionRow(c, userId, ent.foil, ent.quantity));
                }
              }
            }
          }
          for (const [nk, ents] of fbMap.entries()) {
            if (!fbMatched.has(nk)) pendingSingleFallback.push(...ents);
          }
        }

        await new Promise((r) => setTimeout(r, 90));
      }

      // Single-card fallback for reskins / Universes Beyond (es. Princess Sarah (FCA)) e nomi fuzzy
      if (pendingSingleFallback.length > 0) {
        setStatus({
          msg: `Checking ${pendingSingleFallback.length} special / reskin cards on Scryfall...`,
          type: "",
        });
        const singleCache = new Map();
        for (const ent of pendingSingleFallback) {
          const cacheKey = `${ent.name.toLowerCase()}|${ent.set_code}`;
          let c = singleCache.has(cacheKey) ? singleCache.get(cacheKey) : undefined;
          if (c === undefined) {
            c = await resolveSingleFallbackCard(ent);
            singleCache.set(cacheKey, c);
            await new Promise((r) => setTimeout(r, 75));
          }
          if (c) {
            resolved.push(scryfallToCollectionRow(c, userId, ent.foil, ent.quantity));
          } else {
            notFound.push(ent.name);
          }
        }
      }

      if (!resolved.length) {
        setStatus({ msg: "No cards recognized on Scryfall.", type: "err" });
        setImporting(false);
        return;
      }

      // Merge duplicates (same scryfall_id + foil) and add to existing copies on Supabase
      setStatus({ msg: "Saving to Supabase...", type: "" });

      const merged = new Map();
      for (const row of resolved) {
        const key = `${row.scryfall_id}|${row.foil ? "1" : "0"}`;
        if (merged.has(key)) {
          merged.get(key).quantity += row.quantity;
        } else {
          merged.set(key, { ...row });
        }
      }

      const { data: existingRows, error: exErr } = await supabase
        .from("user_collection")
        .select("scryfall_id, foil, quantity")
        .eq("user_id", userId);
      if (exErr) throw exErr;

      const existingMap = new Map();
      for (const r of existingRows || []) {
        existingMap.set(`${r.scryfall_id}|${r.foil ? "1" : "0"}`, Number(r.quantity || 0));
      }

      const payload = Array.from(merged.entries()).map(([key, row]) => ({
        ...row,
        quantity: row.quantity + (existingMap.get(key) || 0),
        updated_at: new Date().toISOString(),
      }));

      for (let i = 0; i < payload.length; i += 200) {
        const chunk = payload.slice(i, i + 200);
        const { error: upErr } = await supabase
          .from("user_collection")
          .upsert(chunk, { onConflict: "user_id,scryfall_id,foil" });
        if (upErr) throw upErr;
      }

      const totalCopies = resolved.reduce((acc, r) => acc + r.quantity, 0);
      onSaved?.();

      if (notFound.length > 0) {
        const sample = notFound.slice(0, 5).join(", ");
        const extra = notFound.length > 5 ? ` (+${notFound.length - 5})` : "";
        setStatus({
          msg: `Imported ${totalCopies} cards (${payload.length} printings) · Not found (${notFound.length}): ${sample}${extra}`,
          type: "err",
        });
      } else {
        setStatus({
          msg: `Imported ${totalCopies} cards (${payload.length} printings)`,
          type: "ok",
        });
        setTimeout(() => onClose(), 900);
      }
    } catch (err) {
      setStatus({ msg: `Import error: ${err.message}`, type: "err" });
    } finally {
      setImporting(false);
    }
  }

  const pct = progress.total ? Math.round((progress.cur / progress.total) * 100) : 0;

  return (
    <div className="modal-backdrop" onClick={() => !importing && onClose()}>
      <div className="modal-box modal-import" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Import Collection (Moxfield / ManaBox / CSV)</h3>
          <button
            type="button"
            className="modal-close-inline"
            onClick={() => !importing && onClose()}
          >
            <X size={18} />
          </button>
        </div>

        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            gap: 10,
            flexWrap: "wrap",
          }}
        >
          <span style={{ color: "var(--muted)", fontSize: "0.86rem" }}>
            Paste a list (e.g. <code>2x Rhystic Study (WOT) 25 *F*</code>) or upload a{" "}
            <code>.csv</code> file.
          </span>
          <button
            type="button"
            className="btn"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={15} /> Upload .CSV file
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,text/csv"
            style={{ display: "none" }}
            onChange={handleFileChange}
          />
        </div>

        <textarea
          className="input import-textarea"
          disabled={importing}
          placeholder={
            "1 Sol Ring (CMM) 396\n2x Rhystic Study (WOT) 25 *F*\n1 Walk-In Closet / Forgotten Cellar (DSK) 205 *E*\n1 Princess Sarah (FCA)"
          }
          value={text}
          onChange={(e) => setText(e.target.value)}
        />

        {importing && (
          <div className="progress-track">
            <div className="progress-fill" style={{ width: `${pct}%` }} />
          </div>
        )}

        {status.msg && <p className={`status-msg ${status.type}`}>{status.msg}</p>}

        <div className="modal-footer">
          <button type="button" className="btn" onClick={onClose} disabled={importing}>
            Cancel
          </button>
          <button type="button" className="btn primary" onClick={handleImport} disabled={importing}>
            {importing ? `Importing (${pct}%)...` : "Import to Collection"}
          </button>
        </div>
      </div>
    </div>
  );
}