import { useEffect, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { Printer, X, Check } from "lucide-react";
import { formatINR } from "@/lib/api";

function BarcodeSvg({ value }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current || !value) return;
    try {
      JsBarcode(svgRef.current, String(value), {
        format: "CODE128",
        width: 1.5,
        height: 34,
        displayValue: true,
        fontSize: 11,
        font: "JetBrains Mono, monospace",
        margin: 2,
      });
    } catch {
      // Fallback handled by text display if invalid characters exist
    }
  }, [value]);

  return <svg ref={svgRef} className="mx-auto max-w-full" />;
}

export default function BarcodeLabelSheet({
  item,
  shopName,
  onClose,
  onSaveBarcode,
  isNewBarcode,
}) {
  const [copies, setCopies] = useState(Math.max(1, Number(item.stock) || 4));
  const [layout, setLayout] = useState("thermal"); // "thermal" | "a4"
  const [savingBarcode, setSavingBarcode] = useState(false);

  const handleSaveAndPrint = async () => {
    if (isNewBarcode && onSaveBarcode) {
      setSavingBarcode(true);
      try {
        await onSaveBarcode(item.barcode);
      } finally {
        setSavingBarcode(false);
      }
    }
    setTimeout(() => window.print(), 100);
  };

  return (
    <div className="bg-white border-2 border-slate-900 rounded-sm p-4 mb-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-3 pb-3 mb-3 border-b border-slate-200">
        <div>
          <div className="text-[10px] font-mono-tab uppercase tracking-widest text-slate-500">
            Scannable Code-128 Label Print
          </div>
          <h2 className="font-display font-bold text-base uppercase text-slate-900">
            {item.name} · <span className="font-mono-tab">{item.barcode}</span>
          </h2>
          {isNewBarcode && (
            <div className="text-[11px] text-amber-700 font-mono-tab mt-0.5">
              New barcode generated — will be saved to this part on print
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex border border-slate-300 rounded-sm overflow-hidden text-[11px] font-bold uppercase">
            <button
              type="button"
              onClick={() => setLayout("thermal")}
              className={`px-2.5 py-1.5 ${
                layout === "thermal"
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-700"
              }`}
            >
              Thermal (50×25mm)
            </button>
            <button
              type="button"
              onClick={() => setLayout("a4")}
              className={`px-2.5 py-1.5 ${
                layout === "a4"
                  ? "bg-slate-900 text-white"
                  : "bg-white text-slate-700"
              }`}
            >
              A4 Sheet
            </button>
          </div>

          <label className="text-xs font-mono-tab uppercase text-slate-700 flex items-center gap-1.5">
            Labels:
            <input
              type="number"
              min="1"
              max="100"
              value={copies}
              onChange={(e) =>
                setCopies(Math.min(100, Math.max(1, Number(e.target.value) || 1)))
              }
              className="w-16 border border-slate-300 rounded-sm px-2 py-1 text-right font-mono-tab"
            />
          </label>

          {isNewBarcode && onSaveBarcode && (
            <button
              type="button"
              disabled={savingBarcode}
              onClick={() => onSaveBarcode(item.barcode)}
              className="inline-flex items-center gap-1 border border-emerald-700 text-emerald-700 hover:bg-emerald-50 px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm"
            >
              <Check className="w-3.5 h-3.5" /> Save Code
            </button>
          )}

          <button
            type="button"
            disabled={savingBarcode}
            onClick={handleSaveAndPrint}
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm"
          >
            <Printer className="w-3.5 h-3.5" /> Print Labels
          </button>

          <button
            type="button"
            onClick={onClose}
            className="border border-slate-300 text-slate-700 p-1.5 rounded-sm hover:bg-slate-100"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Printable Label Container */}
      <div
        id="barcode-print-sheet"
        className={
          layout === "thermal"
            ? "flex flex-wrap gap-2"
            : "grid grid-cols-2 sm:grid-cols-4 gap-2"
        }
      >
        {Array.from({ length: copies }).map((_, idx) => (
          <div
            key={idx}
            className={`barcode-sticker border border-slate-300 rounded-sm p-2 text-center bg-white flex flex-col justify-between ${
              layout === "thermal" ? "w-[190px] h-[96px]" : "w-full"
            }`}
          >
            <div className="text-[9px] font-mono-tab uppercase tracking-wider text-slate-500 truncate">
              {shopName || "Workshop"}
            </div>
            <div className="text-[11px] font-bold text-slate-900 truncate leading-tight">
              {item.name}
            </div>
            <BarcodeSvg value={item.barcode} />
            <div className="flex justify-between text-[9px] font-mono-tab font-bold text-slate-800 px-1">
              <span>MRP {formatINR(item.unit_price)}</span>
              <span>{item.rack_location || ""}</span>
            </div>
          </div>
        ))}
      </div>

      <style>{`
        @media print {
          body * {
            visibility: hidden !important;
          }
          #barcode-print-sheet,
          #barcode-print-sheet * {
            visibility: visible !important;
          }
          #barcode-print-sheet {
            position: fixed !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            background: white !important;
            padding: 4mm !important;
          }
          .barcode-sticker {
            break-inside: avoid !important;
            page-break-inside: avoid !important;
            border: 1px solid #cbd5e1 !important;
          }
        }
      `}</style>
    </div>
  );
}