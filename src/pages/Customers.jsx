import { useEffect, useState } from "react";
import { api, formatINR } from "@/lib/api";
import { useShop } from "@/context/ShopContext";
import { PageHeader, Plate } from "@/components/app/ui";
import {
  Users,
  MessageCircle,
  X,
  Search,
  Wallet,
  Printer,
  RotateCcw,
} from "lucide-react";
import ReturnItemsModal from "@/components/app/ReturnItemsModal";
import { toast } from "sonner";

export default function Customers() {
  const { shop } = useShop();
  const [customers, setCustomers] = useState([]);
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState(null);
  const [ledger, setLedger] = useState(null);
  const [payAmount, setPayAmount] = useState("");
  const [payMode, setPayMode] = useState("cash");
  const [settling, setSettling] = useState(false);
  const [viewInvoice, setViewInvoice] = useState(null);
  const [returnInvoice, setReturnInvoice] = useState(null);

  const load = async () => {
    try {
      const { data } = await api.get("/customers");
      return data || [];
    } catch {
      toast.error("Failed to load customers");
      return [];
    }
  };

  useEffect(() => {
    load().then(setCustomers);
  }, []);

  const loadLedger = async (phone) => {
    if (!phone) {
      setLedger(null);
      return;
    }
    try {
      const { data } = await api.get(
        `/customers/${encodeURIComponent(phone)}/ledger`,
      );
      setLedger(data);
    } catch {
      toast.error("Failed to load customer ledger");
    }
  };

  const open = async (c) => {
    setSelected(c);
    setPayAmount("");
    await loadLedger(c.phone);
  };

  const settleUdhaar = async (e) => {
    e.preventDefault();
    if (!selected?.phone) {
      toast.error("Customer phone is required to record payment");
      return;
    }
    const amt = Number(payAmount) || 0;
    if (amt <= 0) {
      toast.error("Enter a valid payment amount greater than 0");
      return;
    }
    if (amt > Number(selected.total_udhaar || 0) + 0.01) {
      toast.error("Payment exceeds pending udhaar");
      return;
    }
    setSettling(true);
    try {
      await api.post(
        `/customers/${encodeURIComponent(selected.phone)}/settle`,
        {
          amount: amt,
          mode: payMode,
        },
      );
      toast.success(`Recorded ${formatINR(amt)} udhaar payment`);
      setPayAmount("");
      const refreshedList = await load();
      setCustomers(refreshedList);
      const updatedCust = refreshedList.find(
        (item) => item.phone === selected.phone,
      );
      if (updatedCust) {
        setSelected(updatedCust);
      }
      await loadLedger(selected.phone);
    } catch (err) {
      const detail = err?.response?.data?.detail;
      toast.error(
        typeof detail === "string" ? detail : "Failed to settle udhaar",
      );
    } finally {
      setSettling(false);
    }
  };

  const remind = (c) => {
    const shopLabel = shop?.name || "Workshop";
    const msg = `Namaste ${c.name || "Customer"},%0AApka ${encodeURIComponent(
      shopLabel,
    )} ka udhaar ${formatINR(c.total_udhaar)} pending hai. Please clear soon. Dhanyavaad!`;
    const phone = (c.phone || "").replace(/\D/g, "");
    if (!phone) return toast.error("No phone number");
    window.open(`https://wa.me/91${phone}?text=${msg}`, "_blank");
  };

  const filtered = customers.filter((c) => {
    if (!q) return true;
    const s = q.toLowerCase();
    return (
      (c.name || "").toLowerCase().includes(s) ||
      (c.phone || "").includes(q) ||
      (c.vehicle_numbers || []).some((v) => v.toLowerCase().includes(s))
    );
  });

  const totalUdhaar = customers.reduce(
    (s, c) => s + Number(c.total_udhaar || 0),
    0,
  );

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <PageHeader
        eyebrow={`${customers.length} customers · ${formatINR(totalUdhaar)} pending udhaar`}
        title="Customer Ledger"
        actions={null}
      />

      <div className="bg-white border border-slate-300 rounded-sm p-3 mb-4 flex items-center gap-3">
        <Search className="w-4 h-4 text-slate-500 shrink-0" />
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          data-testid="cust-search"
          placeholder="Search by name, phone, or plate…"
          className="flex-1 bg-transparent focus:outline-none font-mono-tab tracking-wide text-slate-900 min-w-0"
        />
        {q && (
          <button
            type="button"
            onClick={() => setQ("")}
            className="text-slate-500 hover:text-slate-900 shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white border border-slate-300 rounded-sm overflow-hidden">
          <div className="overflow-auto">
            <table className="sharp text-sm" data-testid="customers-table">
              <thead>
                <tr>
                  <th>Customer</th>
                  <th className="hidden sm:table-cell">Phone</th>
                  <th>Vehicles</th>
                  <th className="text-right">Visits</th>
                  <th className="text-right">Billed</th>
                  <th className="text-right">Udhaar</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((c, idx) => (
                  <tr
                    key={`${c.phone}-${idx}`}
                    className={`cursor-pointer ${
                      selected?.phone === c.phone ? "bg-slate-100" : ""
                    }`}
                    onClick={() => open(c)}
                    data-testid={`cust-row-${idx}`}
                  >
                    <td className="font-semibold text-slate-900">
                      {c.name || "—"}
                      <span className="block text-[10px] text-slate-500 sm:hidden font-mono-tab">
                        {c.phone || "—"}
                      </span>
                    </td>
                    <td className="font-mono-tab hidden sm:table-cell">
                      {c.phone || "—"}
                    </td>
                    <td>
                      <div className="flex flex-wrap gap-1">
                        {(c.vehicle_numbers || []).slice(0, 2).map((v) => (
                          <Plate key={v}>{v}</Plate>
                        ))}
                        {(c.vehicle_numbers || []).length > 2 && (
                          <span className="text-[10px] text-slate-500">
                            +{c.vehicle_numbers.length - 2}
                          </span>
                        )}
                        {(c.vehicle_numbers || []).length === 0 && (
                          <span className="text-slate-400">—</span>
                        )}
                      </div>
                    </td>
                    <td className="text-right font-mono-tab">
                      {c.invoice_count}
                    </td>
                    <td className="text-right font-mono-tab font-bold">
                      {formatINR(c.total_billed)}
                    </td>
                    <td
                      className={`text-right font-mono-tab font-bold ${
                        c.total_udhaar > 0 ? "text-red-700" : "text-slate-500"
                      }`}
                    >
                      {formatINR(c.total_udhaar)}
                    </td>
                    <td>
                      {c.total_udhaar > 0 && c.phone && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            remind(c);
                          }}
                          data-testid={`cust-remind-${idx}`}
                          className="inline-flex items-center gap-1 text-[11px] border border-green-600 text-green-700 hover:bg-green-50 rounded-sm px-2 py-1 font-bold uppercase tracking-wider"
                        >
                          <MessageCircle className="w-3 h-3" />{" "}
                          <span className="hidden sm:inline">Remind</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
                {filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan="7"
                      className="text-center py-10 text-slate-500"
                    >
                      <Users className="w-6 h-6 mx-auto mb-2 text-slate-400" />
                      No customers found.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <div className="bg-white border border-slate-300 rounded-sm">
          <div className="px-4 py-3 border-b border-slate-300 flex items-center justify-between">
            <div className="font-display font-bold uppercase text-slate-900 tracking-tight text-sm">
              Ledger
            </div>
            {selected && (
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setLedger(null);
                }}
                className="text-slate-400 hover:text-slate-900"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>
          {!selected && (
            <div className="p-6 text-slate-500 text-sm">
              Select a customer to view invoices & job history.
            </div>
          )}
          {selected && (
            <div className="p-4">
              <div className="text-xs uppercase tracking-widest text-slate-500 font-mono-tab">
                {selected.phone || "Walk-in (no phone)"}
              </div>
              <div className="font-display font-black text-lg sm:text-xl text-slate-900 uppercase">
                {selected.name || "—"}
              </div>
              <div className="grid grid-cols-2 gap-2 mt-3 mb-3">
                <StatBox
                  label="Billed"
                  value={formatINR(selected.total_billed)}
                />
                <StatBox
                  label="Udhaar"
                  value={formatINR(selected.total_udhaar)}
                  tone={selected.total_udhaar > 0 ? "red" : "slate"}
                />
              </div>

              {selected.total_udhaar > 0 && selected.phone && (
                <form
                  onSubmit={settleUdhaar}
                  className="border border-slate-200 bg-slate-50 rounded-sm p-3 mb-4 space-y-2"
                >
                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-700 flex items-center gap-1">
                    <Wallet className="w-3 h-3" /> Receive Udhaar Payment
                  </div>
                  <div className="flex gap-2">
                    <input
                      type="number"
                      step="0.01"
                      min="0.01"
                      max={selected.total_udhaar}
                      value={payAmount}
                      onChange={(e) => setPayAmount(e.target.value)}
                      placeholder="Amount (₹)"
                      className="flex-1 border border-slate-300 bg-white rounded-sm px-2 py-1.5 text-xs font-mono-tab"
                    />
                    <select
                      value={payMode}
                      onChange={(e) => setPayMode(e.target.value)}
                      className="border border-slate-300 bg-white rounded-sm px-2 py-1.5 text-xs font-mono-tab"
                    >
                      <option value="cash">Cash</option>
                      <option value="upi">UPI</option>
                    </select>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setPayAmount(String(selected.total_udhaar))
                      }
                      className="text-[10px] font-bold uppercase tracking-wider underline text-slate-600 hover:text-slate-900"
                    >
                      Fill Full ({formatINR(selected.total_udhaar)})
                    </button>
                    <button
                      type="submit"
                      disabled={settling}
                      className="bg-blue-600 hover:bg-blue-700 text-white px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider rounded-sm disabled:opacity-60"
                    >
                      {settling ? "Saving…" : "Record Payment"}
                    </button>
                  </div>
                </form>
              )}

              {ledger && (
                <>
                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-700 mt-4 mb-2">
                    Invoices
                  </div>
                  <div className="space-y-1 max-h-56 overflow-auto">
                    {(ledger.invoices || []).map((inv) => (
                      <div
                        key={inv.id}
                        className="border border-slate-200 rounded-sm p-2 text-xs hover:bg-slate-50"
                      >
                        <div className="flex justify-between items-center">
                          <span className="font-mono-tab font-bold">
                            {inv.invoice_no}
                          </span>
                          <span className="font-mono-tab font-bold">
                            {formatINR(inv.grand_total)}
                          </span>
                        </div>
                        <div className="flex justify-between items-center gap-2 mt-1">
                          <div className="text-[10px] text-slate-500 font-mono-tab">
                            {(inv.created_at || "").slice(0, 10)} ·{" "}
                            {inv.vehicle_number || "—"}
                            {inv.udhaar_amount > 0 && (
                              <span className="text-red-700 ml-2">
                                Udhaar {formatINR(inv.udhaar_amount)}
                              </span>
                            )}
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => setViewInvoice(inv)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-blue-700 hover:underline"
                            >
                              <Printer className="w-3 h-3" /> View / Reprint
                            </button>
                            <button
                              type="button"
                              onClick={() => setReturnInvoice(inv)}
                              className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-800 hover:underline"
                            >
                              <RotateCcw className="w-3 h-3" /> Return
                            </button>
                          </div>
                        </div>
                      </div>
                    ))}
                    {(ledger.invoices || []).length === 0 && (
                      <div className="text-xs text-slate-500">
                        No invoices yet.
                      </div>
                    )}
                  </div>

                  <div className="text-[10px] font-bold uppercase tracking-widest text-slate-700 mt-4 mb-2">
                    Job Cards
                  </div>
                  <div className="space-y-1 max-h-40 overflow-auto">
                    {(ledger.job_cards || []).map((jc) => (
                      <div
                        key={jc.id}
                        className="border border-slate-200 rounded-sm p-2 text-xs"
                      >
                        <div className="flex justify-between items-center">
                          <Plate>{jc.vehicle_number}</Plate>
                          <span className="text-[10px] uppercase tracking-widest text-slate-500">
                            {(jc.status || "").replace("_", " ")}
                          </span>
                        </div>
                        <div className="text-[10px] text-slate-500 mt-1">
                          {jc.model_name}
                        </div>
                      </div>
                    ))}
                    {(ledger.job_cards || []).length === 0 && (
                      <div className="text-xs text-slate-500">
                        No job cards.
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          )}
        </div>
      </div>

      {returnInvoice && (
        <ReturnItemsModal
          invoice={returnInvoice}
          onClose={() => setReturnInvoice(null)}
          onReturned={async () => {
            const refreshedList = await load();
            setCustomers(refreshedList);
            const phone = selected?.phone || returnInvoice.customer_phone;
            if (phone) {
              const updatedCust = refreshedList.find(
                (item) => item.phone === phone,
              );
              if (updatedCust) {
                setSelected(updatedCust);
              }
              await loadLedger(phone);
            }
          }}
        />
      )}

      {viewInvoice && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white border border-slate-900 rounded-sm max-w-md w-full max-h-[90vh] overflow-auto p-4">
            <div className="no-print flex justify-between items-center mb-3 pb-2 border-b">
              <span className="font-display font-bold uppercase text-sm">
                Invoice {viewInvoice.invoice_no}
              </span>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="bg-blue-600 text-white px-3 py-1 text-xs font-bold uppercase rounded-sm"
                >
                  Print
                </button>
                <button
                  type="button"
                  onClick={() => setViewInvoice(null)}
                  className="border border-slate-300 px-2.5 py-1 text-xs font-bold uppercase rounded-sm"
                >
                  Close
                </button>
              </div>
            </div>
            <div className="print-area">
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
                  <div>Invoice: {viewInvoice.invoice_no}</div>
                  <div>
                    Date:{" "}
                    {viewInvoice.created_at
                      ? new Date(viewInvoice.created_at).toLocaleString("en-IN")
                      : "—"}
                  </div>
                  {viewInvoice.vehicle_number && (
                    <div>Vehicle: {viewInvoice.vehicle_number}</div>
                  )}
                  <div>Customer: {viewInvoice.customer_name}</div>
                  {viewInvoice.customer_phone && (
                    <div>Ph: {viewInvoice.customer_phone}</div>
                  )}
                  {viewInvoice.customer_gstin && (
                    <div>GSTIN: {viewInvoice.customer_gstin}</div>
                  )}
                </div>
                <hr />
                <div style={{ display: "flex", fontWeight: 700 }}>
                  <div style={{ flex: 3 }}>ITEM</div>
                  <div style={{ flex: 1, textAlign: "right" }}>QTY</div>
                  <div style={{ flex: 1.2, textAlign: "right" }}>AMT</div>
                </div>
                <hr />
                {(viewInvoice.lines || []).map((l, i) => (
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
                      {Number(l.igst || 0) > 0
                        ? `IGST ${Number(l.igst || 0).toFixed(2)}`
                        : `C/S ${Number(l.cgst || 0).toFixed(2)}/${Number(l.sgst || 0).toFixed(2)}`}
                    </div>
                  </div>
                ))}
                <hr />
                {Number(viewInvoice.discount_total || 0) > 0 && (
                  <>
                    <Line
                      l="Gross"
                      v={
                        Number(viewInvoice.gross_subtotal || 0) ||
                        Number(viewInvoice.subtotal || 0) +
                          Number(viewInvoice.discount_total || 0)
                      }
                    />
                    <Line
                      l={`Discount${
                        viewInvoice.discount_type === "percent" ||
                        viewInvoice.discount_type === "pct"
                          ? ` (${viewInvoice.discount_value}%)`
                          : ""
                      }`}
                      v={-Number(viewInvoice.discount_total || 0)}
                    />
                  </>
                )}
                <Line l="Subtotal" v={viewInvoice.subtotal} />
                {Number(viewInvoice.cgst_total || 0) > 0 && (
                  <Line l="CGST" v={viewInvoice.cgst_total} />
                )}
                {Number(viewInvoice.sgst_total || 0) > 0 && (
                  <Line l="SGST" v={viewInvoice.sgst_total} />
                )}
                {Number(viewInvoice.igst_total || 0) > 0 && (
                  <Line l="IGST" v={viewInvoice.igst_total} />
                )}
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
                  <span>
                    ₹ {Number(viewInvoice.grand_total || 0).toFixed(2)}
                  </span>
                </div>
                <hr />
                {Number(viewInvoice.cash_amount || 0) > 0 && (
                  <Line l="Cash" v={viewInvoice.cash_amount} />
                )}
                {Number(viewInvoice.upi_amount || 0) > 0 && (
                  <Line l="UPI" v={viewInvoice.upi_amount} />
                )}
                {Number(viewInvoice.udhaar_amount || 0) > 0 && (
                  <Line l="Udhaar" v={viewInvoice.udhaar_amount} />
                )}
                <hr />
                <div style={{ textAlign: "center", marginTop: 6 }}>
                  Thank you! Ride Safe.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

const Line = ({ l, v }) => (
  <div
    style={{
      display: "flex",
      justifyContent: "space-between",
      fontSize: 12,
      margin: "2px 0",
    }}
  >
    <span>{l}</span>
    <span>₹ {Number(v || 0).toFixed(2)}</span>
  </div>
);

const StatBox = ({ label, value, tone = "slate" }) => (
  <div className="border border-slate-300 rounded-sm p-2">
    <div className="text-[9px] uppercase tracking-widest text-slate-500 font-mono-tab">
      {label}
    </div>
    <div
      className={`font-display font-black text-base sm:text-lg ${
        tone === "red" ? "text-red-700" : "text-slate-900"
      }`}
    >
      {value}
    </div>
  </div>
);
