import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { adminAPI } from "@food/api"
import { useCurrency } from "@food/utils/useCurrency"
import { exportReportsToCSV, exportReportsToExcel, exportReportsToPDF, exportReportsToJSON } from "@food/components/admin/reports/reportsExportUtils"
import { FilterBar, Pager, ExportMenu, ReportHeader, Stat, Pill, rangeOf, describeRange, useDebounced, buttonClass } from "./reportKit"

const START = { preset: "month", from: "", to: "", zone: "", store: "", customer: "" }
const STATUSES = ["Placed", "Confirmed", "Preparing", "Ready", "Out For Delivery", "Delivered", "Cancelled", "Payment Failed", "Refunded", "Scheduled"]
const TONE = {
  Scheduled: "bg-amber-50 text-amber-700", Placed: "bg-blue-50 text-blue-700", Confirmed: "bg-sky-50 text-sky-700", Preparing: "bg-indigo-50 text-indigo-700",
  Ready: "bg-violet-50 text-violet-700", "Out For Delivery": "bg-cyan-50 text-cyan-700", Delivered: "bg-emerald-50 text-emerald-700",
  Cancelled: "bg-red-50 text-red-700", "Payment Failed": "bg-orange-50 text-orange-700", Refunded: "bg-teal-50 text-teal-700",
}
const METHOD = { cash: "Cash", wallet: "Wallet", razorpay: "Online", razorpay_qr: "QR" }
const dateText = (v) => (v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-")

// Every order placed in the chosen period, filtered by date, zone, store, customer and status. Real orders from the
// server, with the currency chosen in Settings > Localization.
export default function RegularOrderReport() {
  const { money } = useCurrency()
  const [filters, setFilters] = useState(START)
  const [status, setStatus] = useState("")
  const [searchText, setSearchText] = useState("")
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const search = useDebounced(searchText.trim())
  const range = useMemo(() => rangeOf(filters.preset, filters), [filters])
  const rangeBad = range.from && range.to && range.from > range.to

  const params = useCallback((extra = {}) => ({
    from: range.from || undefined, to: range.to || undefined, zone: filters.zone || undefined, store: filters.store || undefined,
    customer: filters.customer || undefined, status: status || undefined, search: search || undefined, ...extra,
  }), [range, filters.zone, filters.store, filters.customer, status, search])

  const load = useCallback(async () => {
    if (rangeBad) return
    setLoading(true)
    try {
      const res = await adminAPI.getOrderReport(params({ page, pageSize: 25 }))
      setData(res?.data?.data || null)
      setError("")
    } catch (e) {
      setError(e?.response?.data?.message || "Could not load the order report.")
    } finally {
      setLoading(false)
    }
  }, [params, page, rangeBad])
  useEffect(() => { load() }, [load])

  const change = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1) }
  const reset = () => { setFilters(START); setStatus(""); setSearchText(""); setPage(1) }

  const exportAll = async (format) => {
    try {
      const res = await adminAPI.getOrderReport(params({ page: 1, pageSize: 5000 }))
      const rows = (res?.data?.data?.orders || []).map((o) => ({ ...o, createdAt: dateText(o.createdAt) }))
      if (!rows.length) return toast.info("Nothing to export for these filters.")
      const headers = [
        { key: "orderId", label: "Order ID" }, { key: "createdAt", label: "Date" }, { key: "store", label: "Store" }, { key: "customerName", label: "Customer" },
        { key: "totalItemAmount", label: "Total Item Amount" }, { key: "couponDiscount", label: "Coupon Discount" }, { key: "vatTax", label: "VAT/Tax" },
        { key: "deliveryCharge", label: "Delivery Charge" }, { key: "platformFee", label: "Platform Fee" }, { key: "totalAmount", label: "Order Amount" }, { key: "orderStatus", label: "Status" },
      ]
      if (format === "csv") exportReportsToCSV(rows, headers, "order_report")
      else if (format === "excel") exportReportsToExcel(rows, headers, "order_report")
      else if (format === "pdf") exportReportsToPDF(rows, headers, "order_report", "Order Report")
      else exportReportsToJSON(rows, "order_report")
    } catch {
      toast.error("Could not export the report.")
    }
  }

  const counts = data?.statusCounts || {}
  const summary = data?.summary || {}
  const rows = data?.orders || []
  const shownStatuses = STATUSES.filter((s) => counts[s] > 0 || s === status)

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-3 pb-12 md:p-4">
      <ReportHeader title="Order Report" subtitle={`All orders placed in the chosen period, by status. ${describeRange(filters.preset, range)}.`} onRefresh={load} refreshing={loading}>
        <ExportMenu onExport={exportAll} disabled={!rows.length} />
      </ReportHeader>

      <FilterBar filters={filters} set={change} zones={data?.filters?.zones} stores={data?.filters?.stores}
        extra={[{ key: "customer", label: "Customer", all: "All customers", options: data?.filters?.customers || [] }]}
        search={searchText} onSearch={(v) => { setSearchText(v); setPage(1) }} searchPlaceholder="Search by order ID, store or customer" onReset={reset} busy={loading && !!data} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Orders" value={summary.orders ?? 0} hint="placed in this period" />
        <Stat label="Delivered" value={counts.Delivered || 0} hint={money(summary.deliveredAmount)} tone="text-emerald-600" />
        <Stat label="Cancelled / failed / refunded" value={(counts.Cancelled || 0) + (counts["Payment Failed"] || 0) + (counts.Refunded || 0)} tone="text-rose-600" />
        <Stat label="Order value (excl. cancelled)" value={money(summary.grossAmount)} tone="text-slate-900" />
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
        <div className="flex gap-1 overflow-x-auto border-b border-zinc-200 p-2">
          {[["", `All (${summary.orders ?? 0})`], ...shownStatuses.map((s) => [s, `${s} (${counts[s] || 0})`])].map(([id, label]) => (
            <button key={id} type="button" onClick={() => { setStatus(id); setPage(1) }}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${status === id ? "bg-[var(--primary)] text-white" : "text-zinc-600 hover:bg-zinc-50"}`}>{label}</button>
          ))}
        </div>
        {error && <p className="p-4 text-sm font-semibold text-red-600">{error} <button type="button" onClick={load} className="underline">Try again</button></p>}
        <div className={`overflow-x-auto ${loading && data ? "opacity-60" : ""}`}>
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 text-[10px] uppercase tracking-wider text-zinc-500">
              <tr>{["Order", "Date", "Store", "Customer", "Payment", "Status", "Item total", "Discount", "Tax", "Delivery", "Platform fee", "Order amount"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2.5 font-bold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 font-medium text-zinc-700">
              {rows.map((o, i) => (
                <tr key={o.id} className="hover:bg-zinc-50">
                  <td className="whitespace-nowrap px-3 py-2.5 font-bold text-slate-900">{o.orderId}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{dateText(o.createdAt)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{o.store || "-"}</td>
                  <td className="px-3 py-2.5">{o.customerName}</td>
                  <td className="px-3 py-2.5">{METHOD[o.paymentMethod] || o.paymentMethod || "-"}</td>
                  <td className="px-3 py-2.5"><Pill className={TONE[o.orderStatus] || "bg-zinc-100 text-zinc-600"}>{o.orderStatus}</Pill></td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(o.totalItemAmount)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(o.couponDiscount)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(o.vatTax)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(o.deliveryCharge)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(o.platformFee)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-bold text-slate-900">{money(o.totalAmount)}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={12} className="px-4 py-14 text-center text-sm font-semibold text-zinc-500">
                  {loading ? "Loading..." : "No orders for these filters."}
                  {!loading && <button type="button" onClick={reset} className={`${buttonClass} mx-auto mt-3`}>Reset filters</button>}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        {data && <Pager page={data.page} pages={data.pages} total={data.total} pageSize={data.pageSize} onPage={setPage} />}
      </div>
    </div>
  )
}
