function sanitizeFilename(name) {
  return String(name || "collezione")
    .trim()
    .replace(/[^a-zA-Z0-9_\-]+/g, "_")
    .replace(/^_+|_+$/g, "") || "collezione";
}

function csvEscape(val) {
  const s = String(val ?? "");
  if (/[",\r\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function buildExportText(items) {
  return (items || [])
    .map((it) => {
      const qty = Math.max(1, Number(it.quantity || 1));
      const setCode = String(it.set_code || "").toUpperCase();
      const cn = String(it.collector_number || "").trim();
      let line = `${qty} ${it.name || ""}`;
      if (setCode) {
        line += ` (${setCode})`;
        if (cn) line += ` ${cn}`;
      }
      if (it.foil) line += " *F*";
      return line;
    })
    .join("\n");
}

export function buildExportCsv(items) {
  const headers = [
    "Count",
    "Name",
    "Edition",
    "Set Name",
    "Collector Number",
    "Foil",
    "Rarity",
    "Price EUR",
  ];
  const rows = (items || []).map((it) => {
    const qty = Math.max(1, Number(it.quantity || 1));
    const unitPrice = it.foil
      ? (it.price_eur_foil ?? it.price_eur ?? "")
      : (it.price_eur ?? it.price_eur_foil ?? "");
    return [
      qty,
      it.name || "",
      String(it.set_code || "").toUpperCase(),
      it.set_name || "",
      it.collector_number || "",
      it.foil ? "foil" : "",
      it.rarity || "",
      unitPrice !== "" && unitPrice !== null ? Number(unitPrice).toFixed(2) : "",
    ]
      .map(csvEscape)
      .join(",");
  });
  return "\uFEFF" + [headers.join(","), ...rows].join("\r\n");
}

function triggerDownload(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadCollectionTxt(items, baseName = "collezione") {
  const txt = buildExportText(items);
  triggerDownload(txt, `${sanitizeFilename(baseName)}.txt`, "text/plain;charset=utf-8");
}

export function downloadCollectionCsv(items, baseName = "collezione") {
  const csv = buildExportCsv(items);
  triggerDownload(csv, `${sanitizeFilename(baseName)}.csv`, "text/csv;charset=utf-8");
}

export async function copyCollectionText(items) {
  const txt = buildExportText(items);
  await navigator.clipboard.writeText(txt);
}