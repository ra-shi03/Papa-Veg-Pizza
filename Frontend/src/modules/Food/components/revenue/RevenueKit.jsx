import { ChevronLeft, ChevronRight } from "lucide-react"
import { card, money } from "@food/components/payouts/PayoutKit"

// Shared pieces of the Revenue pages (super admin and franchise admin). Every amount comes from the server
// (revenue/services/orderSplit.js); these screens only show it.

export const CHANNEL = {
  online: "Paid online",
  cod_online: "COD, paid online (QR)",
  wallet: "Wallet",
  cash: "COD, cash",
}

const field = "h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold outline-none"
const pad = (n) => String(n).padStart(2, "0")
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
export const monthStart = () => { const d = new Date(); return ymd(new Date(d.getFullYear(), d.getMonth(), 1)) }
export const day = (v) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "")

/** From / to dates, and an optional select (franchise or store). */
export function RangeBar({ from, to, onFrom, onTo, options, optionValue, onOption, optionLabel = "All" }) {
  return (
    <div className="flex flex-wrap items-end gap-2">
      <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">From
        <input type="date" className={field} value={from} max={to} onChange={(e) => onFrom(e.target.value)} />
      </label>
      <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">To
        <input type="date" className={field} value={to} min={from} onChange={(e) => onTo(e.target.value)} />
      </label>
      {options && (
        <select className={field} value={optionValue} onChange={(e) => onOption(e.target.value)} aria-label={optionLabel}>
          <option value="">{optionLabel}</option>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
      )}
    </div>
  )
}

export function Stat({ label, value, hint, strong = false }) {
  return (
    <div className={`${card} p-3`}>
      <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</span>
      <span className={`text-xl font-black ${strong ? "text-[var(--primary)]" : "text-zinc-900 dark:text-zinc-100"}`}>{typeof value === "number" ? money(value) : value}</span>
      {hint && <span className="block text-[10px] text-zinc-400 font-medium">{hint}</span>}
    </div>
  )
}

/** A table of rows: columns = [{ key, label, money?, render? }]. */
export function Table({ columns, rows, empty = "No orders in this range." }) {
  if (!rows?.length) return <p className={`${card} py-12 text-center text-xs font-semibold text-zinc-400`}>{empty}</p>
  return (
    <div className={`${card} overflow-x-auto`}>
      <table className="w-full text-xs">
        <thead>
          <tr className="text-left text-[10px] uppercase tracking-wider text-zinc-400">
            {columns.map((c) => <th key={c.key} className={`px-4 py-2 whitespace-nowrap ${c.money ? "text-right" : ""}`}>{c.label}</th>)}
          </tr>
        </thead>
        <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
          {rows.map((r, i) => (
            <tr key={r.id || r.storeId || r.franchiseId || i} className="font-semibold text-zinc-800 dark:text-zinc-200">
              {columns.map((c) => (
                <td key={c.key} className={`px-4 py-2 whitespace-nowrap ${c.money ? "text-right" : ""}`}>
                  {c.render ? c.render(r) : c.money ? money(r[c.key]) : r[c.key]}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function Pager({ page, pages, total, onPage }) {
  if (!(pages > 1)) return total ? <p className="text-[11px] text-zinc-400 font-medium">{total} orders</p> : null
  return (
    <div className="flex items-center gap-2 text-xs font-bold text-zinc-600 dark:text-zinc-300">
      <button disabled={page <= 1} onClick={() => onPage(page - 1)} className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 disabled:opacity-40 cursor-pointer"><ChevronLeft size={14} /></button>
      Page {page} of {pages} · {total} orders
      <button disabled={page >= pages} onClick={() => onPage(page + 1)} className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 disabled:opacity-40 cursor-pointer"><ChevronRight size={14} /></button>
    </div>
  )
}

export const ruleText = (rule) => (!rule ? "older rule" : rule.type === "percent" ? `${rule.value}%` : `₹${rule.value} fixed`)
export const kindText = (k) => (k === "cancelled" ? "Cancelled (fee kept)" : "Delivered")
