import React, { useCallback, useEffect, useRef, useState } from "react"
import { useNavigate } from "react-router-dom"
import { Ban, ChevronLeft, ChevronRight, Download, Eye, Loader2, RefreshCw, Search, ShoppingBag, UserCheck, UserPlus, Users, UserX, X } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { errText, setCustomerActive, toCustomer } from "./customersApi"

// Every customer who has signed in to the user app. Search, filters, sorting and paging run on the server.
const PAGE_SIZE = 20
const NO_FILTERS = { status: "", orders: "", sortBy: "newest", joiningDate: "", orderDate: "" }
const SORTS = [
  ["newest", "Newest first"], ["oldest", "Oldest first"], ["name-asc", "Name A-Z"], ["name-desc", "Name Z-A"],
  ["orders", "Most orders"], ["spent", "Highest spend"], ["recent-order", "Latest order"],
]

const card = "rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900"
const field = "h-9 !py-0 !min-h-0 w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 px-2.5 text-xs font-semibold text-zinc-900 dark:text-zinc-100 focus:outline-none focus:ring-2 focus:ring-[var(--primary)]"
const rupees = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
const shortDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "-")

const fetchCustomers = async (params) => (await adminClient.get("/food/admin/customers", { params })).data.data

function Avatar({ c }) {
  const [broken, setBroken] = useState(false)
  if (c.avatar && !broken) return <img src={c.avatar} alt="" onError={() => setBroken(true)} className="h-9 w-9 shrink-0 rounded-full object-cover" />
  const initials = c.hasName ? c.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase() : null
  return (
    <span className="h-9 w-9 shrink-0 rounded-full bg-red-50 dark:bg-red-950/40 text-[var(--primary)] flex items-center justify-center text-[11px] font-black">
      {initials || <Users size={14} />}
    </span>
  )
}

function Stat({ icon: Icon, label, value, tone, active, onClick }) {
  return (
    <button type="button" onClick={onClick} disabled={!onClick} className={`${card} p-3.5 text-left flex items-center gap-3 ${onClick ? "cursor-pointer hover:border-zinc-300 dark:hover:border-zinc-700" : ""} ${active ? "ring-2 ring-[var(--primary)]" : ""}`}>
      <span className={`h-10 w-10 shrink-0 rounded-xl flex items-center justify-center ${tone}`}><Icon size={17} /></span>
      <span className="min-w-0">
        <span className="block text-lg font-black leading-tight text-zinc-900 dark:text-zinc-50">{value ?? "-"}</span>
        <span className="block text-[11px] font-semibold leading-tight text-zinc-500">{label}</span>
      </span>
    </button>
  )
}

function Status({ c }) {
  const on = c.status === "ACTIVE"
  return (
    <span className={`inline-flex rounded-full px-2 py-0.5 text-[11px] font-bold ${on ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40" : "bg-rose-50 text-rose-600 dark:bg-rose-950/40"}`}>
      {on ? "Active" : "Suspended"}
    </span>
  )
}

// The two things done to a customer: open them, or suspend / activate the account.
function Actions({ c, busy, onView, onToggle }) {
  const on = c.status === "ACTIVE"
  const button = "h-8 px-2.5 inline-flex items-center gap-1.5 rounded-lg border text-[11px] font-bold whitespace-nowrap cursor-pointer disabled:opacity-50"
  return (
    <div onClick={(e) => e.stopPropagation()} className="flex items-center gap-2">
      <button type="button" onClick={() => onView(c)} aria-label={`View ${c.name}`} className={`${button} border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800`}>
        <Eye size={13} />View
      </button>
      <button type="button" disabled={busy} onClick={() => onToggle(c)} className={`${button} ${on ? "border-rose-200 dark:border-rose-900 text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40" : "border-emerald-200 dark:border-emerald-900 text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-950/40"}`}>
        {busy ? <Loader2 size={13} className="animate-spin" /> : on ? <Ban size={13} /> : <UserCheck size={13} />}{on ? "Suspend" : "Activate"}
      </button>
    </div>
  )
}

export default function CustomerAnalysis() {
  const navigate = useNavigate()
  const [filters, setFilters] = useState(NO_FILTERS)
  const [typed, setTyped] = useState("")
  const [search, setSearch] = useState("")
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ customers: [], total: 0, summary: null })
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [busyId, setBusyId] = useState("")
  const [exporting, setExporting] = useState(false)
  const latest = useRef(0)

  useEffect(() => {
    const t = setTimeout(() => { setSearch(typed.trim()); setPage(1) }, 350)
    return () => clearTimeout(t)
  }, [typed])

  const params = useCallback(() => Object.fromEntries(Object.entries({ ...filters, search }).filter(([, v]) => v)), [filters, search])

  const load = useCallback(async () => {
    const request = ++latest.current
    setLoading(true)
    try {
      const d = await fetchCustomers({ ...params(), page, limit: PAGE_SIZE })
      if (request !== latest.current) return // a newer search is already on its way
      setData({ customers: d.customers.map(toCustomer), total: d.total, summary: d.summary })
      setError("")
      // the last customer of the last page moved out of the filter
      if (page > 1 && d.customers.length === 0) setPage(Math.max(1, Math.ceil(d.total / PAGE_SIZE)))
    } catch (e) {
      if (request === latest.current) setError(errText(e))
    } finally {
      if (request === latest.current) setLoading(false)
    }
  }, [params, page])
  useEffect(() => { load() }, [load])

  const set = (patch) => { setFilters((f) => ({ ...f, ...patch })); setPage(1) }
  const reset = () => { setFilters(NO_FILTERS); setTyped(""); setSearch(""); setPage(1) }
  const filtered = !!(search || filters.status || filters.orders || filters.joiningDate || filters.orderDate)
  const open = (c) => navigate(`/food/superadmin/customers/profile/${c.id}`)

  const toggle = async (c) => {
    const isActive = c.status !== "ACTIVE"
    if (!isActive && !window.confirm(`Suspend ${c.name}? They are signed out and cannot order.`)) return
    setBusyId(c.id)
    try {
      await setCustomerActive(c.id, isActive)
      toast.success(isActive ? "Account activated" : "Account suspended")
      await load()
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setBusyId("")
    }
  }

  const exportCsv = async () => {
    setExporting(true)
    try {
      const rows = []
      for (let p = 1; ; p += 1) {
        const d = await fetchCustomers({ ...params(), page: p, limit: 1000 })
        rows.push(...d.customers.map(toCustomer))
        if (!d.customers.length || rows.length >= d.total) break
      }
      // a leading = + - @ would run as a formula in a spreadsheet
      const cell = (v) => `"${String(v ?? "").replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`
      const lines = [
        ["Name", "Phone", "Email", "Orders", "Spent on delivered orders (INR)", "Last order", "Joined", "Status"],
        ...rows.map((c) => [c.hasName ? c.name : "", c.phone, c.email, c.orders, c.spent, c.lastOrderAt ? shortDate(c.lastOrderAt) : "", c.memberSince, c.status]),
      ].map((r) => r.map(cell).join(","))
      const url = URL.createObjectURL(new Blob([`﻿${lines.join("\r\n")}`], { type: "text/csv;charset=utf-8" }))
      const link = Object.assign(document.createElement("a"), { href: url, download: `customers_${new Date().toISOString().slice(0, 10)}.csv` })
      link.click()
      URL.revokeObjectURL(url)
      toast.success(`${rows.length} customers exported`)
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setExporting(false)
    }
  }

  const s = data.summary
  const pages = Math.max(1, Math.ceil(data.total / PAGE_SIZE))
  const from = data.total ? (page - 1) * PAGE_SIZE + 1 : 0
  const contact = (c) => (
    <>
      <span className="block font-bold text-zinc-800 dark:text-zinc-200">{c.phone}</span>
      {c.email && <span className="block text-zinc-500 truncate max-w-[180px]">{c.email}</span>}
    </>
  )

  return (
    <div className="p-3 md:p-5 pb-12 max-w-7xl mx-auto w-full space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black tracking-tight text-zinc-900 dark:text-zinc-50">Customers</h1>
          <p className="text-xs font-semibold text-zinc-500">People who have signed in to the user app.</p>
        </div>
        <div className="flex gap-2">
          <button onClick={load} disabled={loading} className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-bold cursor-pointer disabled:opacity-50">
            <RefreshCw size={13} className={loading ? "animate-spin" : ""} />Refresh
          </button>
          <button onClick={exportCsv} disabled={exporting || !data.total} className="h-9 px-3 inline-flex items-center gap-1.5 rounded-lg bg-[var(--primary)] text-white text-xs font-bold cursor-pointer disabled:opacity-50">
            {exporting ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />}Export CSV
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        <Stat icon={Users} label="Total customers" value={s?.total} tone="bg-sky-50 text-sky-600 dark:bg-sky-950/40" onClick={reset} />
        <Stat icon={UserCheck} label="Active" value={s?.active} tone="bg-emerald-50 text-emerald-600 dark:bg-emerald-950/40" active={filters.status === "active"} onClick={() => set({ status: filters.status === "active" ? "" : "active" })} />
        <Stat icon={UserX} label="Suspended" value={s?.suspended} tone="bg-rose-50 text-rose-600 dark:bg-rose-950/40" active={filters.status === "inactive"} onClick={() => set({ status: filters.status === "inactive" ? "" : "inactive" })} />
        <Stat icon={ShoppingBag} label="Have ordered" value={s?.ordered} tone="bg-amber-50 text-amber-600 dark:bg-amber-950/40" active={filters.orders === "ordered"} onClick={() => set({ orders: filters.orders === "ordered" ? "" : "ordered" })} />
        <Stat icon={UserPlus} label="Joined this month" value={s?.newThisMonth} tone="bg-violet-50 text-violet-600 dark:bg-violet-950/40" />
      </div>

      <div className={`${card} p-3.5 space-y-3`}>
        <div className="relative">
          <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder="Search by name, phone or email" aria-label="Search customers" className={`${field} h-10 !pl-9 !pr-9`} />
          {typed && <button onClick={() => setTyped("")} aria-label="Clear search" className="absolute right-3 top-1/2 -translate-y-1/2 text-zinc-400 cursor-pointer"><X size={14} /></button>}
        </div>
        <div className="grid grid-cols-2 md:grid-cols-5 gap-2.5">
          {[
            ["Status", <select key="s" value={filters.status} onChange={(e) => set({ status: e.target.value })} className={field}><option value="">All</option><option value="active">Active</option><option value="inactive">Suspended</option></select>],
            ["Orders", <select key="o" value={filters.orders} onChange={(e) => set({ orders: e.target.value })} className={field}><option value="">All</option><option value="ordered">Has ordered</option><option value="never">Never ordered</option></select>],
            ["Sort by", <select key="b" value={filters.sortBy} onChange={(e) => set({ sortBy: e.target.value })} className={field}>{SORTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>],
            ["Joined on", <input key="j" type="date" value={filters.joiningDate} onChange={(e) => set({ joiningDate: e.target.value })} className={field} />],
            ["Ordered on", <input key="d" type="date" value={filters.orderDate} onChange={(e) => set({ orderDate: e.target.value })} className={field} />],
          ].map(([label, control]) => (
            <label key={label} className="space-y-1 min-w-0">
              <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</span>
              {control}
            </label>
          ))}
        </div>
        {filtered && (
          <div className="flex items-center justify-between text-xs font-bold text-zinc-500">
            <span>{data.total} matching</span>
            <button onClick={reset} className="text-[var(--primary)] cursor-pointer">Clear filters</button>
          </div>
        )}
      </div>

      <div className={`${card} overflow-hidden`}>
        {error ? (
          <div className="py-12 text-center space-y-2">
            <p className="text-sm font-bold text-rose-600">{error}</p>
            <button onClick={load} className="text-xs font-bold text-[var(--primary)] cursor-pointer">Try again</button>
          </div>
        ) : data.customers.length === 0 ? (
          <div className="py-12 text-center text-sm font-bold text-zinc-400">
            {loading ? <Loader2 size={18} className="animate-spin mx-auto" /> : filtered ? "No customer matches these filters." : "No customer has signed in yet."}
          </div>
        ) : (
          <div className={loading ? "opacity-60" : ""}>
            <div className="hidden xl:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-zinc-50 dark:bg-zinc-950 text-[10px] font-black uppercase tracking-wider text-zinc-500">
                  <tr>{["Customer", "Orders", "Spent", "Last order", "Joined", "Status", "Action"].map((h) => <th key={h} className="px-3 py-3">{h}</th>)}</tr>
                </thead>
                <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 font-semibold">
                  {data.customers.map((c) => (
                    <tr key={c.id} onClick={() => open(c)} className="cursor-pointer hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-3">
                          <Avatar c={c} />
                          <div>
                            <span className={`block ${c.hasName ? "font-black text-zinc-900 dark:text-zinc-100" : "text-zinc-400 italic"}`}>{c.hasName ? c.name : "Name not added"}</span>
                            {contact(c)}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3 font-black">{c.orders}</td>
                      <td className="px-3 py-3 font-black whitespace-nowrap">{rupees(c.spent)}</td>
                      <td className="px-3 py-3 text-zinc-500 whitespace-nowrap">{shortDate(c.lastOrderAt)}</td>
                      <td className="px-3 py-3 text-zinc-500 whitespace-nowrap">{c.memberSince}</td>
                      <td className="px-3 py-3"><Status c={c} /></td>
                      <td className="px-3 py-3">
                        <Actions c={c} busy={busyId === c.id} onView={open} onToggle={toggle} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <ul className="xl:hidden divide-y divide-zinc-100 dark:divide-zinc-800">
              {data.customers.map((c) => (
                <li key={c.id} onClick={() => open(c)} className="p-3.5 text-xs font-semibold cursor-pointer space-y-2.5">
                  <div className="flex items-start gap-3">
                    <Avatar c={c} />
                    <div className="min-w-0 flex-1">
                      <p className={c.hasName ? "font-black text-sm truncate" : "text-zinc-400 italic"}>{c.hasName ? c.name : "Name not added"}</p>
                      {contact(c)}
                    </div>
                    <Status c={c} />
                  </div>
                  <p className="pl-12 text-zinc-500">{c.orders} {c.orders === 1 ? "order" : "orders"} · {rupees(c.spent)} · Joined {c.memberSince}</p>
                  <div className="pl-12"><Actions c={c} busy={busyId === c.id} onView={open} onToggle={toggle} /></div>
                </li>
              ))}
            </ul>
          </div>
        )}

        {!error && data.total > 0 && (
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-t border-zinc-100 dark:border-zinc-800 text-xs font-bold text-zinc-500">
            <span>{from}-{Math.min(page * PAGE_SIZE, data.total)} of {data.total}</span>
            <div className="flex items-center gap-2">
              <button onClick={() => setPage(page - 1)} disabled={page <= 1 || loading} aria-label="Previous page" className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 cursor-pointer disabled:opacity-40"><ChevronLeft size={14} /></button>
              <span>Page {page} of {pages}</span>
              <button onClick={() => setPage(page + 1)} disabled={page >= pages || loading} aria-label="Next page" className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 cursor-pointer disabled:opacity-40"><ChevronRight size={14} /></button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
