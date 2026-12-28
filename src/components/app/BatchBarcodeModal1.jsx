import { useEffect, useMemo, useRef, useState } from "react";
import JsBarcode from "jsbarcode";
import { X, Printer, CheckSquare, Square, Sparkles } from "lucide-react";
import { formatINR } from "@/lib/api";

function generateInternalBarcode() {
  const num = Math.floor(100000000000 + Math.random() * 900000000000);
  return `29${String(num).slice(0, 11)}`;
}

function escapeHtml(str) {
  return String(str ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function buildBarcodeSvgMarkup(code, height = 28) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  try {
    JsBarcode(svg, String(code), {
      format: "CODE128",
      width: 1.25,
      height,
      displayValue: false,
      margin: 0,
    });
    svg.setAttribute(
      "style",
      "display:block;width:100%;max-width:44mm;height:auto;margin:0 auto;",
    );
    return svg.outerHTML;
  } catch {
    return "";
  }
}

function Code128Bars({ code, height = 28 }) {
  const svgRef = useRef(null);

  useEffect(() => {
    if (!svgRef.current || !code) return;
    try {
      JsBarcode(svgRef.current, String(code), {
        format: "CODE128",
        width: 1.25,
        height,
        displayValue: false,
        margin: 0,
      });
    } catch {
      // Text fallback remains visible
    }
  }, [code, height]);

  return <svg ref={svgRef} className="w-full max-h-8 block mx-auto" />;
}

const PAPER_MODES = [
  { id: "sticker-50x25", label: "Sticker 50×25mm" },
  { id: "sticker-38x25", label: "Sticker 38×25mm" },
  { id: "thermal-58", label: "Thermal Roll 58mm" },
  { id: "thermal-80", label: "Thermal Roll 80mm" },
  { id: "a4", label: "A4 Sheet (Grid)" },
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
  const [selectedQty, setSelectedQty] = useState({});
  const [codes, setCodes] = useState({});
  const [paperMode, setPaperMode] = useState("sticker-50x25");
  const [cols, setCols] = useState(4);
  const [showPrice, setShowPrice] = useState(true);
  const [showShop, setShowShop] = useState(true);
  const [savingId, setSavingId] = useState(null);

  useEffect(() => {
    setCodes((prev) => {
      const next = { ...prev };
      for (const it of partItems) {
        const trimmed = (it.barcode || "").trim();
        if (trimmed) next[it.id] = trimmed;
      }
      return next;
    });
  }, [partItems]);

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

  const toggleItem = async (item) => {
    if (selectedQty[item.id]) {
      setQty(item.id, 0);
      return;
    }
    await ensureCode(item);
    setQty(item.id, Math.max(1, Math.round(Number(item.stock) || 1)));
  };

  const fillFromStock = async () => {
    const nextQty = {};
    for (const it of visibleParts) {
      await ensureCode(it);
      nextQty[it.id] = Math.max(
        1,
        Math.min(50, Math.round(Number(it.stock) || 1)),
      );
    }
    setSelectedQty((prev) => ({ ...prev, ...nextQty }));
  };

  const clearSelection = () => setSelectedQty({});

  const labelsToPrint = useMemo(() => {
    const out = [];
    for (const item of partItems) {
      const qty = selectedQty[item.id] || 0;
      if (qty <= 0) continue;
      const code = (codes[item.id] || item.barcode || "").trim();
      if (!code) continue;
      for (let i = 0; i < qty; i += 1) {
        out.push({ key: `${item.id}-${i}`, item, code });
      }
    }
    return out;
  }, [partItems, selectedQty, codes]);

  const handlePrint = () => {
    if (labelsToPrint.length === 0) return;

    const pageCss =
      paperMode === "sticker-50x25"
        ? `
          @page { size: 50mm 25mm; margin: 0; }
          body { margin: 0; padding: 0; width: 50mm; }
          .label {
            width: 50mm; height: 25mm; padding: 1.2mm 1.8mm;
            display: flex; flex-direction: column; align-items: center; justify-content: center;
            text-align: center; box-sizing: border-box; overflow: hidden;
            page-break-after: always; break-after: page;
          }
          .label:last-child { page-break-after: auto; break-after: auto; }
          .shop { font-size: 6.5pt; line-height: 1.1; }
          .name { font-size: 7.5pt; font-weight: 700; line-height: 1.15; max-height: 2.3em; overflow: hidden; }
          .meta { font-size: 6.5pt; line-height: 1.1; margin-top: 0.6mm; }
        `
        : paperMode === "sticker-38x25"
          ? `
            @page { size: 38mm 25mm; margin: 0; }
            body { margin: 0; padding: 0; width: 38mm; }
            .label {
              width: 38mm; height: 25mm; padding: 1mm 1.5mm;
              display: flex; flex-direction: column; align-items: center; justify-content: center;
              text-align: center; box-sizing: border-box; overflow: hidden;
              page-break-after: always; break-after: page;
            }
            .label:last-child { page-break-after: auto; break-after: auto; }
            .shop { font-size: 6pt; line-height: 1.1; }
            .name { font-size: 7pt; font-weight: 700; line-height: 1.15; max-height: 2.3em; overflow: hidden; }
            .meta { font-size: 6pt; line-height: 1.1; margin-top: 0.6mm; }
          `
          : paperMode === "thermal-58" || paperMode === "thermal-80"
            ? `
              @page { size: ${paperMode === "thermal-58" ? "58mm" : "80mm"} auto; margin: 2mm; }
              body { margin: 0; padding: 0; }
              .sheet { display: flex; flex-direction: column; gap: 3mm; }
              .label {
                border: 1px dashed #64748b; padding: 2mm;
                display: flex; flex-direction: column; align-items: center; justify-content: center;
                text-align: center; break-inside: avoid; page-break-inside: avoid;
              }
              .shop { font-size: 7pt; }
              .name { font-size: 9pt; font-weight: 700; }
              .meta { font-size: 7.5pt; margin-top: 1mm; }
            `
            : `
              @page { size: A4 portrait; margin: 6mm; }
              body { margin: 0; padding: 0; }
              .sheet { display: grid; grid-template-columns: repeat(${cols}, minmax(0, 1fr)); gap: 3mm; }
              .label {
                border: 1px dashed #64748b; padding: 2mm;
                display: flex; flex-direction: column; align-items: center; justify-content: center;
                text-align: center; break-inside: avoid; page-break-inside: avoid;
              }
              .shop { font-size: 7pt; }
              .name { font-size: 8.5pt; font-weight: 700; }
              .meta { font-size: 7pt; margin-top: 1mm; }
            `;

    const svgHeight = isSticker ? 22 : 30;
    const cardsHtml = labelsToPrint
      .map(({ item, code }) => {
        const svgMarkup = buildBarcodeSvgMarkup(code, svgHeight);
        return `
          <div class="label">
            ${showShop && shopName ? `<div class="shop">${escapeHtml(shopName)}</div>` : ""}
            <div class="name">${escapeHtml(item.name)}</div>
            ${svgMarkup}
            <div class="meta">
              <span>${escapeHtml(code)}</span>
              ${showPrice ? ` <strong>${escapeHtml(formatINR(item.unit_price))}</strong>` : ""}
            </div>
          </div>
        `;
      })
      .join("");

    const printWin = window.open("", "_blank", "width=480,height=640");
    if (!printWin) {
      window.print();
      return;
    }

    printWin.document.open();
    printWin.document.write(`
      <!doctype html>
      <html>
        <head>
          <meta charset="utf-8" />
          <title>Barcode Labels</title>
          <style>
            * { box-sizing: border-box; font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace; color: #000; }
            ${pageCss}
          </style>
        </head>
        <body>
          <div class="sheet">${cardsHtml}</div>
          <script>
            window.onload = function () {
              setTimeout(function () {
                window.focus();
                window.print();
              }, 150);
            };
          </script>
        </body>
      </html>
    `);
    printWin.document.close();
  };

  const selectedCount = Object.keys(selectedQty).length;

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-3 sm:p-5">
      <div className="bg-white border border-slate-900 rounded-sm w-full max-w-5xl max-h-[92vh] flex flex-col overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-300 flex items-center justify-between gap-3">
          <div>
            <div className="text-[10px] font-mono-tab uppercase tracking-widest text-slate-500">
              Code-128 Batch Sheet · A4 & Thermal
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

        <div className="p-3 sm:p-4 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center gap-2 sm:gap-3">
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
            onClick={handlePrint}
            className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm disabled:opacity-50"
          >
            <Printer className="w-3.5 h-3.5" /> Print ({labelsToPrint.length})
          </button>
        </div>

        <div className="flex-1 overflow-auto grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 border-b lg:border-b-0 lg:border-r border-slate-200 overflow-auto max-h-[60vh] lg:max-h-none divide-y divide-slate-100">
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
                    />
                  </div>
                </div>
              );
            })}
          </div>

          <div className="lg:col-span-7 p-4 bg-slate-100 overflow-auto">
            {labelsToPrint.length === 0 ? (
              <div className="h-64 flex items-center justify-center text-xs font-mono-tab uppercase text-slate-500 border border-dashed border-slate-300 bg-white rounded-sm">
                Select items with a barcode and set quantities to preview
              </div>
            ) : (
              <div
                className={
                  isThermalRoll
                    ? `mx-auto flex flex-col gap-2 bg-white p-2 border border-slate-300 ${
                        paperMode === "thermal-58" ? "w-[220px]" : "w-[300px]"
                      }`
                    : isSticker
                      ? "mx-auto flex flex-col gap-3 items-center"
                      : "grid gap-2 bg-white p-3 border border-slate-300"
                }
                style={
                  isA4
                    ? { gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }
                    : undefined
                }
              >
                {labelsToPrint.map(({ key, item, code }) => (
                  <div
                    key={key}
                    className={
                      isSticker
                        ? `border border-dashed border-slate-400 rounded-sm p-2 flex flex-col items-center justify-center text-center bg-white ${
                            paperMode === "sticker-50x25"
                              ? "w-[220px] h-[110px]"
                              : "w-[180px] h-[115px]"
                          }`
                        : "border border-slate-300 rounded-sm p-2 flex flex-col items-center justify-center text-center bg-white break-inside-avoid"
                    }
                  >
                    {showShop && shopName && (
                      <div className="w-full text-[8px] font-mono-tab uppercase tracking-wider text-slate-600 truncate">
                        {shopName}
                      </div>
                    )}
                    <div className="w-full font-bold text-slate-900 leading-tight line-clamp-2 text-[10px] my-0.5">
                      {item.name}
                    </div>
                    <Code128Bars code={code} height={isSticker ? 22 : 30} />
                    <div className="w-full flex items-center justify-center gap-2 text-[9px] font-mono-tab mt-0.5">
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
      </div>
    </div>
  );
}
