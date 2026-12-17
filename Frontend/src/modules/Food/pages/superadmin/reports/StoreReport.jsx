import { useCallback, useEffect, useMemo, useState } from "react"
import { Star } from "lucide-react"
import { toast } from "sonner"
import { adminAPI } from "@food/api"
import { useCurrency } from "@food/utils/useCurrency"
import { exportReportsToCSV, exportReportsToExcel, exportReportsToPDF, exportReportsToJSON } from "@food/components/admin/reports/reportsExportUtils"
import { FilterBar, Pager, ExportMenu, ReportHeader, Stat, Pill, rangeOf, describeRange, useDebounced, buttonClass } from "./reportKit"

const START = { preset: "month", from: "", to: "", zone: "", store: "", all: "", sort: "" }
const STATUS_TONE = { active: "bg-emerald-50 text-emerald-700" }

// How each store is doing in the chosen period: delivered orders and their value, discounts, commission, tax, ratings.
export default function StoreReport() {
  const { money } = useCurrency()
  const [filters, setFilters] = useState(START)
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
    all: filters.all || undefined, sort: filters.sort || undefined, search: search || undefined, ...extra,
  }), [range, filters.zone, filters.store, filters.all, filters.sort, search])

  const load = useCallback(async () => {
    if (rangeBad) return
    setLoading(true)
    try {
      const res = await adminAPI.getStoreReport(params({ page, pageSize: 25 }))
      setData(res?.data?.data || null)
      setError("")
    } catch (e) {
      setError(e?.response?.data?.message || "Could not load the store report.")
    } finally {
      setLoading(false)
    }
  }, [params, page, rangeBad])
  useEffect(() => { load() }, [load])

  const change = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1) }
  const reset = () => { setFilters(START); setSearchText(""); setPage(1) }

  const exportAll = async (format) => {
    try {
      const res = await adminAPI.getStoreReport(params({ page: 1, pageSize: 5000 }))
      const rows = res?.data?.data?.stores || []
      if (!rows.length) return toast.info("Nothing to export for these filters.")
      const headers = [
        { key: "sl", label: "SL" }, { key: "storeName", label: "Store" }, { key: "city", label: "City" }, { key: "status", label: "Status" }, { key: "totalFood", label: "Menu Items" },
        { key: "totalOrder", label: "Orders" }, { key: "totalOrderAmount", label: "Order Amount" }, { key: "totalDiscountGiven", label: "Discount Given" },
        { key: "totalAdminCommission", label: "Commission" }, { key: "totalVATTAX", label: "VAT/Tax" }, { key: "averageRatings", label: "Average Rating" }, { key: "reviews", label: "Reviews" },
      ]
      if (format === "csv") exportReportsToCSV(rows, headers, "store_report")
      else if (format === "excel") exportReportsToExcel(rows, headers, "store_report")
      else if (format === "pdf") exportReportsToPDF(rows, headers, "store_report", "Store Report")
      else exportReportsToJSON(rows, "store_report")
    } catch {
      toast.error("Could not export the report.")
    }
  }

  const summary = data?.summary || {}
  const rows = data?.stores || []

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-3 pb-12 md:p-4">
      <ReportHeader title="Store Report" subtitle={`How each store is doing: delivered orders, money, commission, tax and ratings. ${describeRange(filters.preset, range)}.`} onRefresh={load} refreshing={loading}>
        <ExportMenu onExport={exportAll} disabled={!rows.length} />
      </ReportHeader>

      <FilterBar filters={filters} set={change} zones={data?.filters?.zones} stores={data?.filters?.stores}
        extra={[
          { key: "all", label: "Store status", all: "All stores", options: [{ id: "active", name: "Active" }, { id: "inactive", name: "Inactive / pending" }] },
          { key: "sort", label: "Sort by", all: "Order value", options: [{ id: "orders", name: "Orders" }, { id: "rating", name: "Rating" }, { id: "name", name: "Name (A-Z)" }] },
        ]}
        search={searchText} onSearch={(v) => { setSearchText(v); setPage(1) }} searchPlaceholder="Search by store name, city or code" onReset={reset} busy={loading && !!data} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-6">
        <Stat label="Stores" value={data?.total ?? 0} hint={`${summary.activeStores || 0} active`} />
        <Stat label="Delivered orders" value={summary.totalOrders || 0} />
        <Stat label="Order value" value={money(summary.totalAmount)} tone="text-emerald-600" />
        <Stat label="Commission" value={money(summary.totalCommission)} tone="text-violet-600" />
        <Stat label="Tax" value={money(summary.totalTax)} />
        <Stat label="Average rating" value={`${Number(summary.averageRating || 0).toFixed(1)} ★`} hint={`${money(summary.totalDiscount)} discounts`} tone="text-amber-500" />
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
        {error && <p className="p-4 text-sm font-semibold text-red-600">{error} <button type="button" onClick={load} className="underline">Try again</button></p>}
        <div className={`overflow-x-auto ${loading && data ? "opacity-60" : ""}`}>
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 text-[10px] uppercase tracking-wider text-zinc-500">
              <tr>{["Store", "Zone", "Status", "Menu items", "Orders", "Order amount", "Discount", "Commission", "Tax", "Rating"].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2.5 font-bold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 font-medium text-zinc-700">
              {rows.map((r) => (
                <tr key={r._id} className="hover:bg-zinc-50">
                  <td className="px-3 py-2.5"><p className="whitespace-nowrap font-bold text-slate-900">{r.storeName}</p><p className="text-[11px] text-zinc-500">{[r.code, r.city].filter(Boolean).join(" · ")}</p></td>
                  <td className="px-3 py-2.5"><p className="whitespace-nowrap font-semibold text-slate-900">{r.zoneName || "Not assigned"}</p>{r.area && <p className="text-[11px] text-zinc-500">{r.area}</p>}</td>
                  <td className="px-3 py-2.5"><Pill className={STATUS_TONE[r.status] || "bg-amber-50 text-amber-700"}>{r.status}</Pill></td>
                  <td className="px-3 py-2.5">{r.totalFood}</td>
                  <td className="px-3 py-2.5 font-bold text-slate-900">{r.totalOrder}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-bold text-slate-900">{money(r.totalOrderAmount)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(r.totalDiscountGiven)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(r.totalAdminCommission)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(r.totalVATTAX)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{r.reviews ? <span className="inline-flex items-center gap-1 font-bold"><Star size={12} className="fill-amber-400 text-amber-400" />{r.averageRatings.toFixed(1)} <span className="font-medium text-zinc-500">({r.reviews})</span></span> : <span className="text-zinc-400">No ratings</span>}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={10} className="px-4 py-14 text-center text-sm font-semibold text-zinc-500">
                  {loading ? "Loading..." : "No stores for these filters."}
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
