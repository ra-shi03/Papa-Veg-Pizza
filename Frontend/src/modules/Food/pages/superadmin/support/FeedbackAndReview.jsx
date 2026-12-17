import { useCallback, useEffect, useState } from "react"
import { adminClient } from "@/services/api/axios"
import OverviewPage, { day, errText } from "../../franchise-admin/shared/OverviewPage"

const selectClass = "h-9 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs font-semibold outline-none"

// Real ratings customers gave: stores and delivery riders. View only (the store manager replies to store reviews).
export default function FeedbackAndReview() {
  const [tab, setTab] = useState("store")
  const [data, setData] = useState({ store: [], rider: [], totals: {}, summary: {} })
  const [franchiseId, setFranchiseId] = useState("")
  const [storeId, setStoreId] = useState("")
  const [options, setOptions] = useState({ franchises: [], stores: [] })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = { limit: 1000, ...(franchiseId ? { franchiseId } : {}), ...(storeId ? { storeId } : {}) }
      const [s, d] = await Promise.all([
        adminClient.get("/food/admin/stores/reviews", { params }),
        adminClient.get("/food/admin/delivery/reviews", { params }),
      ])
      setOptions(s?.data?.data?.filters || { franchises: [], stores: [] })
      const map = (r, subject) => ({ ...r, _id: `${r.orderId}-${r.sl}`, subject, stars: String(Math.round(r.rating)) })
      const store = (s?.data?.data?.reviews || []).map((r) => map(r, r.store))
      const rider = (d?.data?.data?.reviews || []).map((r) => map(r, r.deliveryman))
      setData({ store, rider, totals: { store: s?.data?.data?.total || 0, rider: d?.data?.data?.total || 0 }, summary: { store: s?.data?.data?.summary, rider: d?.data?.data?.summary } })
      setError("")
    } catch (e) {
      setError(errText(e))
    } finally {
      setLoading(false)
    }
  }, [franchiseId, storeId])
  useEffect(() => { load() }, [load])

  const rows = data[tab]
  const stats = data.summary[tab] || { count: 0, average: 0, stars: {} }
  return (
    <OverviewPage
      title="Feedback & Reviews" subtitle={`Ratings customers gave after their orders. Average ${Number(stats.average).toFixed(1)} from ${stats.count} ${stats.count === 1 ? "rating" : "ratings"}.${stats.count > rows.length ? ` Showing the latest ${rows.length}.` : ""}`}
      query={{ data: {}, loading, error, load }} rows={rows} searchKeys={["customer", "subject", "review", "orderId", "store", "franchise"]} empty="No ratings yet."
      filter={{ key: "stars", label: "All ratings", options: ["5", "4", "3", "2", "1"] }}
      summary={
        <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <select value={franchiseId} onChange={(e) => { setFranchiseId(e.target.value); setStoreId("") }} className={selectClass}>
            <option value="">All franchises</option>
            {options.franchises.map((f) => <option key={f.id} value={f.id}>{f.name}</option>)}
          </select>
          <select value={storeId} onChange={(e) => setStoreId(e.target.value)} className={selectClass}>
            <option value="">All stores</option>
            {options.stores.filter((st) => !franchiseId || st.franchiseId === franchiseId).map((st) => <option key={st.id} value={st.id}>{st.name}</option>)}
          </select>
        </div>
        <div className="flex gap-2">
          {[["store", "Store reviews"], ["rider", "Delivery partner reviews"]].map(([id, label]) => (
            <button key={id} onClick={() => setTab(id)} className={`px-3 py-2 rounded-xl text-xs font-bold cursor-pointer border ${tab === id ? "bg-[var(--primary)] text-white border-transparent" : "border-zinc-200 dark:border-zinc-800"}`}>
              {label} ({data.totals[id] || 0})
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 rounded-xl border border-zinc-200 dark:border-zinc-800 px-4 py-3">
          <div className="pr-4 border-r border-zinc-200 dark:border-zinc-800">
            <p className="text-2xl font-black leading-none">{Number(stats.average).toFixed(1)} <span className="text-amber-500">★</span></p>
            <p className="text-[11px] font-semibold text-zinc-500 mt-1">{stats.count} ratings</p>
          </div>
          {[5, 4, 3, 2, 1].map((n) => (
            <div key={n} className="flex items-center gap-2 text-xs font-bold">
              <span className="w-6">{n} ★</span>
              <span className="h-1.5 w-24 rounded-full bg-zinc-100 dark:bg-zinc-800 overflow-hidden"><span className="block h-full bg-amber-400" style={{ width: `${stats.count ? ((stats.stars?.[n] || 0) / stats.count) * 100 : 0}%` }} /></span>
              <span className="w-8 text-zinc-500">{stats.stars?.[n] || 0}</span>
            </div>
          ))}
        </div>
        </div>
      }
      columns={[
        { title: "Franchise", key: "franchise" }, { title: "Store", key: "store" },
        ...(tab === "rider" ? [{ title: "Delivery partner", key: "subject" }] : []), { title: "Customer", key: "customer" }, { title: "Order", key: "orderId" },
        { title: "Rating", render: (r) => <span className="text-amber-500 font-black">{"★".repeat(Math.round(r.rating))}</span> },
        { title: "Comment", render: (r) => <span className="block max-w-md">{r.review || "-"}</span> },
        { title: "Date", render: (r) => day(r.submittedAt) },
      ]}
    />
  )
}
