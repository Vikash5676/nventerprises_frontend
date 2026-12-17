import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { api, formatINR } from "@/lib/api";
import { PageHeader } from "@/components/app/ui";
import { Printer, Download, RefreshCw } from "lucide-react";
import { toast } from "sonner";

const TABS = [
  { id: "ledger", label: "Ledger & Sales" },
  { id: "balance", label: "Balance Sheet" },
  { id: "gst", label: "GST Report" },
  { id: "expenses", label: "Expenses" },
  { id: "udhaar", label: "Udhaar" },
  { id: "attendance", label: "Attendance" },
  { id: "salary", label: "Staff Salary" },
];

function todayIST() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });
}

function firstOfMonthIST() {
  const t = todayIST();
  return `${t.slice(0, 7)}-01`;
}

function escapeCSV(val) {
  const s = String(val ?? "");
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function exportRowsCSV(filename, headers, rows) {
  const csv = [
    headers.map(escapeCSV).join(","),
    ...rows.map((r) => r.map(escapeCSV).join(",")),
  ].join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.setAttribute("download", filename);
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

export default function Reports() {
  const [searchParams, setSearchParams] = useSearchParams();
  const initialTab = TABS.some((t) => t.id === searchParams.get("tab"))
    ? searchParams.get("tab")
    : "ledger";

  const [tab, setTab] = useState(initialTab);
  const [startDate, setStartDate] = useState(
    searchParams.get("from") || firstOfMonthIST(),
  );
  const [endDate, setEndDate] = useState(
    searchParams.get("to") || todayIST(),
  );
  const [search, setSearch] = useState("");
  const [payModeFilter, setPayModeFilter] = useState("all");
  const [expenseCategory, setExpenseCategory] = useState("all");
  const [staffFilter, setStaffFilter] = useState("all");

  const [loading, setLoading] = useState(false);
  const [summary, setSummary] = useState(null);
  const [invoices, setInvoices] = useState([]);
  const [udhaarData, setUdhaarData] = useState({ total_pending: 0, rows: [] });
  const [attendanceRows, setAttendanceRows] = useState([]);
  const [salaryData, setSalaryData] = useState({
    total_monthly_base: 0,
    rows: [],
  });

  useEffect(() => {
    const paramTab = searchParams.get("tab");
    if (paramTab && TABS.some((t) => t.id === paramTab) && paramTab !== tab) {
      setTab(paramTab);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchParams]);

  const selectTab = (nextTab) => {
    setTab(nextTab);
    const nextParams = new URLSearchParams(searchParams);
    nextParams.set("tab", nextTab);
    setSearchParams(nextParams, { replace: true });
  };

  const loadReports = async () => {
    setLoading(true);
    try {
      const dateParams = { start_date: startDate, end_date: endDate };
      const [sumRes, invRes, udhRes, attRes, salRes] = await Promise.all([
        api.get("/reports/summary", { params: dateParams }),
        api.get("/invoices"),
        api.get("/reports/udhaar"),
        api.get("/reports/attendance", {
          params: {
            ...dateParams,
            ...(staffFilter !== "all" ? { staff_id: staffFilter } : {}),
          },
        }),
        api.get("/reports/staff-salary"),
      ]);

      setSummary(sumRes.data || null);
      setInvoices(invRes.data || []);
      setUdhaarData(udhRes.data || { total_pending: 0, rows: [] });
      setAttendanceRows(attRes.data?.rows || []);
      setSalaryData(salRes.data || { total_monthly_base: 0, rows: [] });
    } catch {
      toast.error("Failed to load report data");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadReports();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startDate, endDate, staffFilter]);

  const filteredInvoices = useMemo(() => {
    const s = search.trim().toLowerCase();
    return invoices.filter((inv) => {
      const day = (inv.created_at || "").slice(0, 10);
      if (startDate && day < startDate) return false;
      if (endDate && day > endDate) return false;

      if (payModeFilter === "cash" && !(Number(inv.cash_amount) > 0))
        return false;
      if (payModeFilter === "upi" && !(Number(inv.upi_amount) > 0))
        return false;
      if (payModeFilter === "udhaar" && !(Number(inv.udhaar_amount) > 0))
        return false;

      if (!s) return true;
      return (
        (inv.invoice_no || "").toLowerCase().includes(s) ||
        (inv.customer_name || "").toLowerCase().includes(s) ||
        (inv.customer_phone || "").includes(s) ||
        (inv.vehicle_number || "").toLowerCase().includes(s)
      );
    });
  }, [invoices, startDate, endDate, payModeFilter, search]);

  const expenseCategories = useMemo(() => {
    const items = summary?.expenses?.items || [];
    const set = new Set(items.map((x) => x.category).filter(Boolean));
    return ["all", ...Array.from(set)];
  }, [summary]);

  const filteredExpenses = useMemo(() => {
    const items = summary?.expenses?.items || [];
    const s = search.trim().toLowerCase();
    return items.filter((exp) => {
      if (expenseCategory !== "all" && exp.category !== expenseCategory) {
        return false;
      }
      if (!s) return true;
      return (
        (exp.title || exp.notes || exp.category || "").toLowerCase().includes(s)
      );
    });
  }, [summary, expenseCategory, search]);

  const filteredUdhaar = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (udhaarData.rows || []).filter((r) => {
      if (!s) return true;
      return (
        (r.name || "").toLowerCase().includes(s) ||
        (r.phone || "").includes(s)
      );
    });
  }, [udhaarData, search]);

  const filteredAttendance = useMemo(() => {
    const s = search.trim().toLowerCase();
    return attendanceRows.filter((r) => {
      if (!s) return true;
      return (
        (r.staff_name || "").toLowerCase().includes(s) ||
        (r.status || "").toLowerCase().includes(s)
      );
    });
  }, [attendanceRows, search]);

  const filteredSalary = useMemo(() => {
    const s = search.trim().toLowerCase();
    return (salaryData.rows || []).filter((r) => {
      if (!s) return true;
      return (
        (r.name || "").toLowerCase().includes(s) ||
        (r.role || "").toLowerCase().includes(s)
      );
    });
  }, [salaryData, search]);

  const handleExport = () => {
    const tag = `${startDate}_to_${endDate}`;
    if (tab === "ledger" || tab === "gst") {
      exportRowsCSV(
        `${tab}_report_${tag}.csv`,
        [
          "Invoice No",
          "Date",
          "Customer",
          "Phone",
          "Vehicle",
          "Taxable",
          "CGST",
          "SGST",
          "IGST",
          "Grand Total",
          "Cash",
          "UPI",
          "Udhaar",
        ],
        filteredInvoices.map((inv) => [
          inv.invoice_no,
          (inv.created_at || "").slice(0, 10),
          inv.customer_name,
          inv.customer_phone,
          inv.vehicle_number,
          inv.subtotal,
          inv.cgst_total,
          inv.sgst_total,
          inv.igst_total,
          inv.grand_total,
          inv.cash_amount,
          inv.upi_amount,
          inv.udhaar_amount,
        ]),
      );
    } else if (tab === "expenses") {
      exportRowsCSV(
        `expenses_report_${tag}.csv`,
        ["Date", "Category", "Description", "Amount"],
        filteredExpenses.map((e) => [
          e.date || (e.created_at || "").slice(0, 10),
          e.category || "General",
          e.title || e.notes || "",
          e.amount,
        ]),
      );
    } else if (tab === "udhaar") {
      exportRowsCSV(
        `udhaar_report_${tag}.csv`,
        ["Customer", "Phone", "Pending Udhaar", "Invoices", "Oldest Date"],
        filteredUdhaar.map((r) => [
          r.name,
          r.phone,
          r.pending,
          r.invoice_count,
          r.oldest_date,
        ]),
      );
    } else if (tab === "attendance") {
      exportRowsCSV(
        `attendance_report_${tag}.csv`,
        ["Date", "Staff", "Status", "Notes"],
        filteredAttendance.map((r) => [
          r.date,
          r.staff_name || r.staff_id,
          r.status,
          r.notes || "",
        ]),
      );
    } else if (tab === "salary") {
      exportRowsCSV(
        `staff_salary_report_${tag}.csv`,
        ["Name", "Role", "Phone", "Base Salary"],
        filteredSalary.map((r) => [
          r.name,
          r.role || "",
          r.phone || "",
          r.base_salary || 0,
        ]),
      );
    } else {
      const bs = summary?.balance_sheet;
      exportRowsCSV(
        `balance_sheet_${tag}.csv`,
        ["Metric", "Value"],
        [
          ["Inventory Asset Value", bs?.assets?.inventory_value ?? 0],
          ["Udhaar Receivables", bs?.assets?.receivables_udhaar ?? 0],
          ["Supplier Payables", bs?.liabilities?.supplier_payables ?? 0],
          ["Period Purchases", bs?.purchases_period ?? 0],
          ["Period Expenses", summary?.expenses?.total ?? 0],
          ["Period Net Profit", bs?.net_profit_period ?? 0],
        ],
      );
    }
  };

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <PageHeader
        eyebrow="Financial & Operational Analytics · IST"
        title="Reports"
        actions={
          <div className="no-print flex gap-2 flex-wrap">
            <button
              type="button"
              onClick={loadReports}
              className="inline-flex items-center gap-1.5 border border-slate-900 text-slate-900 px-3 py-2 text-xs font-bold uppercase tracking-wider rounded-sm hover:bg-slate-100"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
              Refresh
            </button>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center gap-1.5 border border-slate-900 text-slate-900 px-3 py-2 text-xs font-bold uppercase tracking-wider rounded-sm hover:bg-slate-100"
            >
              <Download className="w-3.5 h-3.5" /> CSV
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-sm"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        }
      />

      {/* Report Tabs */}
      <div className="no-print flex gap-1.5 overflow-x-auto pb-2 mb-4 border-b border-slate-300">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => selectTab(t.id)}
            className={`px-3 py-2 text-xs font-bold uppercase tracking-wider rounded-t-sm whitespace-nowrap border-b-2 transition-colors ${
              tab === t.id
                ? "border-blue-600 bg-white text-slate-900"
                : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Filter Bar */}
      <div className="no-print bg-white border border-slate-300 rounded-sm p-3 mb-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <label className="block">
          <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">
            From Date
          </span>
          <input
            type="date"
            value={startDate}
            onChange={(e) => setStartDate(e.target.value)}
            className="w-full border border-slate-300 rounded-sm px-2.5 py-1.5 text-xs font-mono-tab"
          />
        </label>

        <label className="block">
          <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">
            To Date
          </span>
          <input
            type="date"
            value={endDate}
            onChange={(e) => setEndDate(e.target.value)}
            className="w-full border border-slate-300 rounded-sm px-2.5 py-1.5 text-xs font-mono-tab"
          />
        </label>

        {tab === "ledger" && (
          <label className="block">
            <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">
              Payment Mode
            </span>
            <select
              value={payModeFilter}
              onChange={(e) => setPayModeFilter(e.target.value)}
              className="w-full border border-slate-300 rounded-sm px-2.5 py-1.5 text-xs font-mono-tab"
            >
              <option value="all">All Modes</option>
              <option value="cash">Cash</option>
              <option value="upi">UPI</option>
              <option value="udhaar">Udhaar</option>
            </select>
          </label>
        )}

        {tab === "expenses" && (
          <label className="block">
            <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">
              Category
            </span>
            <select
              value={expenseCategory}
              onChange={(e) => setExpenseCategory(e.target.value)}
              className="w-full border border-slate-300 rounded-sm px-2.5 py-1.5 text-xs font-mono-tab"
            >
              {expenseCategories.map((c) => (
                <option key={c} value={c}>
                  {c === "all" ? "All Categories" : c}
                </option>
              ))}
            </select>
          </label>
        )}

        {tab === "attendance" && (
          <label className="block">
            <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">
              Staff Member
            </span>
            <select
              value={staffFilter}
              onChange={(e) => setStaffFilter(e.target.value)}
              className="w-full border border-slate-300 rounded-sm px-2.5 py-1.5 text-xs font-mono-tab"
            >
              <option value="all">All Staff</option>
              {(salaryData.rows || []).map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <label className="block sm:col-span-2 lg:col-span-2">
          <span className="block text-[10px] font-bold uppercase tracking-widest text-slate-600 mb-1">
            Search Filter
          </span>
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter by invoice, customer, phone, plate, category, or staff…"
            className="w-full border border-slate-300 rounded-sm px-2.5 py-1.5 text-xs font-mono-tab"
          />
        </label>
      </div>

      {/* Tab Content */}
      <div className="print-area space-y-4">
        {tab === "ledger" && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <KpiCard
                label="Total Sales"
                value={formatINR(summary?.ledger?.total_sales ?? 0)}
              />
              <KpiCard
                label="Cash"
                value={formatINR(summary?.ledger?.cash_collected ?? 0)}
              />
              <KpiCard
                label="UPI"
                value={formatINR(summary?.ledger?.upi_collected ?? 0)}
              />
              <KpiCard
                label="Udhaar Issued"
                value={formatINR(summary?.ledger?.udhaar_issued ?? 0)}
                tone="red"
              />
              <KpiCard
                label="Returns"
                value={formatINR(summary?.ledger?.total_returns ?? 0)}
              />
            </div>

            <div className="bg-white border border-slate-300 rounded-sm overflow-auto">
              <table className="sharp text-sm">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Date</th>
                    <th>Customer</th>
                    <th>Vehicle</th>
                    <th className="text-right">Cash</th>
                    <th className="text-right">UPI</th>
                    <th className="text-right">Udhaar</th>
                    <th className="text-right">Total</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="font-mono-tab font-bold">
                        {inv.invoice_no}
                      </td>
                      <td className="font-mono-tab">
                        {(inv.created_at || "").slice(0, 10)}
                      </td>
                      <td className="font-semibold">
                        {inv.customer_name}
                        {inv.customer_phone && (
                          <span className="block text-[10px] font-mono-tab text-slate-500">
                            {inv.customer_phone}
                          </span>
                        )}
                      </td>
                      <td className="font-mono-tab">
                        {inv.vehicle_number || "—"}
                      </td>
                      <td className="text-right font-mono-tab">
                        {formatINR(inv.cash_amount)}
                      </td>
                      <td className="text-right font-mono-tab">
                        {formatINR(inv.upi_amount)}
                      </td>
                      <td className="text-right font-mono-tab text-red-700">
                        {formatINR(inv.udhaar_amount)}
                      </td>
                      <td className="text-right font-mono-tab font-bold">
                        {formatINR(inv.grand_total)}
                      </td>
                    </tr>
                  ))}
                  {filteredInvoices.length === 0 && (
                    <tr>
                      <td colSpan="8" className="text-center py-8 text-slate-500">
                        No invoices match the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "balance" && (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="bg-white border border-slate-300 rounded-sm p-4 space-y-2">
              <div className="text-xs font-bold uppercase tracking-widest text-slate-900 pb-2 border-b border-slate-200">
                Assets & Receivables
              </div>
              <SummaryRow
                label="Inventory Stock Value"
                value={formatINR(
                  summary?.balance_sheet?.assets?.inventory_value ?? 0,
                )}
              />
              <SummaryRow
                label="Customer Udhaar Receivables"
                value={formatINR(
                  summary?.balance_sheet?.assets?.receivables_udhaar ?? 0,
                )}
              />
            </div>

            <div className="bg-white border border-slate-300 rounded-sm p-4 space-y-2">
              <div className="text-xs font-bold uppercase tracking-widest text-slate-900 pb-2 border-b border-slate-200">
                Liabilities & Period P&L
              </div>
              <SummaryRow
                label="Supplier Payables"
                value={formatINR(
                  summary?.balance_sheet?.liabilities?.supplier_payables ?? 0,
                )}
                tone="red"
              />
              <SummaryRow
                label="Purchases (Selected Period)"
                value={formatINR(summary?.balance_sheet?.purchases_period ?? 0)}
              />
              <SummaryRow
                label="Expenses (Selected Period)"
                value={formatINR(summary?.expenses?.total ?? 0)}
              />
              <div className="border-t border-slate-300 pt-2">
                <SummaryRow
                  label="Net Period Operating Surplus"
                  value={formatINR(
                    summary?.balance_sheet?.net_profit_period ?? 0,
                  )}
                />
              </div>
            </div>
          </div>
        )}

        {tab === "gst" && (
          <>
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <KpiCard
                label="Taxable Value"
                value={formatINR(summary?.gst?.taxable_value ?? 0)}
              />
              <KpiCard label="CGST" value={formatINR(summary?.gst?.cgst ?? 0)} />
              <KpiCard label="SGST" value={formatINR(summary?.gst?.sgst ?? 0)} />
              <KpiCard label="IGST" value={formatINR(summary?.gst?.igst ?? 0)} />
              <KpiCard
                label="Total GST"
                value={formatINR(summary?.gst?.total_gst ?? 0)}
              />
            </div>

            <div className="bg-white border border-slate-300 rounded-sm overflow-auto">
              <table className="sharp text-sm">
                <thead>
                  <tr>
                    <th>Invoice</th>
                    <th>Date</th>
                    <th>Customer GSTIN</th>
                    <th className="text-right">Taxable</th>
                    <th className="text-right">CGST</th>
                    <th className="text-right">SGST</th>
                    <th className="text-right">IGST</th>
                    <th className="text-right">Invoice Total</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredInvoices.map((inv) => (
                    <tr key={inv.id}>
                      <td className="font-mono-tab font-bold">
                        {inv.invoice_no}
                      </td>
                      <td className="font-mono-tab">
                        {(inv.created_at || "").slice(0, 10)}
                      </td>
                      <td className="font-mono-tab">
                        {inv.customer_gstin || "B2C / Unregistered"}
                      </td>
                      <td className="text-right font-mono-tab">
                        {formatINR(inv.subtotal)}
                      </td>
                      <td className="text-right font-mono-tab">
                        {formatINR(inv.cgst_total)}
                      </td>
                      <td className="text-right font-mono-tab">
                        {formatINR(inv.sgst_total)}
                      </td>
                      <td className="text-right font-mono-tab">
                        {formatINR(inv.igst_total)}
                      </td>
                      <td className="text-right font-mono-tab font-bold">
                        {formatINR(inv.grand_total)}
                      </td>
                    </tr>
                  ))}
                  {filteredInvoices.length === 0 && (
                    <tr>
                      <td colSpan="8" className="text-center py-8 text-slate-500">
                        No GST records for this range.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "expenses" && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <KpiCard
                label="Total Expenses"
                value={formatINR(
                  filteredExpenses.reduce(
                    (s, x) => s + (Number(x.amount) || 0),
                    0,
                  ),
                )}
                tone="red"
              />
              <KpiCard label="Expense Entries" value={filteredExpenses.length} />
            </div>

            <div className="bg-white border border-slate-300 rounded-sm overflow-auto">
              <table className="sharp text-sm">
                <thead>
                  <tr>
                    <th>Date</th>
                    <th>Category</th>
                    <th>Description</th>
                    <th className="text-right">Amount</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredExpenses.map((exp, idx) => (
                    <tr key={exp.id || idx}>
                      <td className="font-mono-tab">
                        {exp.date || (exp.created_at || "").slice(0, 10)}
                      </td>
                      <td className="font-mono-tab uppercase text-xs">
                        {exp.category || "General"}
                      </td>
                      <td>{exp.title || exp.notes || "—"}</td>
                      <td className="text-right font-mono-tab font-bold text-red-700">
                        {formatINR(exp.amount)}
                      </td>
                    </tr>
                  ))}
                  {filteredExpenses.length === 0 && (
                    <tr>
                      <td colSpan="4" className="text-center py-8 text-slate-500">
                        No expenses found for the selected filters.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "udhaar" && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <KpiCard
                label="Total Pending Udhaar"
                value={formatINR(udhaarData.total_pending ?? 0)}
                tone="red"
              />
              <KpiCard label="Defaulter Accounts" value={filteredUdhaar.length} />
            </div>

            <div className="bg-white border border-slate-300 rounded-sm overflow-auto">
              <table className="sharp text-sm">
                <thead>
                  <tr>
                    <th>Customer</th>
                    <th>Phone</th>
                    <th className="text-right">Invoices</th>
                    <th>Oldest Due</th>
                    <th className="text-right">Pending Udhaar</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredUdhaar.map((r, idx) => (
                    <tr key={`${r.phone}-${idx}`}>
                      <td className="font-semibold">{r.name || "—"}</td>
                      <td className="font-mono-tab">{r.phone || "—"}</td>
                      <td className="text-right font-mono-tab">
                        {r.invoice_count}
                      </td>
                      <td className="font-mono-tab">{r.oldest_date || "—"}</td>
                      <td className="text-right font-mono-tab font-bold text-red-700">
                        {formatINR(r.pending)}
                      </td>
                    </tr>
                  ))}
                  {filteredUdhaar.length === 0 && (
                    <tr>
                      <td colSpan="5" className="text-center py-8 text-slate-500">
                        No pending udhaar records.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}

        {tab === "attendance" && (
          <div className="bg-white border border-slate-300 rounded-sm overflow-auto">
            <table className="sharp text-sm">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Staff</th>
                  <th>Status</th>
                  <th>Notes</th>
                </tr>
              </thead>
              <tbody>
                {filteredAttendance.map((r, idx) => (
                  <tr key={r.id || idx}>
                    <td className="font-mono-tab">{r.date}</td>
                    <td className="font-semibold">
                      {r.staff_name || r.staff_id}
                    </td>
                    <td className="font-mono-tab uppercase text-xs font-bold">
                      {r.status}
                    </td>
                    <td>{r.notes || "—"}</td>
                  </tr>
                ))}
                {filteredAttendance.length === 0 && (
                  <tr>
                    <td colSpan="4" className="text-center py-8 text-slate-500">
                      No attendance logs for this filter.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === "salary" && (
          <>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <KpiCard
                label="Monthly Base Payroll"
                value={formatINR(salaryData.total_monthly_base ?? 0)}
              />
              <KpiCard label="Staff Count" value={filteredSalary.length} />
            </div>

            <div className="bg-white border border-slate-300 rounded-sm overflow-auto">
              <table className="sharp text-sm">
                <thead>
                  <tr>
                    <th>Name</th>
                    <th>Role</th>
                    <th>Phone</th>
                    <th className="text-right">Base Salary</th>
                  </tr>
                </thead>
                <tbody>
                  {filteredSalary.map((r, idx) => (
                    <tr key={r.id || idx}>
                      <td className="font-semibold">{r.name}</td>
                      <td className="font-mono-tab uppercase text-xs">
                        {r.role || "—"}
                      </td>
                      <td className="font-mono-tab">{r.phone || "—"}</td>
                      <td className="text-right font-mono-tab font-bold">
                        {formatINR(r.base_salary || 0)}
                      </td>
                    </tr>
                  ))}
                  {filteredSalary.length === 0 && (
                    <tr>
                      <td colSpan="4" className="text-center py-8 text-slate-500">
                        No staff salary records found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

function KpiCard({ label, value, tone = "slate" }) {
  return (
    <div className="bg-white border border-slate-300 rounded-sm p-3">
      <div className="text-[10px] font-mono-tab uppercase tracking-widest text-slate-500">
        {label}
      </div>
      <div
        className={`font-display font-black text-lg sm:text-xl mt-1 ${
          tone === "red" ? "text-red-700" : "text-slate-900"
        }`}
      >
        {value}
      </div>
    </div>
  );
}

function SummaryRow({ label, value, tone = "slate" }) {
  return (
    <div className="flex justify-between items-center py-1.5 text-sm">
      <span className="text-slate-600">{label}</span>
      <span
        className={`font-mono-tab font-bold ${
          tone === "red" ? "text-red-700" : "text-slate-900"
        }`}
      >
        {value}
      </span>
    </div>
  );
}