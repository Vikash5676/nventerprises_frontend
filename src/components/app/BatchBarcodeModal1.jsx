import { useMemo, useState } from "react";
import { X, Printer, CheckSquare, Square, Sparkles } from "lucide-react";
import { formatINR } from "@/lib/api";

function generateInternalBarcode() {
  const num = Math.floor(100000000000 + Math.random() * 900000000000);
  return `29${String(num).slice(0, 11)}`;
}

// Deterministic visual bars so barcodes scan/render consistently per code
function BarcodeBars({ code, height = 34, className = "w-full h-9 block" }) {
  const bars = useMemo(() => {
    const s = String(code || "000000000000");
    const segs = [];
    for (let i = 0; i < s.length; i += 1) {
      const ch = s.charCodeAt(i);
      const w1 = (ch % 3) + 1;
      const g1 = ((ch >> 1) % 2) + 1;
      const w2 = ((ch >> 2) % 2) + 1;
      segs.push(
        { w: w1, fill: true },
        { w: g1, fill: false },
        { w: w2, fill: true },
        { w: 1, fill: false },
      );
    }
    return segs;
  }, [code]);

  const totalUnits = bars.reduce((sum, b) => sum + b.w, 0) || 1;

  return (
    <svg
      viewBox={`0 0 ${totalUnits} ${height}`}
      className={className}
      preserveAspectRatio="none"
      aria-label={`Barcode ${code}`}
    >
      {
        bars.reduce(
          (acc, b, idx) => {
            if (b.fill) {
              acc.rects.push(
                <rect
                  key={idx}
                  x={acc.x}
                  y={0}
                  width={b.w}
                  height={height}
                  fill="#000000"
                />,
              );
            }
            acc.x += b.w;
            return acc;
          },
          { x: 0, rects: [] },
        ).rects
      }
    </svg>
  );
}

const PAPER_MODES = [
  { id: "a4", label: "A4 Sheet (Grid)" },
  { id: "thermal-58", label: "Thermal Roll 58mm" },
  { id: "thermal-80", label: "Thermal Roll 80mm" },
  { id: "sticker-50x25", label: "Sticker 50×25mm" },
  { id: "sticker-38x25", label: "Sticker 38×25mm" },
];

export default function BatchBarcodeModal({
  items,
  shopName,
  onClose,
  onAssignBarcode,
}) {
  const partItems = useMemo(
    () => (items || []).filter((i) => i.item_type === "part"),
    [items],
  );

  const [filter, setFilter] = useState("");
  const [selectedQty, setSelectedQty] = useState(() => {
    const initial = {};
    partItems.forEach((it) => {
      if (Number(it.stock) > 0 && Number(it.stock) <= 12) {
        initial[it.id] = Math.max(1, Math.round(Number(it.stock)));
      }
    });
    return initial;
  });
  const [codes, setCodes] = useState(() => {
    const map = {};
    partItems.forEach((it) => {
      map[it.id] = (it.barcode || "").trim();
    });
    return map;
  });
  const [paperMode, setPaperMode] = useState("a4");
  const [cols, setCols] = useState(4);
  const [showPrice, setShowPrice] = useState(true);
  const [showShop, setShowShop] = useState(true);
  const [savingId, setSavingId] = useState(null);

  const isThermalRoll =
    paperMode === "thermal-58" || paperMode === "thermal-80";
  const isSticker =
    paperMode === "sticker-50x25" || paperMode === "sticker-38x25";
  const isA4 = paperMode === "a4";

  const visibleParts = useMemo(() => {
    const s = filter.trim().toLowerCase();
    if (!s) return partItems;
    return partItems.filter(
      (i) =>
        (i.name || "").toLowerCase().includes(s) ||
        (codes[i.id] || i.barcode || "").toLowerCase().includes(s) ||
        (i.rack_location || "").toLowerCase().includes(s),
    );
  }, [partItems, filter, codes]);

  const setQty = (id, qty) => {
    const n = Math.max(0, Math.min(200, Math.floor(Number(qty) || 0)));
    setSelectedQty((prev) => {
      const next = { ...prev };
      if (n <= 0) delete next[id];
      else next[id] = n;
      return next;
    });
  };

  const toggleItem = (item) => {
    if (selectedQty[item.id]) {
      setQty(item.id, 0);
    } else {
      if (!codes[item.id]) {
        setCodes((prev) => ({ ...prev, [item.id]: generateInternalBarcode() }));
      }
      setQty(item.id, Math.max(1, Math.round(Number(item.stock) || 1)));
    }
  };

  const fillFromStock = () => {
    const next = {};
    visibleParts.forEach((it) => {
      const q = Math.max(1, Math.min(50, Math.round(Number(it.stock) || 1)));
      next[it.id] = q;
    });
    setSelectedQty((prev) => ({ ...prev, ...next }));
  };

  const clearSelection = () => setSelectedQty({});

  const ensureCode = async (item) => {
    const existing = (codes[item.id] || item.barcode || "").trim();
    if (existing) return existing;
    const generated = generateInternalBarcode();
    setCodes((prev) => ({ ...prev, [item.id]: generated }));
    if (onAssignBarcode) {
      setSavingId(item.id);
      try {
        await onAssignBarcode(item, generated);
      } finally {
        setSavingId(null);
      }
    }
    return generated;
  };

  const labelsToPrint = useMemo(() => {
    const out = [];
    for (const item of partItems) {
      const qty = selectedQty[item.id] || 0;
      if (qty <= 0) continue;
      const code =
        (codes[item.id] || item.barcode || "").trim() ||
        generateInternalBarcode();
      for (let i = 0; i < qty; i += 1) {
        out.push({ key: `${item.id}-${i}`, item, code });
      }
    }
    return out;
  }, [partItems, selectedQty, codes]);

  const selectedCount = Object.keys(selectedQty).length;

  // Dynamic CSS for @page and print layout based on selected printer mode
  const printCSS = useMemo(() => {
    if (paperMode === "thermal-58") {
      return `
        @page { size: 58mm auto; margin: 2mm; }
        @media print {
          body * { visibility: hidden; }
          .barcode-sheet, .barcode-sheet * { visibility: visible; }
          .barcode-sheet {
            position: absolute;
            top: 0;
            left: 0;
            width: 54mm !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 3mm !important;
            padding: 0 !important;
            margin: 0 !important;
            border: 0 !important;
          }
          .barcode-label {
            width: 100% !important;
            border: 1px dashed #64748b !important;
            padding: 2mm !important;
            page-break-inside: avoid;
            break-inside: avoid;
          }
        }
      `;
    }
    if (paperMode === "thermal-80") {
      return `
        @page { size: 80mm auto; margin: 2mm; }
        @media print {
          body * { visibility: hidden; }
          .barcode-sheet, .barcode-sheet * { visibility: visible; }
          .barcode-sheet {
            position: absolute;
            top: 0;
            left: 0;
            width: 76mm !important;
            display: flex !important;
            flex-direction: column !important;
            gap: 3mm !important;
            padding: 0 !important;
            margin: 0 !important;
            border: 0 !important;
          }
          .barcode-label {
            width: 100% !important;
            border: 1px dashed #64748b !important;
            padding: 2.5mm !important;
            page-break-inside: avoid;
            break-inside: avoid;
          }
        }
      `;
    }
    if (paperMode === "sticker-50x25") {
      return `
        @page { size: 50mm 25mm; margin: 0; }
        @media print {
          body * { visibility: hidden; }
          .barcode-sheet, .barcode-sheet * { visibility: visible; }
          .barcode-sheet {
            position: absolute;
            top: 0;
            left: 0;
            width: 50mm !important;
            display: block !important;
            padding: 0 !important;
            margin: 0 !important;
            border: 0 !important;
          }
          .barcode-label {
            width: 50mm !important;
            height: 25mm !important;
            border: 0 !important;
            padding: 1.5mm 2mm !important;
            box-sizing: border-box;
            page-break-after: always;
            break-after: page;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .barcode-label:last-child {
            page-break-after: auto;
            break-after: auto;
          }
        }
      `;
    }
    if (paperMode === "sticker-38x25") {
      return `
        @page { size: 38mm 25mm; margin: 0; }
        @media print {
          body * { visibility: hidden; }
          .barcode-sheet, .barcode-sheet * { visibility: visible; }
          .barcode-sheet {
            position: absolute;
            top: 0;
            left: 0;
            width: 38mm !important;
            display: block !important;
            padding: 0 !important;
            margin: 0 !important;
            border: 0 !important;
          }
          .barcode-label {
            width: 38mm !important;
            height: 25mm !important;
            border: 0 !important;
            padding: 1mm 1.5mm !important;
            box-sizing: border-box;
            page-break-after: always;
            break-after: page;
            page-break-inside: avoid;
            break-inside: avoid;
          }
          .barcode-label:last-child {
            page-break-after: auto;
            break-after: auto;
          }
        }
      `;
    }
    // Default: A4 Sheet
    return `
      @page { size: A4 portrait; margin: 6mm; }
      @media print {
        body * { visibility: hidden; }
        .barcode-sheet, .barcode-sheet * { visibility: visible; }
        .barcode-sheet {
          position: fixed;
          inset: 0;
          width: 100%;
          gap: 4px !important;
          border: 0 !important;
          padding: 0 !important;
        }
        .barcode-label {
          border: 1px dashed #64748b !important;
          page-break-inside: avoid;
          break-inside: avoid;
        }
      }
    `;
  }, [paperMode]);

  // Preview container styling matching selected paper mode
  const previewContainerClass = isThermalRoll
    ? `mx-auto flex flex-col gap-2 bg-white p-2 border border-slate-300 shadow-sm ${
        paperMode === "thermal-58" ? "w-[220px]" : "w-[300px]"
      }`
    : isSticker
      ? "mx-auto flex flex-col gap-3 items-center"
      : "grid gap-2 bg-white p-3 border border-slate-300";

  const previewContainerStyle = isA4
    ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }
    : undefined;

  const previewLabelClass = isSticker
    ? `barcode-label border border-dashed border-slate-400 rounded-sm p-2 flex flex-col justify-between bg-white shadow-sm ${
        paperMode === "sticker-50x25"
          ? "w-[220px] h-[110px]"
          : "w-[180px] h-[115px]"
      }`
    : "barcode-label border border-slate-300 rounded-sm p-2 flex flex-col justify-between bg-white break-inside-avoid";

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5 print:static print:bg-white print:p-0">
      <div className="bg-white border border-slate-900 rounded-sm w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden print:max-h-none print:border-0 print:overflow-visible">
        {/* Header */}
        <div className="no-print px-4 py-3 border-b border-slate-300 flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-mono-tab uppercase tracking-widest text-slate-500">
              Multi-Item Labels · A4 & Thermal Printers
            </div>
            <h2 className="font-display font-bold text-base sm:text-lg uppercase text-slate-900">
              Batch Barcode Labels ({selectedCount} items ·{" "}
              {labelsToPrint.length} labels)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-slate-500 hover:text-slate-900 p-1"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Controls */}
        <div className="no-print p-3 sm:p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2 sm:gap-3">
          <input
            type="text"
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            placeholder="Filter parts by name, barcode, or rack…"
            className="flex-1 min-w-[180px] border border-slate-300 bg-white rounded-sm px-3 py-1.5 text-xs font-mono-tab"
          />
          <button
            type="button"
            onClick={fillFromStock}
            className="border border-slate-900 bg-white hover:bg-slate-100 text-slate-900 px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm"
          >
            Set Qty = Stock
          </button>
          <button
            type="button"
            onClick={clearSelection}
            className="border border-slate-300 bg-white hover:bg-slate-100 text-slate-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm"
          >
            Clear All
          </button>

          <label className="inline-flex items-center gap-1.5 text-xs font-mono-tab">
            <span>Paper:</span>
            <select
              value={paperMode}
              onChange={(e) => setPaperMode(e.target.value)}
              className="border border-slate-900 bg-white rounded-sm px-2 py-1 font-bold"
            >
              {PAPER_MODES.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.label}
                </option>
              ))}
            </select>
          </label>

          {isA4 && (
            <label className="inline-flex items-center gap-1.5 text-xs font-mono-tab">
              <span>Cols:</span>
              <select
                value={cols}
                onChange={(e) => setCols(Number(e.target.value))}
                className="border border-slate-300 bg-white rounded-sm px-2 py-1"
              >
                <option value={3}>3</option>
                <option value={4}>4</option>
                <option value={5}>5</option>
              </select>
            </label>
          )}

          <label className="inline-flex items-center gap-1 text-xs font-mono-tab cursor-pointer">
            <input
              type="checkbox"
              checked={showPrice}
              onChange={(e) => setShowPrice(e.target.checked)}
            />
            Price
          </label>
          <label className="inline-flex items-center gap-1 text-xs font-mono-tab cursor-pointer">
            <input
              type="checkbox"
              checked={showShop}
              onChange={(e) => setShowShop(e.target.checked)}
            />
            Shop
          </label>
          <button
            type="button"
            disabled={labelsToPrint.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" /> Print ({labelsToPrint.length})
          </button>
        </div>

        {/* Item Picker + Live Sheet Preview */}
        <div className="flex-1 overflow-auto grid grid-cols-1 lg:grid-cols-12 print:block">
          {/* Picker */}
          <div className="no-print lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 overflow-auto max-h-[60vh] lg:max-h-none divide-y divide-slate-100">
            {visibleParts.map((item) => {
              const qty = selectedQty[item.id] || 0;
              const active = qty > 0;
              const code = (codes[item.id] || item.barcode || "").trim();
              return (
                <div
                  key={item.id}
                  className={`p-3 flex items-center justify-between gap-2 text-xs ${
                    active ? "bg-blue-50/50" : "bg-white"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleItem(item)}
                    className="flex items-start gap-2 text-left min-w-0 flex-1"
                  >
                    {active ? (
                      <CheckSquare className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
                    ) : (
                      <Square className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="font-semibold text-slate-900 truncate">
                        {item.name}
                      </div>
                      <div className="font-mono-tab text-[10px] text-slate-500 flex flex-wrap gap-x-2 mt-0.5">
                        <span>Stock: {item.stock ?? 0}</span>
                        <span>{formatINR(item.unit_price)}</span>
                        <span>{code || "No barcode"}</span>
                      </div>
                    </div>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    {!code && (
                      <button
                        type="button"
                        disabled={savingId === item.id}
                        onClick={() => ensureCode(item)}
                        className="border border-slate-300 hover:border-slate-900 px-1.5 py-1 rounded-sm text-[10px] font-bold uppercase inline-flex items-center gap-0.5"
                        title="Generate & save internal barcode"
                      >
                        <Sparkles className="w-3 h-3" /> Gen
                      </button>
                    )}
                    <input
                      type="number"
                      min="0"
                      max="200"
                      value={qty}
                      onChange={(e) => setQty(item.id, e.target.value)}
                      className="w-16 border border-slate-300 rounded-sm px-2 py-1 text-right font-mono-tab"
                      aria-label={`Label quantity for ${item.name}`}
                    />
                  </div>
                </div>
              );
            })}
            {visibleParts.length === 0 && (
              <div className="p-6 text-center text-xs text-slate-500">
                No matching parts.
              </div>
            )}
          </div>

          {/* Printable Sheet */}
          <div className="lg:col-span-7 p-4 bg-slate-100 overflow-auto print:bg-white print:p-0 print:overflow-visible">
            {labelsToPrint.length === 0 ? (
              <div className="no-print h-64 flex items-center justify-center text-xs font-mono-tab uppercase text-slate-500 border border-dashed border-slate-300 bg-white rounded-sm">
                Select items and set quantities to preview the print sheet
              </div>
            ) : (
              <div
                className={`print-area barcode-sheet ${previewContainerClass}`}
                style={previewContainerStyle}
              >
                {labelsToPrint.map(({ key, item, code }) => (
                  <div key={key} className={previewLabelClass}>
                    {showShop && shopName && (
                      <div className="text-[8px] font-mono-tab uppercase tracking-wider text-slate-600 truncate text-center">
                        {shopName}
                      </div>
                    )}
                    <div
                      className={`font-bold text-slate-900 leading-tight line-clamp-2 text-center my-0.5 ${
                        isThermalRoll ? "text-[11px]" : "text-[10px]"
                      }`}
                    >
                      {item.name}
                    </div>
                    <BarcodeBars
                      code={code}
                      className={
                        isSticker
                          ? "w-full h-8 block"
                          : isThermalRoll
                            ? "w-full h-11 block"
                            : "w-full h-9 block"
                      }
                    />
                    <div className="flex items-center justify-between gap-1 text-[9px] font-mono-tab mt-0.5">
                      <span className="truncate">{code}</span>
                      {showPrice && (
                        <span className="font-bold shrink-0">
                          {formatINR(item.unit_price)}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        <style>{printCSS}</style>
      </div>
    </div>
  );
}
