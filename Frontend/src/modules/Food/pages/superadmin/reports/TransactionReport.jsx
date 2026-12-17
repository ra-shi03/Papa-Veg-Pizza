import { useCallback, useEffect, useMemo, useState } from "react"
import { toast } from "sonner"
import { adminAPI } from "@food/api"
import { useCurrency } from "@food/utils/useCurrency"
import { exportTransactionReportToCSV, exportTransactionReportToExcel, exportTransactionReportToPDF, exportTransactionReportToJSON } from "@food/components/admin/reports/reportsExportUtils"
import { FilterBar, Pager, ExportMenu, ReportHeader, Stat, Pill, rangeOf, describeRange, useDebounced, buttonClass } from "./reportKit"

const START = { preset: "month", from: "", to: "", zone: "", store: "" }
const STATUS_TABS = [["", "All"], ["delivered", "Delivered"], ["pending", "In progress"], ["cancelled", "Cancelled"], ["refunded", "Refunded"]]
const BADGE = { delivered: "bg-emerald-50 text-emerald-700", refunded: "bg-rose-50 text-rose-700", cancelled: "bg-zinc-100 text-zinc-600" }
const dateText = (v) => (v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "-")
const METHOD = { cash: "Cash", wallet: "Wallet", razorpay: "Online", razorpay_qr: "QR" }

// Every order's money: what the customer paid and who earned what. Real orders from the server, with the currency
// chosen in Settings > Localization.
export default function TransactionReport() {
  const { symbol, money } = useCurrency()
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
    status: status || undefined, search: search || undefined, ...extra,
  }), [range, filters.zone, filters.store, status, search])

  const load = useCallback(async () => {
    if (rangeBad) return
    setLoading(true)
    try {
      const res = await adminAPI.getTransactionReport(params({ page, pageSize: 25 }))
      setData(res?.data?.data || null)
      setError("")
    } catch (e) {
      setError(e?.response?.data?.message || "Could not load the transaction report.")
    } finally {
      setLoading(false)
    }
  }, [params, page, rangeBad])
  useEffect(() => { load() }, [load])

  const change = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1) }
  const reset = () => { setFilters(START); setStatus(""); setSearchText(""); setPage(1) }

  const exportAll = async (format) => {
    try {
      const res = await adminAPI.getTransactionReport(params({ page: 1, pageSize: 5000 }))
      const rows = res?.data?.data?.transactions || []
      if (!rows.length) return toast.info("Nothing to export for these filters.")
      ({ csv: exportTransactionReportToCSV, excel: exportTransactionReportToExcel, pdf: exportTransactionReportToPDF, json: exportTransactionReportToJSON })[format](rows, undefined, symbol)
    } catch {
      toast.error("Could not export the report.")
    }
  }

  const summary = data?.summary || {}
  const counts = data?.statusCounts || {}
  const rows = data?.transactions || []

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-3 pb-12 md:p-4">
      <ReportHeader title="Transaction Report" subtitle={`Every order's money: what the customer paid and who earned what. ${describeRange(filters.preset, range)}.`} onRefresh={load} refreshing={loading}>
        <ExportMenu onExport={exportAll} disabled={!rows.length} />
      </ReportHeader>

      <FilterBar filters={filters} set={change} zones={data?.filters?.zones} stores={data?.filters?.stores}
        search={searchText} onSearch={(v) => { setSearchText(v); setPage(1) }} searchPlaceholder="Search by order ID or customer" onReset={reset} busy={loading && !!data} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Completed (delivered)" value={money(summary.completedTransaction)} hint={`${counts.delivered || 0} orders`} tone="text-emerald-600" />
        <Stat label="Refunded" value={money(summary.refundedTransaction)} hint={`${counts.refunded || 0} orders`} tone="text-rose-600" />
        <Stat label="Admin earning" value={money(summary.adminEarning)} tone="text-violet-600" />
        <Stat label="Store earning" value={money(summary.storeEarning)} tone="text-emerald-600" />
        <Stat label="Delivery partner earning" value={money(summary.deliverymanEarning)} tone="text-orange-600" />
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
        <div className="flex gap-1 overflow-x-auto border-b border-zinc-200 p-2">
          {STATUS_TABS.map(([id, label]) => (
            <button key={id} type="button" onClick={() => { setStatus(id); setPage(1) }}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 text-xs font-bold ${status === id ? "bg-[var(--primary)] text-white" : "text-zinc-600 hover:bg-zinc-50"}`}>
              {label} ({id ? counts[id] || 0 : counts.all || 0})
            </button>
          ))}
        </div>
        {error && <p className="p-4 text-sm font-semibold text-red-600">{error} <button type="button" onClick={load} className="underline">Try again</button></p>}
        <div className={`overflow-x-auto ${loading && data ? "opacity-60" : ""}`}>
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 text-[10px] uppercase tracking-wider text-zinc-500">
              <tr>
                {["Order", "Date", "Store", "Customer", "Payment", "Status", "Item total", "Discount", "Tax", "Delivery", "Platform fee", "Order amount"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2.5 font-bold">{h}</th>)}
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 font-medium text-zinc-700">
              {rows.map((t, i) => (
                <tr key={t.id} className="hover:bg-zinc-50">
                  <td className="whitespace-nowrap px-3 py-2.5 font-bold text-slate-900">{t.orderId}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{dateText(t.createdAt)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{t.store}</td>
                  <td className="px-3 py-2.5">{t.customerName}</td>
                  <td className="px-3 py-2.5">{METHOD[t.paymentMethod] || t.paymentMethod || "-"}</td>
                  <td className="px-3 py-2.5"><Pill className={BADGE[t.status] || "bg-amber-50 text-amber-700"}>{String(t.status || "-").replace(/_/g, " ")}</Pill></td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(t.totalItemAmount)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(t.couponDiscount)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(t.vatTax)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(t.deliveryCharge)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(t.platformFee)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-bold text-slate-900">{money(t.orderAmount)}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={12} className="px-4 py-14 text-center text-sm font-semibold text-zinc-500">
                  {loading ? "Loading..." : "No transactions for these filters."}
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
