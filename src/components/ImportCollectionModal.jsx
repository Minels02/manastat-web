import { useEffect, useRef, useState } from "react";
import { Upload, X } from "lucide-react";
import { supabase } from "../lib/supabase";
import { scryfallToCollectionRow } from "../lib/scryfall";

const SECTION_HEADERS = new Set([
  "deck", "mainboard", "sideboard", "commander", "companion",
  "maybeboard", "considering", "tokens", "collection", "binder",
]);

function normalizeCardName(name) {
  let n = String(name || "").trim();
  if (n.includes("/") && !n.includes("//")) {
    const parts = n.split("/").map((p) => p.trim()).filter(Boolean);
    if (parts.length === 2) n = `${parts[0]} // ${parts[1]}`;
  }
  return n;
}

function parseCollectionText(rawText) {
  const entries = [];
  for (const rawLine of String(rawText || "").split(/\r?\n/)) {
    let line = rawLine.trim();
    if (!line || line.startsWith("//") || line.startsWith("#")) continue;
    if (SECTION_HEADERS.has(line.replace(/:$/, "").toLowerCase())) continue;

    let foil = false;
    if (/(\*[fFeE]\*|\[\s*foil\s*\]|\(\s*foil\s*\))/.test(line)) {
      foil = true;
      line = line.replace(/\s*(\*[fFeE]\*|\[\s*foil\s*\]|\(\s*foil\s*\))\s*/g, " ").trim();
    }

    let qty = 1;
    let rest = line;
    const mQty = line.match(/^(\d+)\s*[xX]?\s+(.+)$/);
    if (mQty) {
      qty = Math.max(1, parseInt(mQty[1], 10));
      rest = mQty[2].trim();
    }

    let setCode = "";
    let collectorNumber = "";
    let name = rest;
    const mSet = rest.match(/\s+[(\[]([A-Za-z0-9]{2,6})[)\]]\s*([A-Za-z0-9\-★]+)?\s*$/);
    if (mSet) {
      setCode = mSet[1].toLowerCase();
      collectorNumber = (mSet[2] || "").trim();
      name = rest.slice(0, mSet.index).trim();
    } else {
      name = rest.replace(/\s*[(\[].*?[)\]]\s*$/, "").trim();
    }

    name = normalizeCardName(name);
    if (!name) continue;

    entries.push({ quantity: qty, name, set_code: setCode, collector_number: collectorNumber, foil });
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
  const lines = String(csvText || "").replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return [];

  const headerLine = lines[0];
  const delim =
    (headerLine.split(";").length > headerLine.split(",").length) ? ";" :
    (headerLine.split("\t").length > headerLine.split(",").length) ? "\t" : ",";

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
    const foilRaw = iFoil >= 0 ? String(cols[iFoil] || "").trim().toLowerCase() : "";
    const foil = ["foil", "etched", "true", "1", "yes", "si", "sì"].includes(foilRaw);

    entries.push({ quantity: qty, name, set_code: setCode, collector_number: collectorNumber, foil });
  }
  return entries;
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
        setStatus({ msg: "Nessuna carta valida trovata nel file CSV.", type: "err" });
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
      setStatus({ msg: `Caricate ${entries.length} righe dal CSV. Clicca "Importa nella Collezione" per confermare.`, type: "ok" });
    } catch (err) {
      setStatus({ msg: `Errore lettura CSV: ${err.message}`, type: "err" });
    } finally {
      e.target.value = "";
    }
  }

  async function handleImport() {
    const entries = parseCollectionText(text);
    if (!entries.length) {
      setStatus({ msg: "Incolla almeno una carta valida o carica un CSV.", type: "err" });
      return;
    }

    setImporting(true);
    setProgress({ cur: 0, total: entries.length });
    setStatus({ msg: "Risoluzione carte su Scryfall...", type: "" });

    const resolved = [];
    const notFound = [];
    const batchSize = 70;

    try {
      for (let start = 0; start < entries.length; start += batchSize) {
        const chunk = entries.slice(start, start + batchSize);
        const doneCount = Math.min(start + chunk.length, entries.length);
        setProgress({ cur: doneCount, total: entries.length });
        setStatus({ msg: `Risoluzione su Scryfall (${doneCount}/${entries.length})...`, type: "" });

        const idToEntries = new Map();
        const identifiers = [];

        for (const ent of chunk) {
          const key = ent.set_code && ent.collector_number
            ? `set:${ent.set_code}|cn:${ent.collector_number}`
            : `name:${ent.name.toLowerCase()}`;
          if (!idToEntries.has(key)) {
            idToEntries.set(key, []);
            identifiers.push(
              ent.set_code && ent.collector_number
                ? { set: ent.set_code, collector_number: ent.collector_number }
                : { name: ent.name }
            );
          }
          idToEntries.get(key).push(ent);
        }

        const found = await postScryfallBatch(identifiers);
        const matchedKeys = new Set();

        for (const c of found) {
          const cSet = String(c.set || "").toLowerCase();
          const cCn = String(c.collector_number || "");
          const cName = String(c.name || "").toLowerCase();
          const cFront = cName.split("//")[0].trim();

          for (const k of [`set:${cSet}|cn:${cCn}`, `name:${cName}`, `name:${cFront}`]) {
            if (idToEntries.has(k) && !matchedKeys.has(k)) {
              matchedKeys.add(k);
              for (const ent of idToEntries.get(k)) {
                resolved.push(scryfallToCollectionRow(c, userId, ent.foil, ent.quantity));
              }
            }
          }
        }

        // Fallback solo per nome se (set + collector_number) non ha trovato nulla
        const fallback = [];
        for (const [k, ents] of idToEntries.entries()) {
          if (!matchedKeys.has(k)) {
            if (k.startsWith("set:")) fallback.push(...ents);
            else ents.forEach((e) => notFound.push(e.name));
          }
        }

        if (fallback.length > 0) {
          const fbMap = new Map();
          const fbIds = [];
          for (const ent of fallback) {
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
            const full = String(c.name || "").toLowerCase();
            const front = full.split("//")[0].trim();
            for (const cand of [full, front]) {
              if (fbMap.has(cand) && !fbMatched.has(cand)) {
                fbMatched.add(cand);
                for (const ent of fbMap.get(cand)) {
                  resolved.push(scryfallToCollectionRow(c, userId, ent.foil, ent.quantity));
                }
              }
            }
          }
          for (const [nk, ents] of fbMap.entries()) {
            if (!fbMatched.has(nk)) ents.forEach((e) => notFound.push(e.name));
          }
        }

        await new Promise((r) => setTimeout(r, 90));
      }

      if (!resolved.length) {
        setStatus({ msg: "Nessuna carta riconosciuta su Scryfall.", type: "err" });
        setImporting(false);
        return;
      }

      // Accorpa duplicati (stesso scryfall_id + foil) e somma alle copie già su Supabase
      setStatus({ msg: "Salvataggio su Supabase in corso...", type: "" });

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
      const nfMsg = notFound.length ? ` · Non trovate: ${notFound.length}` : "";
      setStatus({ msg: `Importate ${totalCopies} carte (${payload.length} stampe)${nfMsg}`, type: "ok" });
      onSaved?.();
      setTimeout(() => onClose(), 900);
    } catch (err) {
      setStatus({ msg: `Errore importazione: ${err.message}`, type: "err" });
    } finally {
      setImporting(false);
    }
  }

  const pct = progress.total ? Math.round((progress.cur / progress.total) * 100) : 0;

  return (
    <div className="modal-backdrop" onClick={() => !importing && onClose()}>
      <div className="modal-box modal-import" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>Importa Collezione (Moxfield / ManaBox / CSV)</h3>
          <button type="button" className="modal-close-inline" onClick={() => !importing && onClose()}>
            <X size={18} />
          </button>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10, flexWrap: "wrap" }}>
          <span style={{ color: "var(--muted)", fontSize: "0.86rem" }}>
            Incolla una lista (es. <code>2x Rhystic Study (WOT) 25 *F*</code>) oppure carica un file <code>.csv</code>.
          </span>
          <button
            type="button"
            className="btn"
            disabled={importing}
            onClick={() => fileRef.current?.click()}
          >
            <Upload size={15} /> Carica file .CSV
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
          placeholder={"1 Sol Ring (CMM) 396\n2x Rhystic Study (WOT) 25 *F*\n1 Lightning Bolt"}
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
          <button type="button" className="btn" onClick={onClose} disabled={importing}>Annulla</button>
          <button type="button" className="btn primary" onClick={handleImport} disabled={importing}>
            {importing ? `Importazione (${pct}%)...` : "Importa nella Collezione"}
          </button>
        </div>
      </div>
    </div>
  );
}