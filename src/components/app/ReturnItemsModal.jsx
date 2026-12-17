import { useState } from "react";
import { api, formatINR } from "@/lib/api";
import { RotateCcw, X, CheckCircle2, PackageCheck, FileText } from "lucide-react";
import { toast } from "sonner";

export default function ReturnItemsModal({ invoice, onClose, onReturned }) {
  const [selectedIdx, setSelectedIdx] = useState(0);
  const [returnQty, setReturnQty] = useState(1);
  const [reason, setReason] = useState("customer_return");
  const [submitting, setSubmitting] = useState(false);
  const [lastResult, setLastResult] = useState(null);

  if (!invoice) return null;

  const lines = Array.isArray(invoice.lines) ? invoice.lines : [];
  const currentLine = lines[selectedIdx] || null;
  const maxQty = currentLine ? Math.max(0, Number(currentLine.qty) || 0) : 0;
  const isInventoryPart = Boolean(
    currentLine?.item_id && currentLine?.item_type === "part",
  );

  const handleSelectLine = (idx) => {
    setSelectedIdx(idx);
    const l = lines[idx];
    const q = Math.max(0, Number(l?.qty) || 0);
    setReturnQty(q >= 1 ? 1 : q);
    setLastResult(null);
  };

  const handleReturnSubmit = async (e) => {
    e.preventDefault();
    if (!currentLine) return;

    const qtyNum = Number(returnQty);
    if (!qtyNum || qtyNum <= 0 || qtyNum > maxQty) {
      toast.error(`Return quantity must be between 0.5 and ${maxQty}`);
      return;
    }

    setSubmitting(true);
    try {
      const { data } = await api.post(`/invoices/${invoice.id}/return`, {
        line_index: selectedIdx,
        return_qty: qtyNum,
        reason: reason.trim() || "customer_return",
      });

      setLastResult(data);
      toast.success(data.message || "Item return recorded");
      if (typeof onReturned === "function") {
        onReturned(data);
      }
    } catch (err) {
      const detail = err?.response?.data?.detail;
      toast.error(
        typeof detail === "string" ? detail : "Failed to process item return",
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-white border border-slate-900 rounded-sm max-w-lg w-full max-h-[90vh] overflow-auto p-4 sm:p-5">
        <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-200">
          <div>
            <div className="text-[10px] font-mono-tab uppercase tracking-widest text-slate-500">
              Part Return & Conditional Restock
            </div>
            <h2 className="font-display font-bold text-base sm:text-lg uppercase text-slate-900">
              Return Items · {invoice.invoice_no}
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

        {lines.length === 0 ? (
          <div className="text-sm text-slate-500 py-6 text-center">
            No line items found on this invoice.
          </div>
        ) : (
          <form onSubmit={handleReturnSubmit} className="space-y-4">
            <div>
              <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-700 mb-1.5">
                Select Billed Line
              </span>
              <div className="space-y-1.5 max-h-48 overflow-y-auto border border-slate-200 rounded-sm p-2">
                {lines.map((line, idx) => {
                  const hasStockLink = Boolean(
                    line.item_id && line.item_type === "part",
                  );
                  const active = idx === selectedIdx;
                  return (
                    <button
                      key={`${line.item_id || "custom"}-${idx}`}
                      type="button"
                      onClick={() => handleSelectLine(idx)}
                      className={`w-full text-left p-2 rounded-sm border text-xs flex items-center justify-between gap-2 transition-colors ${
                        active
                          ? "border-blue-600 bg-blue-50/60"
                          : "border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">
                          {line.name}
                        </div>
                        <div className="flex items-center gap-2 mt-0.5 font-mono-tab text-[10px]">
                          <span className="text-slate-500">
                            Billed: {line.qty} × {formatINR(line.unit_price)}
                          </span>
                          {hasStockLink ? (
                            <span className="inline-flex items-center gap-1 text-emerald-700 font-bold uppercase">
                              <PackageCheck className="w-3 h-3" /> Restocks
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-amber-700 font-bold uppercase">
                              <FileText className="w-3 h-3" /> Custom (No Stock)
                            </span>
                          )}
                        </div>
                      </div>
                      <div className="font-mono-tab font-bold text-slate-900 shrink-0">
                        {formatINR(line.total)}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {currentLine && (
              <div className="bg-slate-50 border border-slate-200 rounded-sm p-3 text-xs font-mono-tab">
                {isInventoryPart ? (
                  <span className="text-emerald-800">
                    Inventory-linked part: returned quantity will be{" "}
                    <strong>added back to stock</strong> and logged in stock
                    movements.
                  </span>
                ) : (
                  <span className="text-amber-800">
                    Custom / manual item (or labor): returned for credit/refund
                    only; <strong>inventory stock will not change</strong>.
                  </span>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="block">
                <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-700 mb-1">
                  Return Qty (Max {maxQty})
                </span>
                <input
                  type="number"
                  step="0.5"
                  min="0.5"
                  max={maxQty}
                  value={returnQty}
                  onChange={(e) => setReturnQty(e.target.value)}
                  className="w-full border border-slate-300 rounded-sm px-2.5 py-1.5 text-sm font-mono-tab"
                  required
                />
              </label>

              <label className="block">
                <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-700 mb-1">
                  Reason
                </span>
                <select
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="w-full border border-slate-300 rounded-sm px-2.5 py-1.5 text-sm font-mono-tab"
                >
                  <option value="customer_return">Customer Return</option>
                  <option value="wrong_part">Wrong Part / Fitment</option>
                  <option value="defective">Defective / Damaged</option>
                  <option value="excess_job_part">Excess Part from Job</option>
                </select>
              </label>
            </div>

            {lastResult && (
              <div className="border border-emerald-300 bg-emerald-50 text-emerald-900 rounded-sm p-3 text-xs space-y-1">
                <div className="flex items-center gap-1.5 font-bold">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>{lastResult.message}</span>
                </div>
                <div className="font-mono-tab text-[11px]">
                  Refund / Credit Value:{" "}
                  <strong>{formatINR(lastResult.refund_amount ?? 0)}</strong> ·{" "}
                  Restocked: <strong>{lastResult.restocked ? "Yes" : "No"}</strong>
                </div>
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={onClose}
                className="border border-slate-300 text-slate-800 px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm hover:bg-slate-100"
              >
                Close
              </button>
              <button
                type="submit"
                disabled={submitting || maxQty <= 0}
                className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm disabled:opacity-60"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                {submitting ? "Processing…" : "Confirm Return"}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}