import { useEffect, useState } from "react"
import { ChevronLeft, ChevronRight, Download, FileSpreadsheet, FileText, Code, RefreshCw, RotateCcw, Loader2, Search } from "lucide-react"
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@food/components/ui/dropdown-menu"

// Shared pieces of the report pages: the date presets, the filter bar, a pager and the export menu.

export const fieldClass = "h-9 w-full rounded-lg border border-zinc-300 bg-white px-3 text-sm text-zinc-900 outline-none focus:border-[var(--primary)]"
export const labelClass = "block text-[11px] font-bold uppercase tracking-wide text-zinc-500 mb-1"
export const buttonClass = "inline-flex h-9 items-center gap-1.5 rounded-lg border border-zinc-300 bg-white px-3 text-sm font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"

// ── dates (India time, as YYYY-MM-DD) ──
const ymd = (d) => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(d)
const shift = (iso, days) => { const [y, m, d] = iso.split("-").map(Number); return ymd(new Date(Date.UTC(y, m - 1, d + days, 6))) }
export const PRESETS = [
  ["today", "Today"], ["yesterday", "Yesterday"], ["7d", "Last 7 days"], ["30d", "Last 30 days"],
  ["month", "This month"], ["lastMonth", "Last month"], ["all", "All time"], ["custom", "Custom range"],
]
/** A preset (or the custom from / to) -> { from, to } days; empty strings mean no limit. */
export function rangeOf(preset, custom = {}) {
  const today = ymd(new Date())
  const [y, m] = today.split("-").map(Number)
  const first = `${y}-${String(m).padStart(2, "0")}-01`
  switch (preset) {
    case "today": return { from: today, to: today }
    case "yesterday": return { from: shift(today, -1), to: shift(today, -1) }
    case "7d": return { from: shift(today, -6), to: today }
    case "30d": return { from: shift(today, -29), to: today }
    case "month": return { from: first, to: today }
    case "lastMonth": { const end = shift(first, -1); return { from: `${end.slice(0, 8)}01`, to: end } }
    case "custom": return { from: custom.from || "", to: custom.to || "" }
    default: return { from: "", to: "" }
  }
}
export const describeRange = (preset, { from, to }) =>
  preset === "all" ? "All time" : from && to ? (from === to ? from : `${from} to ${to}`) : from ? `From ${from}` : to ? `Until ${to}` : "All time"

export function useDebounced(value, ms = 400) {
  const [v, setV] = useState(value)
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t) }, [value, ms])
  return v
}

/** Date preset (+ custom days), zone, store and any extra selects. `filters` = { preset, from, to, zone, store, ...extra }. */
export function FilterBar({ filters, set, zones = [], stores = [], extra = [], search, onSearch, searchPlaceholder, onReset, busy }) {
  const bad = filters.preset === "custom" && filters.from && filters.to && filters.from > filters.to
  const shownStores = stores.filter((s) => !filters.zone || s.zoneId === filters.zone)
  return (
    <div className="rounded-xl border border-zinc-200 bg-white p-4 shadow-sm space-y-3">
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-6">
        <div>
          <label className={labelClass}>Date</label>
          <select className={fieldClass} value={filters.preset} onChange={(e) => set({ preset: e.target.value })}>
            {PRESETS.map(([id, label]) => <option key={id} value={id}>{label}</option>)}
          </select>
        </div>
        {filters.preset === "custom" && (
          <>
            <div><label className={labelClass}>From</label><input type="date" className={fieldClass} value={filters.from} max={filters.to || undefined} onChange={(e) => set({ from: e.target.value })} /></div>
            <div><label className={labelClass}>To</label><input type="date" className={fieldClass} value={filters.to} min={filters.from || undefined} onChange={(e) => set({ to: e.target.value })} /></div>
          </>
        )}
        <div>
          <label className={labelClass}>Zone</label>
          <select className={fieldClass} value={filters.zone} onChange={(e) => set({ zone: e.target.value, store: "" })}>
            <option value="">All zones</option>
            {zones.map((z) => <option key={z.id} value={z.id}>{z.name}</option>)}
          </select>
        </div>
        <div>
          <label className={labelClass}>Store</label>
          <select className={fieldClass} value={filters.store} onChange={(e) => set({ store: e.target.value })}>
            <option value="">All stores</option>
            {shownStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        </div>
        {extra.map((x) => (
          <div key={x.key}>
            <label className={labelClass}>{x.label}</label>
            <select className={fieldClass} value={filters[x.key]} onChange={(e) => set({ [x.key]: e.target.value })}>
              <option value="">{x.all}</option>
              {x.options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
            </select>
          </div>
        ))}
      </div>
      {bad && <p className="text-xs font-semibold text-red-600">The from date is after the to date.</p>}
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-[220px] flex-1">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input value={search} onChange={(e) => onSearch(e.target.value)} placeholder={searchPlaceholder} className={`${fieldClass} pl-9`} />
          {busy && <Loader2 size={14} className="absolute right-3 top-1/2 -translate-y-1/2 animate-spin text-zinc-400" />}
        </div>
        <button type="button" onClick={onReset} className={buttonClass}><RotateCcw size={14} /> Reset</button>
      </div>
    </div>
  )
}

export function Pager({ page, pages, total, pageSize, onPage }) {
  if (!total) return null
  const from = (page - 1) * pageSize + 1
  const to = Math.min(total, page * pageSize)
  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-zinc-200 px-4 py-3 text-xs font-semibold text-zinc-600">
      <span>Showing {from}-{to} of {total}</span>
      <div className="flex items-center gap-1">
        <button type="button" disabled={page <= 1} onClick={() => onPage(page - 1)} className={`${buttonClass} h-8 px-2`}><ChevronLeft size={14} /></button>
        <span className="px-2">Page {page} of {pages}</span>
        <button type="button" disabled={page >= pages} onClick={() => onPage(page + 1)} className={`${buttonClass} h-8 px-2`}><ChevronRight size={14} /></button>
      </div>
    </div>
  )
}

export function ExportMenu({ onExport, disabled }) {
  const items = [["csv", "CSV", FileText], ["excel", "Excel", FileSpreadsheet], ["pdf", "PDF", FileText], ["json", "JSON", Code]]
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <button type="button" disabled={disabled} className={buttonClass}><Download size={14} /> Export</button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-44 rounded-lg border border-zinc-200 bg-white shadow-lg z-50">
        {items.map(([id, label, Icon]) => (
          <DropdownMenuItem key={id} onClick={() => onExport(id)} className="cursor-pointer"><Icon className="mr-2 h-4 w-4" /> Export as {label}</DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function ReportHeader({ title, subtitle, onRefresh, refreshing, children }) {
  return (
    <div className="flex flex-col gap-3 border-b border-zinc-200 pb-3 md:flex-row md:items-center md:justify-between">
      <div>
        <h1 className="text-xl font-bold text-black">{title}</h1>
        <p className="mt-0.5 text-xs text-zinc-600">{subtitle}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={onRefresh} title="Reload" className={buttonClass}><RefreshCw size={14} className={refreshing ? "animate-spin" : ""} /></button>
        {children}
      </div>
    </div>
  )
}

export const Stat = ({ label, value, hint, tone = "text-slate-900" }) => (
  <div className="rounded-xl border border-zinc-200 bg-white px-4 py-3 shadow-sm">
    <p className="text-xs font-semibold text-zinc-500">{label}</p>
    <p className={`mt-1 truncate text-lg font-bold ${tone}`}>{value}</p>
    {hint && <p className="mt-0.5 truncate text-[11px] text-zinc-500">{hint}</p>}
  </div>
)

export const Pill = ({ children, className = "" }) => (
  <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-bold ${className}`}>{children}</span>
)
