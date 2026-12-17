import { useEffect, useMemo, useRef, useState } from "react";
import { api, formatINR } from "@/lib/api";
import { useShop } from "@/context/ShopContext";
import { PageHeader } from "@/components/app/ui";
import {
  Search,
  Trash2,
  Printer,
  Save,
  Loader as Loader2,
  Percent,
  BookmarkCheck,
} from "lucide-react";
import { toast } from "sonner";

const makeLineKey = () =>
  typeof crypto !== "undefined" && crypto.randomUUID
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

function getAvailableStock(item) {
  if (!item) return 0;
  const physical = Number(item.stock ?? 0) || 0;
  const reserved = Number(item.reserved_qty ?? 0) || 0;
  return Math.max(0, +(physical - reserved).toFixed(3));
}

function getLineDiscountAmount(line) {
  const qty = Math.max(0, Number(line.qty) || 0);
  const price = Math.max(0, Number(line.unit_price) || 0);
  const gross = qty * price;
  const val = Math.max(0, Number(line.discount_value) || 0);

  if (line.discount_type === "pct") {
    return +((gross * Math.min(100, val)) / 100).toFixed(2);
  }
  if (line.discount_type === "flat") {
    return +Math.min(gross, val).toFixed(2);
  }
  return 0;
}

export default function Billing() {
  const { shop } = useShop();
  const [items, setItems] = useState([]);
  const [q, setQ] = useState("");
  const [highlight, setHighlight] = useState(0);
  const [lines, setLines] = useState([]);
  const [customer, setCustomer] = useState({
    customer_name: "",
    customer_phone: "",
    customer_state: shop?.state || "Jharkhand",
    customer_gstin: "",
    vehicle_number: "",
    job_card_id: "",
  });
  const [split, setSplit] = useState({ cash: 0, upi: 0, udhaar: 0 });
  const [discount, setDiscount] = useState({ type: "", value: 0 });
  const [jobCards, setJobCards] = useState([]);
  const [savingDraft, setSavingDraft] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const searchRef = useRef(null);

  const fetchBillingData = async () => {
    try {
      const [inv, jc] = await Promise.all([
        api.get("/inventory"),
        api.get("/jobcards"),
      ]);
      setItems(inv.data || []);
      setJobCards((jc.data || []).filter((c) => c.status !== "invoiced"));
    } catch {
      toast.error("Failed to load inventory or job cards");
    }
  };

  useEffect(() => {
    fetchBillingData();
    searchRef.current?.focus();
  }, []);

  useEffect(() => {
    if (shop?.state) {
      setCustomer((prev) =>
        prev.customer_state === "Jharkhand"
          ? { ...prev, customer_state: shop.state }
          : prev,
      );
    }
  }, [shop?.state]);

  const addCustomLine = (itemType = "part") => {
    setLines((prev) => [
      ...prev,
      {
        _key: makeLineKey(),
        item_id: null,
        name: "",
        item_type: itemType,
        hsn_sac: itemType === "labor" ? "998714" : "",
        max_stock: null,
        qty: 1,
        unit_price: 0,
        discount_type: "",
        discount_value: 0,
        gst_rate: 18,
      },
    ]);
  };

  const filtered = useMemo(() => {
    if (!q.trim()) return [];
    const s = q.trim().toLowerCase();
    return items
      .filter(
        (i) =>
          (i.name || "").toLowerCase().includes(s) ||
          (i.barcode && String(i.barcode).toLowerCase() === s) ||
          (i.hsn_sac || "").toLowerCase().includes(s),
      )
      .slice(0, 8);
  }, [q, items]);

  const addLine = (it) => {
    const isPart = it.item_type === "part";
    const availableStock = getAvailableStock(it);

    if (isPart && availableStock <= 0) {
      toast.error(`${it.name} has no available stock`);
      return;
    }

    setLines((prev) => {
      const idx = prev.findIndex((l) => l.item_id && l.item_id === it.id);
      if (idx >= 0) {
        const nextQty = Number(prev[idx].qty) + 1;
        if (isPart && nextQty > availableStock) {
          toast.warning(
            `Only ${availableStock} available for ${it.name} (stock ${it.stock ?? 0}, reserved ${it.reserved_qty ?? 0})`,
          );
          return prev;
        }
        const copy = [...prev];
        copy[idx] = { ...copy[idx], qty: nextQty, max_stock: availableStock };
        return copy;
      }
      return [
        ...prev,
        {
          _key: makeLineKey(),
          item_id: it.id,
          name: it.name,
          item_type: it.item_type,
          hsn_sac: it.hsn_sac || "",
          max_stock: isPart ? availableStock : null,
          qty: 1,
          unit_price: Number(it.unit_price) || 0,
          discount_type: "",
          discount_value: 0,
          gst_rate: Number(it.gst_rate) || 0,
        },
      ];
    });
    setQ("");
    setHighlight(0);
    searchRef.current?.focus();
  };

  const onSearchKey = (e) => {
    if (e.key === "Enter") {
      e.preventDefault();
      const trimmed = q.trim();
      if (trimmed) {
        const exactBarcode = items.find(
          (i) => i.barcode && String(i.barcode).trim() === trimmed,
        );
        if (exactBarcode) {
          addLine(exactBarcode);
          return;
        }
      }
      if (filtered.length > 0) {
        addLine(filtered[highlight] || filtered[0]);
      }
      return;
    }
    if (filtered.length === 0) return;
    if (e.key === "ArrowDown") {
      e.preventDefault();
      setHighlight((h) => Math.min(h + 1, filtered.length - 1));
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      setHighlight((h) => Math.max(0, h - 1));
    }
  };

  const updateLine = (key, patch) => {
    setLines((prev) =>
      prev.map((line) => {
        if (line._key !== key) return line;
        const merged = { ...line, ...patch };
        if (
          merged.item_type === "part" &&
          merged.max_stock != null &&
          Number(merged.qty) > merged.max_stock
        ) {
          toast.warning(
            `Max available stock for ${merged.name} is ${merged.max_stock}`,
          );
          merged.qty = merged.max_stock;
        }
        return merged;
      }),
    );
  };

  const removeLine = (key) =>
    setLines((prev) => prev.filter((l) => l._key !== key));

  const totals = useMemo(() => {
    const same =
      (customer.customer_state || "").trim().toLowerCase() ===
      (shop?.state || "Jharkhand").trim().toLowerCase();

    let grossSubtotal = 0;
    let lineDiscountTotal = 0;
    const afterLineDiscList = lines.map((l) => {
      const qty = Math.max(0, Number(l.qty) || 0);
      const price = Math.max(0, Number(l.unit_price) || 0);
      const gross = +(qty * price).toFixed(2);
      const lineDisc = getLineDiscountAmount({ ...l, qty, unit_price: price });
      const afterLine = +Math.max(0, gross - lineDisc).toFixed(2);

      grossSubtotal = +(grossSubtotal + gross).toFixed(2);
      lineDiscountTotal = +(lineDiscountTotal + lineDisc).toFixed(2);
      return {
        ...l,
        qty,
        unit_price: price,
        gross,
        lineDiscount: lineDisc,
        afterLine,
      };
    });

    const netAfterLines = +Math.max(
      0,
      grossSubtotal - lineDiscountTotal,
    ).toFixed(2);

    let billDiscountTotal = 0;
    if (discount.type === "percent") {
      const pct = Math.min(Math.max(Number(discount.value) || 0, 0), 100);
      billDiscountTotal = +((netAfterLines * pct) / 100).toFixed(2);
    } else if (discount.type === "amount") {
      billDiscountTotal = +Math.min(
        Math.max(Number(discount.value) || 0, 0),
        netAfterLines,
      ).toFixed(2);
    }

    const totalDiscount = +(lineDiscountTotal + billDiscountTotal).toFixed(2);

    let subtotal = 0;
    let cgst = 0;
    let sgst = 0;
    let igst = 0;

    const computed = afterLineDiscList.map((l) => {
      const share =
        netAfterLines > 0 && billDiscountTotal > 0
          ? +(billDiscountTotal * (l.afterLine / netAfterLines)).toFixed(2)
          : 0;
      const taxable = +Math.max(0, l.afterLine - share).toFixed(2);
      const gst = Math.max(0, Number(l.gst_rate || 0));
      let c = 0;
      let s = 0;
      let i = 0;

      if (same) {
        c = +((taxable * (gst / 2)) / 100).toFixed(2);
        s = +((taxable * (gst / 2)) / 100).toFixed(2);
      } else {
        i = +((taxable * gst) / 100).toFixed(2);
      }

      subtotal = +(subtotal + taxable).toFixed(2);
      cgst = +(cgst + c).toFixed(2);
      sgst = +(sgst + s).toFixed(2);
      igst = +(igst + i).toFixed(2);

      return {
        ...l,
        taxable,
        cgst: c,
        sgst: s,
        igst: i,
        total: +(taxable + c + s + i).toFixed(2),
      };
    });

    const grand = +(subtotal + cgst + sgst + igst).toFixed(2);

    return {
      lines: computed,
      gross_subtotal: grossSubtotal,
      line_discount_total: lineDiscountTotal,
      bill_discount_total: billDiscountTotal,
      discount_total: totalDiscount,
      subtotal,
      cgst,
      sgst,
      igst,
      grand,
      same_state: same,
    };
  }, [
    lines,
    customer.customer_state,
    shop?.state,
    discount.type,
    discount.value,
  ]);

  const paidTotal =
    (Number(split.cash) || 0) +
    (Number(split.upi) || 0) +
    (Number(split.udhaar) || 0);
  const paymentDiff = +(totals.grand - paidTotal).toFixed(2);

  const applyJobCard = (jcId) => {
    const jc = jobCards.find((j) => j.id === jcId);
    if (!jc) {
      setCustomer((c) => ({ ...c, job_card_id: jcId }));
      return;
    }
    setCustomer((c) => ({
      ...c,
      job_card_id: jcId,
      customer_name: jc.customer_name || c.customer_name,
      customer_phone: jc.phone || c.customer_phone,
      vehicle_number: jc.vehicle_number || c.vehicle_number,
    }));
    if (Array.isArray(jc.draft_lines) && jc.draft_lines.length > 0) {
      setLines(
        jc.draft_lines.map((l) => {
          const matchedPart =
            l.item_id && l.item_type === "part"
              ? items.find((inv) => inv.id === l.item_id)
              : null;
          const freeStock = matchedPart ? getAvailableStock(matchedPart) : null;
          const existingDraftQty =
            l.item_id && l.item_type === "part" ? Number(l.qty) || 0 : 0;
          const maxAllowed =
            freeStock != null
              ? +(freeStock + existingDraftQty).toFixed(3)
              : null;
          return {
            ...l,
            _key: makeLineKey(),
            max_stock: maxAllowed,
          };
        }),
      );
      toast.info(`Loaded ${jc.draft_lines.length} saved items from Job Card`);
    }
  };

  const saveDraftToJobCard = async () => {
    if (!customer.job_card_id) {
      toast.error("Select a job card first");
      return;
    }
    setSavingDraft(true);
    try {
      const cleanLines = lines.map(({ _key, max_stock, ...rest }) => ({
        ...rest,
        qty: Number(rest.qty) || 1,
        unit_price: Number(rest.unit_price) || 0,
        discount_type: rest.discount_type || "",
        discount_value: rest.discount_type
          ? Number(rest.discount_value) || 0
          : 0,
        gst_rate: Number(rest.gst_rate) || 0,
      }));
      await api.put(`/jobcards/${customer.job_card_id}/draft-lines`, {
        lines: cleanLines,
      });
      toast.success("Draft parts saved and reserved on Job Card");
      await fetchBillingData();
    } catch (e) {
      const detail = e?.response?.data?.detail;
      toast.error(
        typeof detail === "string"
          ? detail
          : "Failed to save draft to Job Card",
      );
    } finally {
      setSavingDraft(false);
    }
  };

  const save = async () => {
    if (!customer.customer_name.trim() || lines.length === 0) {
      toast.error("Customer name and at least one line required");
      return;
    }
    if (lines.some((l) => !(l.name || "").trim())) {
      toast.error("Every line item must have a name");
      return;
    }
    if (lines.some((l) => (Number(l.qty) || 0) <= 0)) {
      toast.error("Each line must have a quantity greater than 0");
      return;
    }
    setSaving(true);
    try {
      const cleanLines = lines.map(({ _key, max_stock, ...rest }) => ({
        ...rest,
        name: (rest.name || "").trim(),
        qty: Number(rest.qty),
        unit_price: Number(rest.unit_price),
        discount_type: rest.discount_type || "",
        discount_value: rest.discount_type
          ? Number(rest.discount_value) || 0
          : 0,
        gst_rate: Number(rest.gst_rate),
      }));
      const payload = {
        ...customer,
        customer_name: customer.customer_name.trim(),
        job_card_id: customer.job_card_id || null,
        lines: cleanLines,
        cash_amount: Number(split.cash) || 0,
        upi_amount: Number(split.upi) || 0,
        udhaar_amount: Number(split.udhaar) || 0,
        discount_type: discount.type,
        discount_value: Number(discount.value) || 0,
      };
      const { data } = await api.post("/invoices", payload);
      toast.success(`Invoice ${data.invoice_no} saved`);
      await fetchBillingData();
      setSaved(data);
    } catch (e) {
      const detail = e?.response?.data?.detail;
      toast.error(
        typeof detail === "string" ? detail : "Failed to save invoice",
      );
    } finally {
      setSaving(false);
    }
  };

  const newInvoice = () => {
    setSaved(null);
    setLines([]);
    setSplit({ cash: 0, upi: 0, udhaar: 0 });
    setDiscount({ type: "", value: 0 });
    setCustomer({
      customer_name: "",
      customer_phone: "",
      customer_state: shop?.state || "Jharkhand",
      customer_gstin: "",
      vehicle_number: "",
      job_card_id: "",
    });
    fetchBillingData();
    searchRef.current?.focus();
  };

  if (saved)
    return <PrintPreview invoice={saved} shop={shop} onNew={newInvoice} />;

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <PageHeader
        eyebrow="Keyboard-First · Live GST"
        title="Billing Counter"
        actions={
          <div className="flex gap-2 flex-wrap">
            {customer.job_card_id && (
              <button
                type="button"
                onClick={saveDraftToJobCard}
                disabled={savingDraft}
                className="inline-flex items-center gap-1.5 border border-amber-700 text-amber-800 hover:bg-amber-50 px-3 py-2 text-xs font-bold uppercase tracking-wider rounded-sm disabled:opacity-60"
              >
                <BookmarkCheck className="w-3.5 h-3.5" />
                {savingDraft ? "Saving Draft…" : "Save Draft to Job Card"}
              </button>
            )}
            <button
              type="button"
              onClick={newInvoice}
              className="border border-slate-900 text-slate-900 px-3 py-2 text-xs font-bold uppercase tracking-wider rounded-sm hover:bg-slate-100"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || lines.length === 0}
              data-testid="save-invoice-btn"
              className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 text-xs font-bold uppercase tracking-wider rounded-sm transition-colors disabled:opacity-60"
            >
              {saving ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              Save & Print
            </button>
          </div>
        }
      />

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 space-y-4">
          <div className="bg-white border border-slate-300 rounded-sm p-3 relative">
            <div className="flex items-center gap-3">
              <Search className="w-4 h-4 text-slate-500 shrink-0" />
              <input
                ref={searchRef}
                autoFocus
                data-testid="bill-search"
                value={q}
                onChange={(e) => {
                  setQ(e.target.value);
                  setHighlight(0);
                }}
                onKeyDown={onSearchKey}
                placeholder="Scan barcode or search part / labor…  (Enter to add)"
                className="flex-1 bg-transparent focus:outline-none font-mono-tab tracking-wide text-slate-900 min-w-0"
              />
              <span className="hidden md:inline text-[10px] font-mono-tab uppercase text-slate-500 shrink-0">
                ↵ Enter · ↑↓ Nav
              </span>
            </div>
            {filtered.length > 0 && (
              <div className="mt-2 border-t border-slate-200 divide-y divide-slate-100">
                {filtered.map((it, i) => {
                  const avail = getAvailableStock(it);
                  const res = Number(it.reserved_qty ?? 0) || 0;
                  return (
                    <button
                      type="button"
                      key={it.id}
                      onClick={() => addLine(it)}
                      className={`w-full text-left px-2 py-2 text-sm flex items-center justify-between gap-2 ${
                        i === highlight ? "bg-slate-100" : "hover:bg-slate-50"
                      }`}
                    >
                      <div className="min-w-0">
                        <div className="font-semibold text-slate-900 truncate">
                          {it.name}
                        </div>
                        <div className="text-[11px] text-slate-500 font-mono-tab">
                          {it.item_type === "labor"
                            ? "LABOR"
                            : `AVAIL ${avail} (STOCK ${it.stock ?? 0}${res > 0 ? `, RES ${res}` : ""})`}
                          {" · HSN "}
                          {it.hsn_sac || "—"} · GST {it.gst_rate}%
                        </div>
                      </div>
                      <div className="font-mono-tab font-bold shrink-0">
                        {formatINR(it.unit_price)}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => addCustomLine("part")}
              className="border border-slate-900 text-slate-900 px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm hover:bg-slate-100"
            >
              + Custom Part
            </button>
            <button
              type="button"
              onClick={() => addCustomLine("labor")}
              className="border border-blue-700 text-blue-700 px-3 py-1.5 text-xs font-bold uppercase tracking-wider rounded-sm hover:bg-blue-50"
            >
              + Custom Labor
            </button>
          </div>

          <div className="bg-white border border-slate-300 rounded-sm">
            <div className="px-3 sm:px-4 py-2 border-b border-slate-300 flex items-center justify-between">
              <div className="text-xs font-bold uppercase tracking-widest text-slate-900">
                Invoice Lines
              </div>
              <div className="text-[11px] text-slate-500 font-mono-tab">
                {totals.same_state ? "CGST + SGST" : "IGST"} applied
              </div>
            </div>
            <div className="overflow-auto max-h-[460px]">
              <table className="sharp text-sm" data-testid="bill-lines">
                <thead>
                  <tr>
                    <th>Item</th>
                    <th className="text-right">Qty</th>
                    <th className="text-right">Price</th>
                    <th className="text-right">Disc.</th>
                    <th className="text-right hidden sm:table-cell">GST</th>
                    <th className="text-right hidden sm:table-cell">Tax</th>
                    <th className="text-right">Total</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {totals.lines.map((l) => {
                    const isManual = !l.item_id;
                    return (
                      <tr key={l._key}>
                        <td>
                          {isManual ? (
                            <div className="space-y-1">
                              <input
                                type="text"
                                required
                                placeholder="Enter custom item / service name…"
                                value={l.name}
                                onChange={(e) =>
                                  updateLine(l._key, { name: e.target.value })
                                }
                                className="w-full border border-slate-300 rounded-sm px-2 py-1 text-xs font-semibold"
                              />
                              <div className="flex gap-1.5">
                                <select
                                  value={l.item_type}
                                  onChange={(e) =>
                                    updateLine(l._key, {
                                      item_type: e.target.value,
                                    })
                                  }
                                  className="border border-slate-300 rounded-sm px-1.5 py-0.5 text-[10px] uppercase font-mono-tab"
                                >
                                  <option value="part">Part</option>
                                  <option value="labor">Labor</option>
                                </select>
                                <input
                                  type="text"
                                  placeholder="HSN/SAC"
                                  value={l.hsn_sac}
                                  onChange={(e) =>
                                    updateLine(l._key, {
                                      hsn_sac: e.target.value,
                                    })
                                  }
                                  className="w-24 border border-slate-300 rounded-sm px-1.5 py-0.5 text-[10px] font-mono-tab"
                                />
                              </div>
                            </div>
                          ) : (
                            <div>
                              <div className="font-semibold text-slate-900">
                                {l.name}
                                <span className="ml-2 text-[10px] uppercase text-slate-500">
                                  {l.item_type}
                                </span>
                              </div>
                              <div className="text-[10px] font-mono-tab text-slate-500 uppercase">
                                HSN {l.hsn_sac || "—"} · GST {l.gst_rate}% · Tax{" "}
                                {formatINR(l.cgst + l.sgst + l.igst)}
                              </div>
                            </div>
                          )}
                        </td>

                        <td className="text-right">
                          <input
                            type="number"
                            min="0.5"
                            step="0.5"
                            value={l.qty}
                            onChange={(e) =>
                              updateLine(l._key, {
                                qty: Math.max(0, Number(e.target.value) || 0),
                              })
                            }
                            className="w-16 text-right border border-slate-300 rounded-sm px-1.5 py-1 font-mono-tab text-xs"
                          />
                        </td>

                        <td className="text-right">
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            value={l.unit_price}
                            onChange={(e) =>
                              updateLine(l._key, {
                                unit_price: Math.max(
                                  0,
                                  Number(e.target.value) || 0,
                                ),
                              })
                            }
                            className="w-24 text-right border border-slate-300 rounded-sm px-1.5 py-1 font-mono-tab text-xs"
                          />
                        </td>

                        <td className="text-right">
                          <div className="inline-flex items-center border border-slate-300 rounded-sm overflow-hidden">
                            <select
                              value={l.discount_type || ""}
                              onChange={(e) =>
                                updateLine(l._key, {
                                  discount_type: e.target.value,
                                  discount_value: e.target.value
                                    ? l.discount_value
                                    : 0,
                                })
                              }
                              className="bg-slate-50 px-1 py-1 text-[10px] font-mono-tab border-r border-slate-300"
                            >
                              <option value="">None</option>
                              <option value="pct">%</option>
                              <option value="flat">₹</option>
                            </select>
                            {l.discount_type && (
                              <input
                                type="number"
                                min="0"
                                step="0.01"
                                value={l.discount_value}
                                onChange={(e) =>
                                  updateLine(l._key, {
                                    discount_value: Math.max(
                                      0,
                                      Number(e.target.value) || 0,
                                    ),
                                  })
                                }
                                className="w-14 px-1.5 py-1 text-right font-mono-tab text-xs"
                              />
                            )}
                          </div>
                          {l.lineDiscount > 0 && (
                            <div className="text-[10px] font-mono-tab text-emerald-700 mt-0.5">
                              −{formatINR(l.lineDiscount)}
                            </div>
                          )}
                        </td>

                        <td className="text-right font-mono-tab hidden sm:table-cell">
                          <select
                            value={l.gst_rate}
                            onChange={(e) =>
                              updateLine(l._key, {
                                gst_rate: Number(e.target.value),
                              })
                            }
                            className="border border-slate-300 rounded-sm px-1 py-1 text-xs font-mono-tab"
                          >
                            {[0, 5, 12, 18, 28].map((r) => (
                              <option key={r} value={r}>
                                {r}%
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="text-right font-mono-tab text-slate-700 hidden sm:table-cell">
                          {formatINR(l.cgst + l.sgst + l.igst)}
                        </td>

                        <td className="text-right font-mono-tab font-bold text-slate-900">
                          {formatINR(l.total)}
                        </td>

                        <td className="text-right">
                          <button
                            type="button"
                            onClick={() => removeLine(l._key)}
                            className="text-slate-400 hover:text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {lines.length === 0 && (
                    <tr>
                      <td
                        colSpan="8"
                        className="text-center py-10 text-slate-500 font-mono-tab uppercase text-xs"
                      >
                        Scan, search, or add a custom item to begin
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>

        <div className="space-y-4">
          <div className="bg-white border border-slate-300 rounded-sm p-4">
            <div className="text-xs font-bold uppercase tracking-widest text-slate-900 mb-3">
              Customer
            </div>
            <div className="grid grid-cols-2 gap-3">
              <F label="Job Card" span="col-span-2">
                <select
                  className="input"
                  value={customer.job_card_id}
                  onChange={(e) => applyJobCard(e.target.value)}
                >
                  <option value="">— None —</option>
                  {jobCards.map((jc) => (
                    <option key={jc.id} value={jc.id}>
                      {jc.vehicle_number} · {jc.customer_name}
                    </option>
                  ))}
                </select>
              </F>
              <F label="Customer Name" span="col-span-2">
                <input
                  data-testid="bill-customer-name"
                  className="input"
                  value={customer.customer_name}
                  onChange={(e) =>
                    setCustomer({ ...customer, customer_name: e.target.value })
                  }
                />
              </F>
              <F label="Phone">
                <input
                  className="input font-mono-tab"
                  value={customer.customer_phone}
                  onChange={(e) =>
                    setCustomer({ ...customer, customer_phone: e.target.value })
                  }
                />
              </F>
              <F label="Vehicle">
                <input
                  className="input font-mono-tab uppercase"
                  value={customer.vehicle_number}
                  onChange={(e) =>
                    setCustomer({
                      ...customer,
                      vehicle_number: e.target.value.toUpperCase(),
                    })
                  }
                />
              </F>
              <F label="State">
                <input
                  className="input"
                  value={customer.customer_state}
                  onChange={(e) =>
                    setCustomer({ ...customer, customer_state: e.target.value })
                  }
                />
              </F>
              <F label="GSTIN">
                <input
                  className="input font-mono-tab"
                  value={customer.customer_gstin}
                  onChange={(e) =>
                    setCustomer({ ...customer, customer_gstin: e.target.value })
                  }
                />
              </F>
            </div>
          </div>

          <div className="bg-white border border-slate-300 rounded-sm p-4">
            <div className="text-xs font-bold uppercase tracking-widest text-slate-900 mb-3 flex items-center gap-2">
              <Percent className="w-3.5 h-3.5" /> Bill Discount
            </div>
            <div
              className="flex border border-slate-300 rounded-sm overflow-hidden mb-2"
              data-testid="bill-discount-toggle"
            >
              {[
                ["", "None"],
                ["amount", "₹ Amount"],
                ["percent", "% Percent"],
              ].map(([k, label]) => (
                <button
                  type="button"
                  key={k || "none"}
                  onClick={() => setDiscount({ type: k, value: 0 })}
                  data-testid={`bill-disc-${k || "none"}`}
                  className={`flex-1 py-1.5 text-[11px] font-bold uppercase tracking-wider transition-colors ${
                    discount.type === k
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-700 hover:bg-slate-50"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            {discount.type && (
              <div className="flex items-center gap-2">
                <input
                  data-testid="bill-discount-value"
                  type="number"
                  step="0.01"
                  min="0"
                  value={discount.value}
                  onChange={(e) =>
                    setDiscount({ ...discount, value: Number(e.target.value) })
                  }
                  className="flex-1 border border-slate-300 rounded-sm px-3 py-2 font-mono-tab focus:outline-none focus:border-slate-900"
                  placeholder={discount.type === "percent" ? "10" : "50.00"}
                />
                <span className="font-mono-tab font-bold text-slate-500">
                  {discount.type === "percent" ? "%" : "₹"}
                </span>
              </div>
            )}
            {totals.discount_total > 0 && (
              <div
                className="mt-2 text-[11px] font-mono-tab uppercase tracking-widest text-emerald-700"
                data-testid="bill-discount-savings"
              >
                You save {formatINR(totals.discount_total)}
              </div>
            )}
          </div>

          <div className="bg-white border border-slate-300 rounded-sm p-4">
            <div className="text-xs font-bold uppercase tracking-widest text-slate-900 mb-3">
              GST Breakdown
            </div>
            {totals.discount_total > 0 && (
              <>
                <Row label="Gross" value={formatINR(totals.gross_subtotal)} />
                <Row
                  label="Total Discount"
                  value={`− ${formatINR(totals.discount_total)}`}
                  tone="red"
                />
              </>
            )}
            <Row
              label="Subtotal (Taxable)"
              value={formatINR(totals.subtotal)}
            />
            {totals.same_state ? (
              <>
                <Row label="CGST" value={formatINR(totals.cgst)} />
                <Row label="SGST" value={formatINR(totals.sgst)} />
              </>
            ) : (
              <Row label="IGST" value={formatINR(totals.igst)} />
            )}
            <div className="border-t border-slate-300 my-2" />
            <div className="flex justify-between items-center">
              <div className="text-xs font-bold uppercase tracking-widest text-slate-900">
                Grand Total
              </div>
              <div
                className="font-display font-black text-xl sm:text-2xl text-slate-900"
                data-testid="bill-grand-total"
              >
                {formatINR(totals.grand)}
              </div>
            </div>
          </div>

          <div className="bg-white border border-slate-300 rounded-sm p-4">
            <div className="text-xs font-bold uppercase tracking-widest text-slate-900 mb-3">
              Split Payment
            </div>
            <div className="grid grid-cols-3 gap-2">
              {[
                ["cash", "Cash"],
                ["upi", "UPI"],
                ["udhaar", "Udhaar"],
              ].map(([k, label]) => (
                <F key={k} label={label}>
                  <input
                    data-testid={`bill-split-${k}`}
                    type="number"
                    min="0"
                    step="0.01"
                    className="input font-mono-tab"
                    value={split[k]}
                    onChange={(e) =>
                      setSplit({
                        ...split,
                        [k]: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                  />
                </F>
              ))}
            </div>
            <button
              type="button"
              onClick={() =>
                setSplit({ cash: totals.grand, upi: 0, udhaar: 0 })
              }
              className="mt-3 text-[11px] font-bold uppercase tracking-widest border border-slate-900 rounded-sm px-2 py-1 hover:bg-slate-100"
            >
              Full Cash
            </button>
            <div
              className={`mt-3 text-xs font-mono-tab ${
                Math.abs(paymentDiff) < 0.01
                  ? "text-emerald-700"
                  : paymentDiff > 0
                    ? "text-amber-700"
                    : "text-red-700"
              }`}
            >
              {Math.abs(paymentDiff) < 0.01
                ? "PAYMENT MATCHES GRAND TOTAL"
                : paymentDiff > 0
                  ? `DUE ${formatINR(paymentDiff)}`
                  : `OVER-PAID ${formatINR(-paymentDiff)}`}
            </div>
          </div>
        </div>
      </div>
      <style>{`.input{width:100%;border:1px solid #cbd5e1;border-radius:2px;background:white;padding:6px 8px;color:#0f172a;outline:none;font-size:13px}.input:focus{border-color:#0f172a;box-shadow:0 0 0 1px #0f172a}`}</style>
    </div>
  );
}

const F = ({ label, span = "", children }) => (
  <label className={`block ${span}`}>
    <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-700 mb-1">
      {label}
    </span>
    {children}
  </label>
);

const Row = ({ label, value, tone = "slate" }) => (
  <div className="flex justify-between text-sm py-1">
    <span className="text-slate-600 font-mono-tab uppercase text-xs tracking-widest">
      {label}
    </span>
    <span
      className={`font-mono-tab font-bold ${
        tone === "red" ? "text-red-700" : "text-slate-900"
      }`}
    >
      {value}
    </span>
  </div>
);

function PrintPreview({ invoice, shop, onNew }) {
  useEffect(() => {
    const t = setTimeout(() => window.print(), 300);
    return () => clearTimeout(t);
  }, []);
  return (
    <div className="p-4 sm:p-6 md:p-8">
      <div className="no-print flex flex-col sm:flex-row sm:items-center justify-between mb-4 gap-3">
        <div>
          <div className="text-[11px] font-mono-tab uppercase tracking-widest text-slate-500">
            Invoice Saved
          </div>
          <h1 className="font-display font-black text-2xl sm:text-3xl text-slate-900 uppercase tracking-tight">
            {invoice.invoice_no}
          </h1>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-sm"
          >
            <Printer className="w-3.5 h-3.5" /> Print (80mm)
          </button>
          <button
            type="button"
            onClick={onNew}
            className="border border-slate-900 text-slate-900 px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-sm hover:bg-slate-100"
          >
            New Invoice
          </button>
        </div>
      </div>

      <div className="print-area flex justify-center">
        <div className="thermal-receipt">
          <div style={{ textAlign: "center" }}>
            {shop?.logo_base64 && (
              <img
                src={shop.logo_base64}
                alt=""
                style={{
                  maxHeight: 48,
                  maxWidth: 120,
                  display: "block",
                  margin: "0 auto 4px",
                }}
              />
            )}
            <div
              style={{
                fontWeight: 800,
                fontSize: 13,
                textTransform: "uppercase",
              }}
            >
              {shop?.name}
            </div>
            {shop?.tagline && (
              <div style={{ fontSize: 10 }}>{shop.tagline}</div>
            )}
            <div>{shop?.address}</div>
            <div>Ph: {shop?.phone}</div>
            <div>GSTIN: {shop?.gstin}</div>
          </div>
          <hr />
          <div>
            <div>Invoice: {invoice.invoice_no}</div>
            <div>
              Date: {new Date(invoice.created_at).toLocaleString("en-IN")}
            </div>
            {invoice.vehicle_number && (
              <div>Vehicle: {invoice.vehicle_number}</div>
            )}
            <div>Customer: {invoice.customer_name}</div>
            {invoice.customer_phone && <div>Ph: {invoice.customer_phone}</div>}
            {invoice.customer_gstin && (
              <div>GSTIN: {invoice.customer_gstin}</div>
            )}
          </div>
          <hr />
          <div style={{ display: "flex", fontWeight: 700 }}>
            <div style={{ flex: 3 }}>ITEM</div>
            <div style={{ flex: 1, textAlign: "right" }}>QTY</div>
            <div style={{ flex: 1.2, textAlign: "right" }}>AMT</div>
          </div>
          <hr />
          {invoice.lines.map((l, i) => (
            <div key={l.item_id ? `${l.item_id}-${i}` : i}>
              <div style={{ display: "flex" }}>
                <div style={{ flex: 3 }}>{l.name}</div>
                <div style={{ flex: 1, textAlign: "right" }}>{l.qty}</div>
                <div style={{ flex: 1.2, textAlign: "right" }}>
                  {Number(l.taxable || 0).toFixed(2)}
                </div>
              </div>
              <div style={{ fontSize: 10, color: "#475569" }}>
                HSN {l.hsn_sac || "-"} · GST {l.gst_rate}% ·{" "}
                {l.igst > 0
                  ? `IGST ${Number(l.igst || 0).toFixed(2)}`
                  : `C/S ${Number(l.cgst || 0).toFixed(2)}/${Number(l.sgst || 0).toFixed(2)}`}
              </div>
            </div>
          ))}
          <hr />
          {invoice.discount_total > 0 && (
            <>
              <Line
                l="Gross"
                v={
                  invoice.gross_subtotal ||
                  invoice.subtotal + invoice.discount_total
                }
              />
              <Line
                l={`Discount${
                  invoice.discount_type === "percent"
                    ? ` (${invoice.discount_value}%)`
                    : ""
                }`}
                v={-invoice.discount_total}
              />
            </>
          )}
          <Line l="Subtotal" v={invoice.subtotal} />
          {invoice.cgst_total > 0 && <Line l="CGST" v={invoice.cgst_total} />}
          {invoice.sgst_total > 0 && <Line l="SGST" v={invoice.sgst_total} />}
          {invoice.igst_total > 0 && <Line l="IGST" v={invoice.igst_total} />}
          <hr />
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontWeight: 800,
              fontSize: 13,
            }}
          >
            <span>GRAND TOTAL</span>
            <span>₹ {Number(invoice.grand_total || 0).toFixed(2)}</span>
          </div>
          <hr />
          {invoice.cash_amount > 0 && <Line l="Cash" v={invoice.cash_amount} />}
          {invoice.upi_amount > 0 && <Line l="UPI" v={invoice.upi_amount} />}
          {invoice.udhaar_amount > 0 && (
            <Line l="Udhaar" v={invoice.udhaar_amount} />
          )}
          <hr />
          <div style={{ textAlign: "center", marginTop: 6 }}>
            Thank you! Ride Safe.
          </div>
        </div>
      </div>
    </div>
  );
}

const Line = ({ l, v }) => (
  <div style={{ display: "flex", justifyContent: "space-between" }}>
    <span>{l}</span>
    <span>₹ {Number(v || 0).toFixed(2)}</span>
  </div>
);
