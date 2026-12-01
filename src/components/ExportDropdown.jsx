import { useEffect, useRef, useState } from "react";
import { Check, Copy, Download, FileSpreadsheet, FileText } from "lucide-react";
import {
  copyCollectionText,
  downloadCollectionCsv,
  downloadCollectionTxt,
} from "../lib/exportCollection";

export default function ExportDropdown({ items, baseName, label = "Esporta", compact = false }) {
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  const wrapRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    function handleOutside(e) {
      if (wrapRef.current && !wrapRef.current.contains(e.target)) {
        setOpen(false);
      }
    }
    document.addEventListener("mousedown", handleOutside);
    return () => document.removeEventListener("mousedown", handleOutside);
  }, [open]);

  const disabled = !items || items.length === 0;

  async function handleCopy() {
    if (disabled) return;
    try {
      await copyCollectionText(items);
      setCopied(true);
      setTimeout(() => {
        setCopied(false);
        setOpen(false);
      }, 900);
    } catch {
      setOpen(false);
    }
  }

  return (
    <div className="export-dd" ref={wrapRef}>
      <button
        type="button"
        className={`btn ${compact ? "btn-compact" : ""}`}
        disabled={disabled}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        title="Esporta come testo o CSV"
      >
        <Download size={compact ? 14 : 16} />
        <span>{label}</span>
      </button>

      {open && (
        <div className="export-dd-menu" onClick={(e) => e.stopPropagation()}>
          <button type="button" className="export-dd-item" onClick={handleCopy}>
            {copied ? <Check size={14} color="#4ade80" /> : <Copy size={14} />}
            <span>{copied ? "Copiato!" : "Copia come testo"}</span>
          </button>
          <button
            type="button"
            className="export-dd-item"
            onClick={() => {
              downloadCollectionTxt(items, baseName);
              setOpen(false);
            }}
          >
            <FileText size={14} />
            <span>Scarica .TXT</span>
          </button>
          <button
            type="button"
            className="export-dd-item"
            onClick={() => {
              downloadCollectionCsv(items, baseName);
              setOpen(false);
            }}
          >
            <FileSpreadsheet size={14} />
            <span>Scarica .CSV</span>
          </button>
        </div>
      )}
    </div>
  );
}