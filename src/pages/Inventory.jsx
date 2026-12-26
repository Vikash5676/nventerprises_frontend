import { useEffect, useRef, useState } from "react";
import { api, formatINR } from "@/lib/api";
import { PageHeader } from "@/components/app/ui";
import {
  Search,
  Plus,
  Save,
  X,
  TriangleAlert as AlertTriangle,
  Trash2,
  PackagePlus,
  Upload,
  Download,
  Pencil,
  Printer,
  Barcode,
} from "lucide-react";
import { toast } from "sonner";
import { useShop } from "@/context/ShopContext";
import BarcodeLabelSheet from "@/components/app/BarcodeLabelSheet";
import BatchBarcodeModal from "@/components/app/BatchBarcodeModal1";

const empty = {
  name: "",
  item_type: "part",
  hsn_sac: "",
  compatible_models_text: "",
  stock: 0,
  reserved_qty: 0,
  unit_price: 0,
  low_stock_threshold: 5,
  rack_location: "",
  gst_rate: 18,
  barcode: "",
};

function generateInternalBarcode() {
  const num = Math.floor(100000000000 + Math.random() * 900000000000);
  return `29${String(num).slice(0, 11)}`;
}

function parseCSVLine(line) {
  const result = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (inQuotes) {
      if (ch === '"' && line[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        cur += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      result.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  result.push(cur.trim());
  return result;
}

function escapeCSVCell(val) {
  const str = String(val ?? "");
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function parseModelsInput(raw) {
  if (Array.isArray(raw)) {
    return raw.map((x) => String(x).trim()).filter(Boolean);
  }
  return String(raw || "")
    .split(/[,;|]/)
    .map((x) => x.trim())
    .filter(Boolean);
}

function buildInventoryPayload(src, overrides = {}) {
  const itemType = overrides.item_type ?? src.item_type ?? "part";
  const rawModels =
    overrides.compatible_models ??
    src.compatible_models ??
    parseModelsInput(src.compatible_models_text);
  const rawBarcode =
    overrides.barcode !== undefined ? overrides.barcode : src.barcode;

  return {
    name: String(overrides.name ?? src.name ?? "").trim(),
    item_type: itemType,
    hsn_sac: String(overrides.hsn_sac ?? src.hsn_sac ?? "").trim(),
    compatible_models: parseModelsInput(rawModels),
    stock:
      itemType === "part"
        ? Math.max(0, Number(overrides.stock ?? src.stock) || 0)
        : 0,
    reserved_qty:
      itemType === "part"
        ? Math.max(0, Number(overrides.reserved_qty ?? src.reserved_qty) || 0)
        : 0,
    unit_price: Math.max(
      0,
      Number(overrides.unit_price ?? src.unit_price) || 0,
    ),
    low_stock_threshold: Math.max(
      0,
      Number(overrides.low_stock_threshold ?? src.low_stock_threshold) || 0,
    ),
    rack_location: String(
      overrides.rack_location ?? src.rack_location ?? "",
    ).trim(),
    gst_rate: Number(overrides.gst_rate ?? src.gst_rate) || 0,
    barcode:
      rawBarcode && String(rawBarcode).trim()
        ? String(rawBarcode).trim()
        : null,
  };
}

export default function Inventory() {
  const [items, setItems] = useState([]);
  const [q, setQ] = useState("");
  const [showForm, setShowForm] = useState(false);
  const [editId, setEditId] = useState(null);
  const [form, setForm] = useState(empty);
  const [labelItem, setLabelItem] = useState(null);
  const searchRef = useRef(null);
  const { shop } = useShop();
  const [labelIsNew, setLabelIsNew] = useState(false);
  const [showBatchLabels, setShowBatchLabels] = useState(false);

  const load = async (searchOverride) => {
    const queryText = searchOverride !== undefined ? searchOverride : q;
    try {
      const { data } = await api.get("/inventory", {
        params: queryText ? { q: queryText } : {},
      });
      setItems(data || []);
    } catch {
      toast.error("Failed to load inventory");
    }
  };

  const openLabelModal = (item) => {
    const existing = item.barcode?.trim();
    const code = existing || generateInternalBarcode();
    setLabelIsNew(!existing);
    setLabelItem({ ...item, barcode: code });
  };

  const persistGeneratedBarcode = async (newBarcode) => {
    if (!labelItem) return;
    try {
      const payload = buildInventoryPayload(labelItem, { barcode: newBarcode });
      await api.put(`/inventory/${labelItem.id}`, payload);
      setLabelIsNew(false);
      setLabelItem((prev) => (prev ? { ...prev, barcode: newBarcode } : null));
      toast.success(`Saved barcode ${newBarcode} to ${labelItem.name}`);
      await load();
    } catch {
      toast.error("Failed to save barcode to item");
    }
  };

  useEffect(() => {
    load();
    searchRef.current?.focus();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const t = setTimeout(() => load(q), 200);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q]);

  const setF = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const startEdit = (item) => {
    setEditId(item.id);
    setForm({
      ...empty,
      ...item,
      compatible_models_text: Array.isArray(item.compatible_models)
        ? item.compatible_models.join(", ")
        : "",
    });
    setShowForm(true);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      const payload = buildInventoryPayload(form);
      if (!payload.name) {
        toast.error("Item name is required");
        return;
      }
      if (editId) {
        await api.put(`/inventory/${editId}`, payload);
        toast.success(`Updated ${payload.name}`);
      } else {
        await api.post("/inventory", payload);
        toast.success(`Added ${payload.name}`);
      }
      setForm(empty);
      setEditId(null);
      setShowForm(false);

      const matchesFilter =
        !q.trim() ||
        payload.name.toLowerCase().includes(q.trim().toLowerCase()) ||
        (payload.barcode &&
          payload.barcode.toLowerCase().includes(q.trim().toLowerCase())) ||
        payload.hsn_sac.toLowerCase().includes(q.trim().toLowerCase()) ||
        payload.compatible_models.some((m) =>
          m.toLowerCase().includes(q.trim().toLowerCase()),
        );

      if (!matchesFilter) {
        setQ("");
        await load("");
      } else {
        await load();
      }
    } catch (err) {
      const detail = err?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Save failed");
    }
  };

  const remove = async (id) => {
    if (!window.confirm("Delete this item?")) return;
    try {
      await api.delete(`/inventory/${id}`);
      toast.success("Item deleted");
      await load();
    } catch {
      toast.error("Failed to delete item");
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const downloadTemplate = () => {
    const headers = [
      "name",
      "item_type",
      "hsn_sac",
      "compatible_models",
      "stock",
      "unit_price",
      "low_stock_threshold",
      "rack_location",
      "gst_rate",
      "barcode",
    ];

    const sampleRows = [
      [
        "Engine Oil 10W-30 (1L)",
        "part",
        "27101980",
        "Splendor Plus | HF Deluxe | Shine",
        "20",
        "420",
        "5",
        "Rack A, Shelf 1",
        "18",
        "8901030100011",
      ],
      [
        "General Service",
        "labor",
        "998714",
        "",
        "0",
        "450",
        "0",
        "-",
        "18",
        "",
      ],
    ];

    const csvString = [
      headers.map(escapeCSVCell).join(","),
      ...sampleRows.map((row) => row.map(escapeCSVCell).join(",")),
    ].join("\n");

    const blob = new Blob([csvString], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", "inventory_import_template.csv");
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const handleCSVImport = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      if (lines.length < 2) {
        toast.error("CSV appears empty");
        return;
      }
      const headers = parseCSVLine(lines[0]).map((h) => h.toLowerCase());
      const rows = lines
        .slice(1)
        .map((line) => {
          const cols = parseCSVLine(line);
          const obj = {};
          headers.forEach((h, i) => {
            obj[h] = cols[i] ?? "";
          });
          const rawType = (obj.item_type || obj.type || "part").toLowerCase();
          return {
            name: obj.name || obj["part name"] || "",
            item_type: rawType === "labor" ? "labor" : "part",
            hsn_sac: obj.hsn_sac || obj.hsn || "",
            compatible_models: parseModelsInput(
              obj.compatible_models || obj.models || obj.model || "",
            ),
            stock: Math.max(0, Number(obj.stock || 0)),
            unit_price: Math.max(0, Number(obj.unit_price || obj.price || 0)),
            low_stock_threshold: Math.max(
              0,
              Number(obj.low_stock_threshold || obj.threshold || 5),
            ),
            rack_location: obj.rack_location || obj.rack || "",
            gst_rate: Number(obj.gst_rate || obj.gst || 18),
            barcode: obj.barcode ? String(obj.barcode).trim() : null,
          };
        })
        .filter((r) => r.name.trim());

      if (rows.length === 0) {
        toast.error("No valid rows with a part/service name found");
        return;
      }

      const { data } = await api.post("/inventory/bulk_import", {
        rows,
        upsert_by_barcode: true,
      });
      toast.success(
        `Imported: ${data.created} created, ${data.updated} updated`,
      );
      await load();
    } catch (err) {
      const detail = err?.response?.data?.detail;
      toast.error(typeof detail === "string" ? detail : "Import failed");
    } finally {
      e.target.value = "";
    }
  };

  const lowCount = items.filter(
    (i) => i.item_type === "part" && i.stock <= i.low_stock_threshold,
  ).length;

  return (
    <div className="p-4 sm:p-6 md:p-8">
      <PageHeader
        eyebrow={`Parts & Services · ${items.length} items · ${lowCount} low stock`}
        title="Inventory"
        actions={
          <div className="flex gap-2 flex-wrap">
            <button
              type="button"
              onClick={downloadTemplate}
              data-testid="csv-template-btn"
              className="inline-flex items-center gap-2 border border-slate-900 text-slate-900 px-3 py-2 rounded-sm font-bold uppercase tracking-wider text-xs hover:bg-slate-100 transition-colors"
            >
              <Download className="w-3.5 h-3.5" /> Template
            </button>
            <label
              data-testid="csv-import-btn"
              className="cursor-pointer inline-flex items-center gap-2 border border-slate-900 text-slate-900 px-3 py-2 rounded-sm font-bold uppercase tracking-wider text-xs hover:bg-slate-100 transition-colors"
            >
              <Upload className="w-3.5 h-3.5" /> Import CSV
              <input
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={handleCSVImport}
              />
            </label>
            <button
              type="button"
              data-testid="new-item-btn"
              onClick={() => {
                setForm(empty);
                setEditId(null);
                setShowForm(true);
              }}
              className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-4 py-2 rounded-sm font-bold uppercase tracking-wider text-xs transition-colors"
            >
              <Plus className="w-4 h-4" /> Add Item
            </button>
            <button
              type="button"
              onClick={() => setShowBatchLabels(true)}
              className="inline-flex items-center gap-2 border border-slate-900 text-slate-900 px-3 py-2 rounded-sm font-bold uppercase tracking-wider text-xs hover:bg-slate-100 transition-colors"
            >
              <Barcode className="w-3.5 h-3.5" /> Batch Barcodes
            </button>
            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-2 border border-slate-900 text-slate-900 px-3 py-2 rounded-sm font-bold uppercase tracking-wider text-xs hover:bg-slate-100 transition-colors print:hidden"
            >
              <Printer className="w-3.5 h-3.5" /> Print
            </button>
          </div>
        }
      />

      <div className="bg-white border border-slate-300 rounded-sm p-3 mb-4 flex items-center gap-3">
        <Search className="w-4 h-4 text-slate-500 shrink-0" />
        <input
          ref={searchRef}
          autoFocus
          data-testid="inv-search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Scan barcode or search part name / bike model / HSN…"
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

      {labelItem && (
        <BarcodeLabelSheet
          item={labelItem}
          shopName={shop?.name}
          isNewBarcode={labelIsNew}
          onSaveBarcode={persistGeneratedBarcode}
          onClose={() => setLabelItem(null)}
        />
      )}

      {showBatchLabels && (
        <BatchBarcodeModal
          items={items}
          shopName={shop?.name}
          onClose={() => setShowBatchLabels(false)}
          onAssignBarcode={async (item, newBarcode) => {
            const payload = buildInventoryPayload(item, {
              barcode: newBarcode,
            });
            await api.put(`/inventory/${item.id}`, payload);
            toast.success(`Saved barcode ${newBarcode} to ${item.name}`);
            await load();
          }}
        />
      )}

      {showForm && (
        <form
          onSubmit={submit}
          data-testid="inv-form"
          className="bg-white border border-slate-300 rounded-sm p-4 sm:p-5 mb-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4"
        >
          <F label="Name" span="sm:col-span-2">
            <input
              required
              className="input"
              value={form.name}
              onChange={(e) => setF("name", e.target.value)}
              data-testid="inv-name"
            />
          </F>
          <F label="Item Type">
            <div className="flex border border-slate-300 rounded-sm overflow-hidden">
              {["part", "labor"].map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => setF("item_type", t)}
                  className={`flex-1 py-2 text-xs font-bold uppercase ${
                    form.item_type === t
                      ? "bg-slate-900 text-white"
                      : "bg-white text-slate-700"
                  }`}
                >
                  {t === "part" ? "Part / Goods" : "Labor / Service"}
                </button>
              ))}
            </div>
          </F>
          <F label="HSN / SAC">
            <input
              className="input font-mono-tab"
              value={form.hsn_sac}
              onChange={(e) => setF("hsn_sac", e.target.value)}
            />
          </F>
          <F
            label="Compatible Models (comma-separated)"
            span="sm:col-span-2 lg:col-span-4"
          >
            <input
              className="input"
              placeholder="e.g. Splendor Plus, HF Deluxe, Passion Pro"
              value={form.compatible_models_text}
              onChange={(e) => setF("compatible_models_text", e.target.value)}
            />
          </F>
          {form.item_type === "part" && (
            <>
              <F label="Stock">
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  className="input font-mono-tab"
                  value={form.stock}
                  onChange={(e) => setF("stock", Number(e.target.value))}
                />
              </F>
              <F label="Low-Stock Threshold">
                <input
                  type="number"
                  min="0"
                  className="input font-mono-tab"
                  value={form.low_stock_threshold}
                  onChange={(e) =>
                    setF("low_stock_threshold", Number(e.target.value))
                  }
                />
              </F>
              <F label="Rack / Shelf">
                <input
                  className="input font-mono-tab"
                  placeholder="Rack A, Shelf 2"
                  value={form.rack_location}
                  onChange={(e) => setF("rack_location", e.target.value)}
                />
              </F>
              <F label="Barcode">
                <div className="flex gap-1.5">
                  <input
                    className="input font-mono-tab flex-1"
                    value={form.barcode || ""}
                    onChange={(e) => setF("barcode", e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() => setF("barcode", generateInternalBarcode())}
                    className="border border-slate-900 text-slate-900 px-2.5 rounded-sm text-[10px] font-bold uppercase tracking-wider hover:bg-slate-100 shrink-0"
                    title="Generate internal barcode"
                  >
                    Gen
                  </button>
                </div>
              </F>
            </>
          )}
          <F label="Unit Price (₹)">
            <input
              type="number"
              min="0"
              step="0.01"
              className="input font-mono-tab"
              value={form.unit_price}
              onChange={(e) => setF("unit_price", Number(e.target.value))}
            />
          </F>
          <F label="GST Rate (%)">
            <select
              className="input font-mono-tab"
              value={form.gst_rate}
              onChange={(e) => setF("gst_rate", Number(e.target.value))}
            >
              {[0, 5, 12, 18, 28].map((r) => (
                <option key={r} value={r}>
                  {r}%
                </option>
              ))}
            </select>
          </F>
          <div className="sm:col-span-2 lg:col-span-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowForm(false)}
              className="border border-slate-900 text-slate-900 px-4 py-2 text-xs font-bold uppercase tracking-wider rounded-sm hover:bg-slate-100"
            >
              Cancel
            </button>
            <button
              data-testid="inv-save"
              type="submit"
              className="inline-flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2 text-xs font-bold uppercase tracking-wider rounded-sm transition-colors"
            >
              <Save className="w-3.5 h-3.5" /> {editId ? "Update" : "Save"} Item
            </button>
          </div>
          <style>{`.input{width:100%;border:1px solid #cbd5e1;border-radius:2px;background:white;padding:8px 10px;color:#0f172a;outline:none}.input:focus{border-color:#0f172a;box-shadow:0 0 0 1px #0f172a}`}</style>
        </form>
      )}

      <div className="bg-white border border-slate-300 rounded-sm">
        <div className="overflow-auto">
          <table className="sharp text-sm" data-testid="inv-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th className="text-right">Stock</th>
                <th className="text-right hidden sm:table-cell">Reserved</th>
                <th className="text-right hidden sm:table-cell">Threshold</th>
                <th className="hidden md:table-cell">Rack</th>
                <th className="text-right">Price</th>
                <th className="text-right hidden sm:table-cell">GST</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {items.map((i) => {
                const reserved = Number(i.reserved_qty || 0);
                const avail = Math.max(0, Number(i.stock || 0) - reserved);
                const low =
                  i.item_type === "part" && avail <= i.low_stock_threshold;
                const models = Array.isArray(i.compatible_models)
                  ? i.compatible_models
                  : [];
                return (
                  <tr
                    key={i.id}
                    className={low ? "bg-red-50" : ""}
                    data-testid={`inv-row-${i.id}`}
                  >
                    <td
                      className="font-semibold text-slate-900 cursor-pointer"
                      onClick={() => startEdit(i)}
                    >
                      {i.name}
                      {models.length > 0 && (
                        <span className="block text-[10px] font-mono-tab text-blue-700 mt-0.5">
                          Fits: {models.join(", ")}
                        </span>
                      )}
                      <span className="block text-[10px] text-slate-500 sm:hidden">
                        {i.rack_location || "—"} · {i.gst_rate}% GST
                      </span>
                    </td>
                    <td>
                      <span
                        className={`text-[10px] uppercase font-bold tracking-widest px-1.5 py-0.5 rounded-sm border ${
                          i.item_type === "labor"
                            ? "border-blue-300 bg-blue-50 text-blue-800"
                            : "border-slate-300 bg-slate-100 text-slate-700"
                        }`}
                      >
                        {i.item_type === "labor" ? "Labor" : "Part"}
                      </span>
                    </td>
                    <td className="text-right font-mono-tab font-bold text-slate-900">
                      {i.item_type === "labor" ? "—" : i.stock}
                    </td>
                    <td className="text-right font-mono-tab text-amber-700 hidden sm:table-cell">
                      {i.item_type === "labor" ? "—" : reserved}
                    </td>
                    <td className="text-right font-mono-tab text-slate-600 hidden sm:table-cell">
                      {i.item_type === "labor" ? "—" : i.low_stock_threshold}
                    </td>
                    <td className="font-mono-tab text-slate-700 hidden md:table-cell">
                      {i.rack_location || "—"}
                    </td>
                    <td className="text-right font-mono-tab font-bold text-slate-900">
                      {formatINR(i.unit_price)}
                    </td>
                    <td className="text-right font-mono-tab text-slate-700 hidden sm:table-cell">
                      {i.gst_rate}%
                    </td>
                    <td>
                      <div className="flex items-center gap-2 justify-end">
                        {low && (
                          <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-widest text-red-700">
                            <AlertTriangle className="w-3 h-3" /> Low
                          </span>
                        )}
                        {i.item_type === "part" && (
                          <button
                            type="button"
                            onClick={() => openLabelModal(i)}
                            className="text-slate-400 hover:text-slate-900 transition-colors"
                            title="Print barcode labels"
                          >
                            <Barcode className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => startEdit(i)}
                          className="text-slate-400 hover:text-blue-600 transition-colors"
                          title="Edit item"
                          data-testid={`inv-edit-${i.id}`}
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => remove(i.id)}
                          className="text-slate-400 hover:text-red-600 transition-colors"
                          title="Delete item"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
              {items.length === 0 && (
                <tr>
                  <td colSpan="9" className="text-center py-8 text-slate-500">
                    <PackagePlus className="w-6 h-6 mx-auto mb-2 text-slate-400" />
                    No items found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function F({ label, span = "", children }) {
  return (
    <label className={`block ${span}`}>
      <span className="block text-[11px] font-bold uppercase tracking-widest text-slate-700 mb-1">
        {label}
      </span>
      {children}
    </label>
  );
}
