import { useCallback, useEffect, useMemo, useState } from "react"
import { Link } from "react-router-dom"
import { Download, Loader2, AlertTriangle } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { REAL, errText, money, card, Tabs, PageHead } from "@food/components/payouts/PayoutKit"
import { RangeBar, Stat, Table, Pager, CHANNEL, ymd, monthStart, day } from "@food/components/revenue/RevenueKit"

// GST report for filing (super admin collects the GST in the online payment flow). Every number is what was charged on
// each delivered order (revenue/services/gstReport.service.js): taxable value = food after coupon + handling charge; GST in
// CGST / SGST halves; packaging, delivery and platform fees were billed without GST and are shown apart.
const BASE = "/food/admin/gst-report"
const field = "h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold outline-none"
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` }
const PAGE = 50

const AMOUNTS = [
  { key: "invoices", label: "Invoices" },
  { key: "taxable", label: "Taxable value", money: true },
  { key: "cgst", label: "CGST", money: true },
  { key: "sgst", label: "SGST", money: true },
  { key: "tax", label: "Total GST", money: true },
  { key: "otherCharges", label: "Other charges (no GST)", money: true },
  { key: "invoiceValue", label: "Invoice value", money: true },
]

export default function GstReport() {
  const [mode, setMode] = useState("month")
  const [month, setMonth] = useState(thisMonth())
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(ymd(new Date()))
  const [franchiseId, setFranchiseId] = useState("")
  const [franchises, setFranchises] = useState([])
  const [tab, setTab] = useState("summary")
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [downloading, setDownloading] = useState(false)

  const params = useMemo(() => ({ ...(mode === "month" ? { month } : { from, to }), ...(franchiseId ? { franchiseId } : {}) }), [mode, month, from, to, franchiseId])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await adminClient.get(BASE, { ...REAL, params })
      const d = res?.data?.data || null
      setData(d)
      if (!franchiseId && d?.byStore) setFranchises((prev) => {
        const map = new Map(prev.map((f) => [f.id, f]))
        d.byStore.filter((s) => s.franchiseId).forEach((s) => map.set(s.franchiseId, { id: s.franchiseId, name: s.franchiseName || "Franchise" }))
        return [...map.values()]
      })
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setLoading(false)
    }
  }, [params, franchiseId])
  useEffect(() => { load() }, [load])
  useEffect(() => { setPage(1) }, [params, tab])

  const download = async () => {
    setDownloading(true)
    try {
      const res = await adminClient.get(BASE, { ...REAL, params: { ...params, format: "csv" }, responseType: "blob" })
      const url = window.URL.createObjectURL(new Blob([res.data], { type: "text/csv" }))
      const a = document.createElement("a")
      a.href = url
      a.download = `gst-report-${mode === "month" ? month : `${from}_to_${to}`}.csv`
      document.body.appendChild(a)
      a.click()
      a.remove()
      window.URL.revokeObjectURL(url)
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setDownloading(false)
    }
  }

  const t = data?.totals || {}
  const lines = tab === "refunded" ? data?.refunded?.lines || [] : data?.lines || []
  const pages = Math.max(1, Math.ceil(lines.length / PAGE))
  const lineCols = [
    { key: "invoiceNo", label: "Invoice no" },
    { key: "date", label: "Invoice date", render: (r) => day(r.date) },
    { key: "storeName", label: "Store", render: (r) => <span>{r.storeName}<span className="block text-[10px] text-zinc-400">{[r.city, r.state].filter(Boolean).join(", ")}</span></span> },
    { key: "franchiseName", label: "Franchise", render: (r) => <span>{r.franchiseName}<span className="block text-[10px] text-zinc-400">{r.franchiseGstin || "No GSTIN"}</span></span> },
    { key: "rate", label: "Rate", render: (r) => `${r.rate}%` },
    { key: "taxable", label: "Taxable", money: true },
    { key: "cgst", label: "CGST", money: true },
    { key: "sgst", label: "SGST", money: true },
    { key: "tax", label: "GST", money: true },
    { key: "otherCharges", label: "Other charges", money: true },
    { key: "invoiceValue", label: "Invoice value", money: true },
    { key: "payment", label: "Payment", render: (r) => CHANNEL[r.payment] || r.payment },
  ]

  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl mx-auto">
      <PageHead title="GST report" sub="GST charged on delivered orders, for filing. Download the CSV for your accountant." onRefresh={load} loading={loading} />

      <div className="flex flex-wrap items-end gap-2">
        <select className={field} value={mode} onChange={(e) => setMode(e.target.value)} aria-label="Period">
          <option value="month">One month</option>
          <option value="range">Date range</option>
        </select>
        {mode === "month" ? (
          <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">Month
            <input type="month" className={field} value={month} max={thisMonth()} onChange={(e) => e.target.value && setMonth(e.target.value)} />
          </label>
        ) : (
          <RangeBar from={from} to={to} onFrom={setFrom} onTo={setTo} />
        )}
        <select className={field} value={franchiseId} onChange={(e) => setFranchiseId(e.target.value)} aria-label="Franchise">
          <option value="">All franchises</option>
          {franchises.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
        </select>
        <button onClick={download} disabled={downloading || !data} className="h-10 px-3 rounded-xl bg-[var(--primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5">
          {downloading ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}Download CSV
        </button>
      </div>

      {data && (
        <div className={`${card} p-3 text-xs font-semibold text-zinc-700 dark:text-zinc-300 flex flex-wrap items-center gap-x-4 gap-y-1`}>
          <span>Supplier: {data.supplier?.name || "—"}</span>
          <span>GSTIN: {data.supplier?.gstin || <span className="text-amber-600 inline-flex items-center gap-1"><AlertTriangle size={12} />not set (<Link to="/food/superadmin/system/business-setup" className="underline">Business setup</Link>)</span>}</span>
          <span>SAC {data.sac} (restaurant service)</span>
          <span>Period: {day(data.period?.from)} to {day(data.period?.to)}</span>
        </div>
      )}

      {loading && !data ? (
        <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {AMOUNTS.map((a) => <Stat key={a.key} label={a.label} value={a.money ? Number(t[a.key] || 0) : String(t[a.key] || 0)} strong={a.key === "tax"} />)}
            <Stat label="Refunded orders (not counted)" value={String(data?.refunded?.count || 0)} hint={`GST on them ${money(data?.refunded?.tax)}`} />
          </div>
          <Tabs value={tab} onChange={setTab} tabs={[
            { id: "summary", label: "Summary" },
            { id: "invoices", label: "Invoices", count: data?.lines?.length || 0 },
            { id: "refunded", label: "Refunded", count: data?.refunded?.count || 0 },
          ]} />
          {tab === "summary" ? (
            <div className="space-y-3">
              <p className="text-xs font-bold text-zinc-500">By GST rate</p>
              <Table rows={data?.byRate} empty="No delivered orders in this period." columns={[{ key: "rate", label: "Rate", render: (r) => `${r.rate}%` }, ...AMOUNTS]} />
              <p className="text-xs font-bold text-zinc-500">By state (store location)</p>
              <Table rows={data?.byState} empty="No delivered orders in this period." columns={[{ key: "state", label: "State" }, ...AMOUNTS]} />
              <p className="text-xs font-bold text-zinc-500">By month</p>
              <Table rows={data?.byMonth} empty="No delivered orders in this period." columns={[{ key: "month", label: "Month" }, ...AMOUNTS]} />
              <p className="text-xs font-bold text-zinc-500">By store</p>
              <Table rows={data?.byStore} empty="No delivered orders in this period." columns={[
                { key: "storeName", label: "Store", render: (r) => <span>{r.storeName}<span className="block text-[10px] text-zinc-400">{r.state}</span></span> },
                { key: "franchiseName", label: "Franchise", render: (r) => <span>{r.franchiseName}<span className="block text-[10px] text-zinc-400">{r.franchiseGstin || "No GSTIN"}</span></span> },
                ...AMOUNTS,
              ]} />
            </div>
          ) : (
            <div className="space-y-2">
              {tab === "refunded" && <p className="text-xs text-zinc-500 font-medium">Delivered in this period, then fully refunded. Not counted in the totals above; your accountant may need a credit note for each.</p>}
              <Table rows={lines.slice((page - 1) * PAGE, page * PAGE)} columns={lineCols} empty={tab === "refunded" ? "No refunded orders." : "No delivered orders in this period."} />
              <Pager page={page} pages={pages} total={lines.length} onPage={setPage} />
            </div>
          )}
        </>
      )}
      <p className="text-[10px] text-zinc-400 font-medium">Dated by delivery. Taxable value = food after coupon discount + handling charge, exactly as GST was charged on the bill. CGST and SGST are half each. Packaging, delivery and platform fees were billed without GST and are shown as other charges. Check the treatment of those fees with your accountant before filing.</p>
    </div>
  )
}
