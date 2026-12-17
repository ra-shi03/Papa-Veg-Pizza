import { useCallback, useEffect, useMemo, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { adminAPI } from "@food/api"
import { useCurrency } from "@food/utils/useCurrency"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@food/components/ui/dialog"
import { exportReportsToCSV, exportReportsToExcel, exportReportsToPDF, exportReportsToJSON } from "@food/components/admin/reports/reportsExportUtils"
import { FilterBar, Pager, ExportMenu, ReportHeader, Stat, rangeOf, describeRange, useDebounced, buttonClass } from "./reportKit"

const START = { preset: "month", from: "", to: "", zone: "", store: "" }
const dateText = (v) => (v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "-")

// Tax collected on delivered orders, per store, with each store's orders one click away.
export default function TaxReport() {
  const { money } = useCurrency()
  const [filters, setFilters] = useState(START)
  const [searchText, setSearchText] = useState("")
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [open, setOpen] = useState(null) // { id, name }
  const [detail, setDetail] = useState(null)
  const [detailLoading, setDetailLoading] = useState(false)
  const search = useDebounced(searchText.trim())
  const range = useMemo(() => rangeOf(filters.preset, filters), [filters])
  const rangeBad = range.from && range.to && range.from > range.to

  const params = useCallback((extra = {}) => ({
    from: range.from || undefined, to: range.to || undefined, zone: filters.zone || undefined, store: filters.store || undefined, search: search || undefined, ...extra,
  }), [range, filters.zone, filters.store, search])

  const load = useCallback(async () => {
    if (rangeBad) return
    setLoading(true)
    try {
      const res = await adminAPI.getTaxReport(params({ page, pageSize: 25 }))
      setData(res?.data?.data || null)
      setError("")
    } catch (e) {
      setError(e?.response?.data?.message || "Could not load the tax report.")
    } finally {
      setLoading(false)
    }
  }, [params, page, rangeBad])
  useEffect(() => { load() }, [load])

  const change = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1) }
  const reset = () => { setFilters(START); setSearchText(""); setPage(1) }

  const openStore = async (row) => {
    setOpen({ id: row.id, name: row.incomeSource }); setDetail(null); setDetailLoading(true)
    try {
      const res = await adminAPI.getTaxReportDetail(row.id, { from: range.from || undefined, to: range.to || undefined })
      setDetail(res?.data?.data || null)
    } catch {
      toast.error("Could not load this store's orders.")
      setOpen(null)
    } finally {
      setDetailLoading(false)
    }
  }

  const exportAll = async (format) => {
    try {
      const res = await adminAPI.getTaxReport(params({ page: 1, pageSize: 5000 }))
      const rows = res?.data?.data?.reports || []
      if (!rows.length) return toast.info("Nothing to export for these filters.")
      const headers = [
        { key: "sl", label: "SL" }, { key: "incomeSource", label: "Store" }, { key: "city", label: "City" }, { key: "orderCount", label: "Orders" },
        { key: "itemTotal", label: "Item Total" }, { key: "taxRate", label: "Tax Rate %" }, { key: "totalTax", label: "Tax Collected" }, { key: "totalIncome", label: "Order Value" },
      ]
      if (format === "csv") exportReportsToCSV(rows, headers, "tax_report")
      else if (format === "excel") exportReportsToExcel(rows, headers, "tax_report")
      else if (format === "pdf") exportReportsToPDF(rows, headers, "tax_report", "Tax Report")
      else exportReportsToJSON(rows, "tax_report")
    } catch {
      toast.error("Could not export the report.")
    }
  }

  const stats = data?.stats || {}
  const rows = data?.reports || []

  return (
    <div className="mx-auto w-full max-w-7xl space-y-4 p-3 pb-12 md:p-4">
      <ReportHeader title="Tax Report" subtitle={`Tax collected on delivered orders, store by store. ${describeRange(filters.preset, range)}.`} onRefresh={load} refreshing={loading}>
        <ExportMenu onExport={exportAll} disabled={!rows.length} />
      </ReportHeader>

      <FilterBar filters={filters} set={change} zones={data?.filters?.zones} stores={data?.filters?.stores}
        search={searchText} onSearch={(v) => { setSearchText(v); setPage(1) }} searchPlaceholder="Search by store name or city" onReset={reset} busy={loading && !!data} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Tax collected" value={money(stats.totalTax)} tone="text-emerald-600" />
        <Stat label="Order value" value={money(stats.totalIncome)} />
        <Stat label="Item total" value={money(stats.itemTotal)} hint="before tax and fees" />
        <Stat label="Delivered orders" value={stats.orders || 0} />
        <Stat label="Stores" value={stats.stores || 0} />
      </div>

      <div className="overflow-hidden rounded-xl border border-zinc-200 bg-white shadow-sm">
        {error && <p className="p-4 text-sm font-semibold text-red-600">{error} <button type="button" onClick={load} className="underline">Try again</button></p>}
        <div className={`overflow-x-auto ${loading && data ? "opacity-60" : ""}`}>
          <table className="w-full text-left text-xs">
            <thead className="bg-zinc-50 text-[10px] uppercase tracking-wider text-zinc-500">
              <tr>{["Store", "Orders", "Item total", "Tax rate", "Tax collected", "Order value", ""].map((h) => <th key={h} className="whitespace-nowrap px-3 py-2.5 font-bold">{h}</th>)}</tr>
            </thead>
            <tbody className="divide-y divide-zinc-100 font-medium text-zinc-700">
              {rows.map((r) => (
                <tr key={String(r.id)} className="hover:bg-zinc-50">
                  <td className="px-3 py-2.5"><p className="whitespace-nowrap font-bold text-slate-900">{r.incomeSource}</p>{r.city && <p className="text-[11px] text-zinc-500">{r.city}</p>}</td>
                  <td className="px-3 py-2.5">{r.orderCount}</td>
                  <td className="whitespace-nowrap px-3 py-2.5">{money(r.itemTotal)}</td>
                  <td className="px-3 py-2.5">{r.taxRate}%</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-bold text-emerald-700">{money(r.totalTax)}</td>
                  <td className="whitespace-nowrap px-3 py-2.5 font-bold text-slate-900">{money(r.totalIncome)}</td>
                  <td className="px-3 py-2.5 text-right"><button type="button" onClick={() => openStore(r)} className="text-xs font-bold text-[var(--primary)] hover:underline">View orders</button></td>
                </tr>
              ))}
              {!rows.length && (
                <tr><td colSpan={7} className="px-4 py-14 text-center text-sm font-semibold text-zinc-500">
                  {loading ? "Loading..." : "No delivered orders for these filters."}
                  {!loading && <button type="button" onClick={reset} className={`${buttonClass} mx-auto mt-3`}>Reset filters</button>}
                </td></tr>
              )}
            </tbody>
          </table>
        </div>
        {data && <Pager page={data.page} pages={data.pages} total={data.total} pageSize={data.pageSize} onPage={setPage} />}
      </div>

      <Dialog open={!!open} onOpenChange={(v) => !v && setOpen(null)}>
        <DialogContent className="max-w-2xl bg-white">
          <DialogHeader><DialogTitle>{open?.name} · {describeRange(filters.preset, range)}</DialogTitle></DialogHeader>
          {detailLoading || !detail ? (
            <div className="flex justify-center py-10"><Loader2 className="animate-spin text-zinc-400" /></div>
          ) : (
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2 text-center text-xs font-semibold">
                <div className="rounded-lg bg-zinc-50 p-2"><p className="text-zinc-500">Orders</p><p className="text-base font-bold">{detail.orders.length}</p></div>
                <div className="rounded-lg bg-zinc-50 p-2"><p className="text-zinc-500">Tax collected</p><p className="text-base font-bold text-emerald-700">{money(detail.totalTax)}</p></div>
                <div className="rounded-lg bg-zinc-50 p-2"><p className="text-zinc-500">Order value</p><p className="text-base font-bold">{money(detail.totalAmount)}</p></div>
              </div>
              <div className="max-h-80 overflow-y-auto rounded-lg border border-zinc-200">
                <table className="w-full text-left text-xs">
                  <thead className="sticky top-0 bg-zinc-50 text-[10px] uppercase tracking-wider text-zinc-500"><tr>{["Order", "Date", "Item total", "Tax", "Order value"].map((h) => <th key={h} className="px-3 py-2 font-bold">{h}</th>)}</tr></thead>
                  <tbody className="divide-y divide-zinc-100 font-medium">
                    {detail.orders.map((o) => (
                      <tr key={String(o.id)}><td className="px-3 py-2 font-bold text-slate-900">{o.orderId}</td><td className="whitespace-nowrap px-3 py-2">{dateText(o.date)}</td><td className="px-3 py-2">{money(o.itemTotal)}</td><td className="px-3 py-2">{money(o.taxAmount)}</td><td className="px-3 py-2 font-bold">{money(o.totalAmount)}</td></tr>
                    ))}
                    {!detail.orders.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-zinc-500">No delivered orders in this period.</td></tr>}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}
