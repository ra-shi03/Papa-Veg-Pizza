import { useCallback, useEffect, useState } from "react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { REAL, errText, card, money } from "@food/components/payouts/PayoutKit"
import { ymd, monthStart } from "@food/components/revenue/RevenueKit"

// Shared pieces of the Cash Flow pages (store manager, franchise admin, super admin). Cash flow (2026-12-26): on a cash
// order the rider keeps their own pay out of the cash and pays the super admin the rest; payments clear the oldest
// orders first. Every amount comes from the server (modules/food/cashflow); these screens only show it.

export const CASH_STATUS = {
  paid: { label: "Paid to company", cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-900" },
  part_paid: { label: "Part paid", cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-900" },
  pending: { label: "With rider", cls: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-900" },
  nothing_due: { label: "Nothing due", cls: "bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700" },
}

export function CashStatus({ status, pending }) {
  const s = CASH_STATUS[status] || CASH_STATUS.pending
  return (
    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${s.cls}`}>
      {s.label}{status === "part_paid" && pending ? ` · ${money(pending)} left` : ""}
    </span>
  )
}

const field = "h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold outline-none"

export function StatusFilter({ value, onChange }) {
  return (
    <select className={field} value={value} onChange={(e) => onChange(e.target.value)} aria-label="Payment state">
      <option value="">All cash orders</option>
      <option value="pending">Still with riders</option>
      <option value="paid">Paid to company</option>
    </select>
  )
}

export const riderCell = (r) => (
  <span>{r.rider?.name || "Rider"}{r.rider?.phone ? <span className="block text-[10px] text-zinc-400">{r.rider.phone}</span> : null}</span>
)

/** Cash orders out for delivery now: the cash riders are about to collect. */
export function CarryingNow({ carrying, showStore = false }) {
  if (!carrying?.orders) return null
  return (
    <div className={`${card} p-3 space-y-2`}>
      <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">
        Out for delivery now · {carrying.orders} cash order(s) · {money(carrying.collect)} to collect · {money(carrying.payable)} to come to the company
      </p>
      <div className="flex flex-wrap gap-2">
        {carrying.list?.map((o) => (
          <span key={o.id} className="text-[11px] font-semibold px-2 py-1 rounded-lg bg-zinc-50 dark:bg-zinc-800 border border-zinc-200 dark:border-zinc-700">
            #{o.orderId} · {o.rider?.name}{showStore && o.storeName ? ` · ${o.storeName}` : ""} · {money(o.collected)}
          </span>
        ))}
      </div>
    </div>
  )
}

/** Loads a cash flow page: range, filters and paging live here. */
export function useCashFlow(base, extra = {}) {
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(ymd(new Date()))
  const [status, setStatus] = useState("")
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const extraKey = JSON.stringify(extra)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = { from, to, page, ...(status ? { status } : {}), ...JSON.parse(extraKey) }
      const res = await adminClient.get(base, { ...REAL, params })
      setData(res?.data?.data || null)
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setLoading(false)
    }
  }, [base, from, to, page, status, extraKey])
  useEffect(() => { load() }, [load])
  useEffect(() => { setPage(1) }, [from, to, status, extraKey])
  return { from, setFrom, to, setTo, status, setStatus, page, setPage, data, loading, load }
}

export const FOOTNOTE = "Cash orders delivered since riders started keeping their pay out of the cash (26 Dec 2026), by delivery date. A rider's payments clear their oldest cash orders first."
