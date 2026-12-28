import { useCallback, useEffect, useState } from "react"
import { useNavigate } from "react-router-dom"
import { ArrowLeft, ChevronRight, Loader2, ReceiptIndianRupee, RefreshCw, Wallet, CreditCard } from "lucide-react"
import useAppBackNavigation from "@food/hooks/useAppBackNavigation"
import { userAPI } from "@food/api"
import { destinationLabel, errorText, refundStatusOf, refundWhen, rupees } from "./refundUi"

const PAGE_SIZE = 20
const FILTERS = [
  { key: "", label: "All" },
  { key: "open", label: "Open" },
  { key: "closed", label: "Closed" },
]

// Profile > My refunds: every refund the customer asked for (and automatic ones, e.g. on a cancelled prepaid order),
// newest first, with what happened to it. Asking is done from the order's details.
export default function MyRefunds() {
  const navigate = useNavigate()
  const goBack = useAppBackNavigation()
  const [filter, setFilter] = useState("")
  const [rows, setRows] = useState([])
  const [page, setPage] = useState(1)
  const [totalPages, setTotalPages] = useState(1)
  const [loading, setLoading] = useState(true)
  const [more, setMore] = useState(false)
  const [error, setError] = useState("")

  const load = useCallback(async (nextPage = 1) => {
    if (nextPage === 1) setLoading(true)
    else setMore(true)
    setError("")
    try {
      const res = await userAPI.listRefunds({ page: nextPage, limit: PAGE_SIZE, ...(filter ? { status: filter } : {}) })
      const d = res?.data?.data || {}
      const list = Array.isArray(d.refunds) ? d.refunds : []
      setRows((prev) => (nextPage === 1 ? list : [...prev, ...list]))
      setPage(nextPage)
      setTotalPages(Number(d.totalPages) || 1)
    } catch (err) {
      setError(errorText(err, "Could not load your refunds"))
    } finally {
      setLoading(false)
      setMore(false)
    }
  }, [filter])

  useEffect(() => {
    load(1)
  }, [load])

  return (
    <div className="min-h-screen bg-gray-50 pb-10 dark:bg-[#0a0a0a]">
      <div className="sticky top-0 z-20 flex items-center gap-3 border-b border-gray-100 bg-white/95 px-4 py-3 backdrop-blur dark:border-gray-800 dark:bg-[#121212]/95">
        <button type="button" onClick={goBack} aria-label="Back" className="-ml-1 rounded-full p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800">
          <ArrowLeft className="h-5 w-5 text-gray-700 dark:text-gray-300" />
        </button>
        <h1 className="flex-1 text-base font-bold text-gray-900 dark:text-gray-100">My refunds</h1>
        <button type="button" onClick={() => load(1)} aria-label="Refresh" className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800">
          <RefreshCw className="h-4 w-4" />
        </button>
      </div>

      <div className="flex gap-2 px-4 pt-3">
        {FILTERS.map((f) => (
          <button
            key={f.key || "all"}
            type="button"
            onClick={() => setFilter(f.key)}
            className={`rounded-full px-3.5 py-1.5 text-xs font-bold active:scale-95 ${filter === f.key ? "bg-[var(--primary)] text-white" : "bg-white text-gray-600 shadow-sm dark:bg-[#161616] dark:text-gray-300"}`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="space-y-3 px-4 pt-3">
        {loading && (
          <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-[var(--primary)]" /></div>
        )}
        {!loading && error && (
          <div className="rounded-2xl bg-white p-6 text-center shadow-sm dark:bg-[#121212]">
            <p className="text-sm text-gray-600 dark:text-gray-300">{error}</p>
            <button type="button" onClick={() => load(1)} className="mt-3 rounded-xl border border-[var(--primary)] px-4 py-2 text-xs font-bold text-[var(--primary)]">Try again</button>
          </div>
        )}
        {!loading && !error && rows.length === 0 && (
          <div className="rounded-2xl bg-white p-8 text-center shadow-sm dark:bg-[#121212]">
            <ReceiptIndianRupee className="mx-auto h-10 w-10 text-gray-300" />
            <p className="mt-3 text-sm font-bold text-gray-800 dark:text-gray-100">No refunds {filter === "open" ? "in progress" : filter === "closed" ? "closed yet" : "yet"}</p>
            <p className="mt-1 text-xs text-gray-500">To ask for one, open the order in My Orders and tap Request a refund.</p>
            <button type="button" onClick={() => navigate("/user/orders")} className="mt-4 rounded-xl bg-[var(--primary)] px-4 py-2 text-xs font-bold text-white">My orders</button>
          </div>
        )}
        {!loading && !error && rows.map((r) => {
          const st = refundStatusOf(r.status)
          const Icon = r.destination === "source" ? CreditCard : Wallet
          return (
            <button
              key={r.id}
              type="button"
              onClick={() => r.orderId && navigate(`/user/orders/${encodeURIComponent(r.orderId)}/details`)}
              className="w-full rounded-2xl bg-white p-4 text-left shadow-sm active:scale-[0.99] dark:bg-[#121212]"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-lg font-extrabold text-gray-900 dark:text-gray-100">{rupees(r.amount)}</p>
                  <p className="truncate text-xs text-gray-500">Order #{r.orderNumber || r.orderId}{r.orderTotal ? ` · total ${rupees(r.orderTotal)}` : ""}</p>
                </div>
                <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${st.chip}`}>{st.label}</span>
              </div>
              {r.reason && <p className="mt-2 line-clamp-2 text-sm text-gray-700 dark:text-gray-200">{r.reason}</p>}
              {r.status === "rejected" && r.rejectionReason && (
                <p className="mt-2 rounded-xl bg-red-50 p-2.5 text-xs text-red-700 dark:bg-red-900/10 dark:text-red-400">Reason: {r.rejectionReason}</p>
              )}
              {r.status === "failed" && (
                <p className="mt-2 rounded-xl bg-red-50 p-2.5 text-xs text-red-700 dark:bg-red-900/10 dark:text-red-400">The payment did not go through. Our team will retry it or contact you.</p>
              )}
              <div className="mt-3 flex items-center justify-between text-[11px] text-gray-500">
                <span className="flex items-center gap-1.5"><Icon className="h-3.5 w-3.5" /> {destinationLabel(r.destination)}</span>
                <span className="flex items-center gap-1">
                  {r.status === "processed" && r.processedAt ? `Refunded ${refundWhen(r.processedAt)}` : `Asked ${refundWhen(r.createdAt)}`}
                  <ChevronRight className="h-3.5 w-3.5" />
                </span>
              </div>
            </button>
          )
        })}
        {!loading && !error && page < totalPages && (
          <button type="button" onClick={() => load(page + 1)} disabled={more} className="flex w-full items-center justify-center gap-2 rounded-xl border border-gray-200 py-2.5 text-xs font-bold text-gray-600 dark:border-gray-700 dark:text-gray-300">
            {more && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Show more
          </button>
        )}
      </div>
    </div>
  )
}
