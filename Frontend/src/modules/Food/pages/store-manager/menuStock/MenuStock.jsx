import React, { useState } from "react"
import { Clock, Hand, Pizza, Search, Sunrise } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@food/components/ui/dialog"
import { Switch } from "@food/components/ui/switch"
import { useMenuStock, useSetMenuStock } from "./useMenuStock"

const BACK = [
  { id: "2h", label: "In 2 hours", hint: "It comes back by itself", icon: Clock },
  { id: "tomorrow", label: "Tomorrow", hint: "It comes back by itself before you open", icon: Sunrise },
  { id: "manual", label: "When I turn it on", hint: "It stays off until you switch it on here", icon: Hand },
]

const backText = (item) => {
  if (item.lockedBy) return `Switched off by the ${item.lockedBy.toLowerCase()}`
  const by = item.by === "Pet Pooja" ? "Switched off on Pet Pooja. " : ""
  if (!item.backAt) return `${by}Off until you turn it on`
  const at = new Date(item.backAt)
  const time = at.toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit" })
  const today = at.toDateString() === new Date().toDateString()
  return `${by}Back ${today ? "today" : at.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", month: "short" })}, ${time}`
}

// What this store can sell right now. A pizza switched off here is grey with "Out of stock" for this store's customers only.
export default function MenuStock() {
  const { data, isLoading, error, refetch } = useMenuStock()
  const save = useSetMenuStock()
  const [search, setSearch] = useState("")
  const [category, setCategory] = useState("")
  const [onlyOut, setOnlyOut] = useState(false)
  const [turningOff, setTurningOff] = useState(null) // the product being switched off

  const items = data?.items || []
  const outCount = data?.outCount || 0
  const categories = [...new Set(items.map((i) => i.category))].sort()
  const needle = search.trim().toLowerCase()
  const shown = items.filter((i) => (!onlyOut || !i.inStock) && (!category || i.category === category) && (!needle || i.name.toLowerCase().includes(needle)))

  const turnOff = (back) => save.mutate({ productId: turningOff.productId, inStock: false, back }, { onSuccess: () => setTurningOff(null) })
  const tab = (on) => `h-8 px-3 rounded-lg text-xs font-bold cursor-pointer border ${on
    ? "bg-[var(--primary)] text-white border-transparent"
    : "bg-transparent text-zinc-600 dark:text-zinc-300 border-zinc-200 dark:border-zinc-800"}`

  return (
    <div className="p-4 space-y-4 bg-neutral-105 dark:bg-zinc-950 min-h-screen">
      <div className="bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-150 dark:border-zinc-800 shadow-sm">
        <h1 className="text-base font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-1.5">
          <Pizza className="text-[var(--primary)] w-5 h-5" />
          Menu Stock
        </h1>
        <p className="text-zinc-500 dark:text-zinc-400 text-[11px] mt-0.5">
          Turn off what you have run out of. Your customers see it as "Out of stock" and cannot order it. Other stores are not affected.
        </p>
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-150 dark:border-zinc-800 shadow-sm">
        <div className="p-3 border-b border-zinc-100 dark:border-zinc-800 flex flex-wrap items-center gap-2">
          <button type="button" onClick={() => setOnlyOut(false)} aria-pressed={!onlyOut} className={tab(!onlyOut)}>All ({items.length})</button>
          <button type="button" onClick={() => setOnlyOut(true)} aria-pressed={onlyOut} className={tab(onlyOut)}>Out of stock ({outCount})</button>
          <select value={category} onChange={(e) => setCategory(e.target.value)} aria-label="Category"
            className="h-8 px-2 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold outline-none focus:border-[var(--primary)] sm:ml-auto">
            <option value="">All categories</option>
            {categories.map((c) => <option key={c} value={c}>{c}</option>)}
          </select>
          <div className="relative w-full sm:w-56">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search the menu" aria-label="Search the menu"
              className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-xs font-semibold outline-none focus:border-[var(--primary)]" />
          </div>
        </div>

        {isLoading ? (
          <p className="p-8 text-center text-xs font-bold text-zinc-400">Loading the menu...</p>
        ) : error ? (
          <p className="p-8 text-center text-xs font-bold text-rose-600">
            Could not load the menu. <button type="button" onClick={() => refetch()} className="underline cursor-pointer">Try again</button>
          </p>
        ) : shown.length === 0 ? (
          <p className="p-8 text-center text-xs font-bold text-zinc-400">{onlyOut && !needle && !category ? "Nothing is out of stock." : "Nothing on the menu matches."}</p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {shown.map((item) => (
              <li key={item.productId} className="px-4 py-3 flex items-center gap-3">
                <div className="w-11 h-11 rounded-lg overflow-hidden bg-zinc-100 dark:bg-zinc-800 shrink-0">
                  {item.image && <img src={item.image} alt="" loading="lazy" className={`w-full h-full object-cover ${item.inStock ? "" : "grayscale opacity-60"}`} />}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="text-xs font-black text-slate-900 dark:text-white truncate">{item.name}</p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">{item.category}</p>
                  {!item.inStock && <p className="text-[11px] font-bold text-rose-600 mt-0.5">Out of stock. {backText(item)}</p>}
                </div>
                <Switch
                  checked={item.inStock}
                  disabled={!!item.lockedBy || (save.isPending && save.variables?.productId === item.productId)}
                  onCheckedChange={(on) => (on ? save.mutate({ productId: item.productId, inStock: true }) : setTurningOff(item))}
                  aria-label={`${item.name} in stock`}
                  className="data-[state=checked]:bg-emerald-600"
                />
              </li>
            ))}
          </ul>
        )}
      </div>

      <Dialog open={!!turningOff} onOpenChange={(open) => !open && setTurningOff(null)}>
        <DialogContent className="max-w-sm bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-5" aria-describedby={undefined}>
          <DialogHeader className="pr-8 text-left">
            <DialogTitle className="text-base font-black text-slate-900 dark:text-white">When is {turningOff?.name} back?</DialogTitle>
          </DialogHeader>
          <div className="space-y-2">
            {BACK.map((b) => (
              <button key={b.id} type="button" disabled={save.isPending} onClick={() => turnOff(b.id)}
                className="w-full flex items-center gap-3 p-3 rounded-xl border border-zinc-200 dark:border-zinc-800 hover:border-[var(--primary)] text-left cursor-pointer disabled:opacity-50">
                <b.icon size={16} className="text-[var(--primary)] shrink-0" />
                <span>
                  <span className="block text-xs font-black text-slate-900 dark:text-white">{b.label}</span>
                  <span className="block text-[11px] text-zinc-500 dark:text-zinc-400">{b.hint}</span>
                </span>
              </button>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
