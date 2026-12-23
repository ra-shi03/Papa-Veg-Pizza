import React, { useEffect, useRef, useState } from "react";
import { Gift, ArrowLeft } from "lucide-react";

// Reward orders: free pizzas customers took with Cheesy Rewards points, at a store or in an online order.
// One panel for the three panels, differing only in how it is grouped:
//   groupBy "none"      store manager: its own store, just the list
//   groupBy "store"     franchise admin: cards per store, click one to filter
//   groupBy "franchise" super admin: cards per franchise, click one to see its stores, click a store to filter
// `fetcher(params)` returns the response data ({ items, summary, byStore, byFranchise, pagination }).

const fmt = (d) => (d ? new Date(d).toLocaleString("en-IN", { dateStyle: "medium", timeStyle: "short" }) : "-");
const rupees = (n) => `₹${Number(n || 0).toLocaleString("en-IN")}`;
const input = "h-9 px-2 rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-xs text-black dark:text-zinc-100";

function Tile({ label, value }) {
  return (
    <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
      <p className="text-[10px] font-bold uppercase text-zinc-400 m-0">{label}</p>
      <p className="text-lg font-black text-black dark:text-zinc-100 m-0">{value}</p>
    </div>
  );
}

function GroupCard({ title, sub, g, onClick, active }) {
  return (
    <button type="button" onClick={onClick}
      className={`text-left rounded-xl border p-3 bg-white dark:bg-zinc-900 cursor-pointer ${active ? "border-primary ring-1 ring-primary" : "border-zinc-200 dark:border-zinc-800"}`}>
      <p className="text-sm font-bold text-black dark:text-zinc-100 m-0 truncate">{title || "-"}</p>
      {sub ? <p className="text-[11px] text-zinc-500 m-0 truncate">{sub}</p> : null}
      <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-2 mb-0">
        <b className="text-black dark:text-zinc-100">{g.count}</b> free pizza{g.count === 1 ? "" : "s"} · {g.atStore} at store · {g.online} online
      </p>
      <p className="text-[11px] text-zinc-500 m-0">{g.points} points · {rupees(g.value)}</p>
    </button>
  );
}

export default function RewardOrdersPanel({ fetcher, groupBy = "none", title = "Reward Orders" }) {
  const [source, setSource] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [franchiseId, setFranchiseId] = useState("");
  const [storeId, setStoreId] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  // The cards come from the response without a store filter; keep them so picking a store does not make the others vanish
  const cards = useRef({ byStore: [], byFranchise: [] });

  useEffect(() => {
    let live = true;
    setLoading(true);
    setError("");
    fetcher({ page, limit: 15, ...(source ? { source } : {}), ...(fromDate ? { fromDate } : {}), ...(toDate ? { toDate } : {}), ...(franchiseId ? { franchiseId } : {}), ...(storeId ? { storeId } : {}) })
      .then((d) => {
        if (!live) return;
        if (!storeId) cards.current.byStore = d.byStore || [];
        if (!franchiseId) cards.current.byFranchise = d.byFranchise || [];
        setData(d);
      })
      .catch((e) => { if (live) setError(e?.response?.data?.message || "Could not load reward orders"); })
      .finally(() => { if (live) setLoading(false); });
    return () => { live = false; };
  }, [fetcher, page, source, fromDate, toDate, franchiseId, storeId]);

  const change = (setter) => (e) => { setter(e.target.value); setPage(1); };
  const pick = (setter, value) => { setter(value); setPage(1); };

  const summary = data?.summary || { count: 0, atStore: 0, online: 0, points: 0, value: 0 };
  const showFranchiseCards = groupBy === "franchise" && !franchiseId;
  const showStoreCards = groupBy === "store" || (groupBy === "franchise" && franchiseId);
  const items = data?.items || [];
  const pagination = data?.pagination || { page: 1, pages: 1, total: 0 };

  return (
    <div className="p-3 md:p-4 pb-16 max-w-[1100px] mx-auto space-y-4 w-full">
      <div className="flex items-center gap-3">
        <Gift className="text-primary" size={22} />
        <div>
          <h1 className="text-lg font-black text-black dark:text-zinc-100 m-0">{title}</h1>
          <p className="text-xs text-zinc-500 m-0">Free pizzas customers took with Cheesy Rewards points, handed over at a store or added to an online order.</p>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-5 gap-2">
        <Tile label="Free pizzas" value={summary.count} />
        <Tile label="At store" value={summary.atStore} />
        <Tile label="Online" value={summary.online} />
        <Tile label="Points used" value={summary.points} />
        <Tile label="Pizza value" value={rupees(summary.value)} />
      </div>

      {showFranchiseCards && (
        <div className="space-y-2">
          <p className="text-xs font-bold text-zinc-500 m-0">By franchise - tap one to see its stores</p>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {cards.current.byFranchise.map((f) => (
              <GroupCard key={f.franchiseId} title={f.franchiseName} sub={`${f.stores} store${f.stores === 1 ? "" : "s"}`} g={f} onClick={() => { setFranchiseId(f.franchiseId); setStoreId(""); setPage(1); }} />
            ))}
            {!loading && cards.current.byFranchise.length === 0 && <p className="text-xs text-zinc-500">No reward orders yet.</p>}
          </div>
        </div>
      )}

      {showStoreCards && (
        <div className="space-y-2">
          <div className="flex items-center gap-2">
            {groupBy === "franchise" && (
              <button type="button" onClick={() => { setFranchiseId(""); setStoreId(""); setPage(1); }} className="inline-flex items-center gap-1 text-xs font-semibold text-primary bg-transparent border-0 cursor-pointer p-0">
                <ArrowLeft size={14} /> All franchises
              </button>
            )}
            <p className="text-xs font-bold text-zinc-500 m-0">
              {groupBy === "franchise" ? `Stores of ${cards.current.byStore[0]?.franchiseName || "this franchise"}` : "By store"} - tap one to filter
            </p>
            {storeId && <button type="button" onClick={() => pick(setStoreId, "")} className="text-xs font-semibold text-primary bg-transparent border-0 cursor-pointer p-0">Show all stores</button>}
          </div>
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {cards.current.byStore.map((s) => (
              <GroupCard key={s.storeId} title={s.storeName} g={s} active={storeId === s.storeId} onClick={() => pick(setStoreId, storeId === s.storeId ? "" : s.storeId)} />
            ))}
            {!loading && cards.current.byStore.length === 0 && <p className="text-xs text-zinc-500">No reward orders yet.</p>}
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-end gap-2">
        <label className="text-[11px] font-semibold text-zinc-500 flex flex-col gap-1">Where
          <select className={input} value={source} onChange={change(setSource)}>
            <option value="">All</option><option value="store">Handed over at store</option><option value="online">Online order</option>
          </select>
        </label>
        <label className="text-[11px] font-semibold text-zinc-500 flex flex-col gap-1">From
          <input type="date" className={input} value={fromDate} onChange={change(setFromDate)} />
        </label>
        <label className="text-[11px] font-semibold text-zinc-500 flex flex-col gap-1">To
          <input type="date" className={input} value={toDate} onChange={change(setToDate)} />
        </label>
      </div>

      {error && <p className="text-xs text-red-600 m-0">{error}</p>}

      <div className="overflow-x-auto rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900">
        <table className="w-full text-xs text-left">
          <thead className="text-[10px] uppercase text-zinc-400">
            <tr>
              {["Date", "Code", "Free pizza", "Customer", ...(groupBy !== "none" ? ["Store"] : []), ...(groupBy === "franchise" ? ["Franchise"] : []), "Where", "Points"].map((h) => (
                <th key={h} className="px-3 py-2 font-bold whitespace-nowrap">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="text-black dark:text-zinc-100">
            {items.map((r) => (
              <tr key={r.id} className="border-t border-zinc-100 dark:border-zinc-800">
                <td className="px-3 py-2 whitespace-nowrap">{fmt(r.redeemedAt)}</td>
                <td className="px-3 py-2 font-mono tracking-wider">{r.code}</td>
                <td className="px-3 py-2"><b>{r.product.name}</b><br /><span className="text-zinc-500">{[r.product.size, r.product.crust].filter(Boolean).join(" · ")}{r.product.originalPrice ? ` · ${rupees(r.product.originalPrice)}` : ""}</span></td>
                <td className="px-3 py-2">{r.customerName || "-"}<br /><span className="text-zinc-500">{r.customerPhone}</span></td>
                {groupBy !== "none" && <td className="px-3 py-2">{r.storeName || "-"}</td>}
                {groupBy === "franchise" && <td className="px-3 py-2">{r.franchiseName || "-"}</td>}
                <td className="px-3 py-2 whitespace-nowrap">
                  {r.source === "online" ? <>Online order{r.orderNumber ? <><br /><span className="text-zinc-500">#{r.orderNumber}</span></> : null}</> : <>At store{r.handledByName ? <><br /><span className="text-zinc-500">by {r.handledByName}</span></> : null}</>}
                </td>
                <td className="px-3 py-2">{r.points}</td>
              </tr>
            ))}
            {!loading && items.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-zinc-500">No reward orders found.</td></tr>}
            {loading && items.length === 0 && <tr><td colSpan={8} className="px-3 py-8 text-center text-zinc-500">Loading...</td></tr>}
          </tbody>
        </table>
      </div>

      {pagination.pages > 1 && (
        <div className="flex items-center justify-end gap-2 text-xs">
          <button type="button" disabled={page <= 1} onClick={() => setPage((p) => p - 1)} className="h-8 px-3 rounded-lg border border-zinc-300 bg-transparent cursor-pointer disabled:opacity-40">Previous</button>
          <span className="text-zinc-500">Page {pagination.page} of {pagination.pages}</span>
          <button type="button" disabled={page >= pagination.pages} onClick={() => setPage((p) => p + 1)} className="h-8 px-3 rounded-lg border border-zinc-300 bg-transparent cursor-pointer disabled:opacity-40">Next</button>
        </div>
      )}
    </div>
  );
}
