import { useCallback, useEffect, useState } from "react"
import { Loader2, Pencil, Plus, Trash2, X } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { REAL, errText, Tabs, PageHead, card, money } from "@food/components/payouts/PayoutKit"
import { RangeBar, Stat, Table, ymd } from "@food/components/revenue/RevenueKit"

// Gig booking for delivery partners (docs/gig-booking.md): the slots riders can book, the penalty rules, and every
// booking. Penalties are added to what the rider owes you (Cash Flow); waive one here to take it off.
const BASE = "/food/admin/gigs"
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]
const TABS = [{ id: "slots", label: "Slots" }, { id: "bookings", label: "Bookings and penalties" }, { id: "rules", label: "Rules" }]
const STATUS = {
  booked: { label: "Booked", cls: "bg-blue-50 text-blue-700 border-blue-200" },
  completed: { label: "Completed", cls: "bg-emerald-50 text-emerald-700 border-emerald-200" },
  no_show: { label: "Not available", cls: "bg-rose-50 text-rose-700 border-rose-200" },
  cancelled: { label: "Cancelled by rider", cls: "bg-zinc-100 text-zinc-600 border-zinc-200" },
  released: { label: "Released", cls: "bg-zinc-100 text-zinc-600 border-zinc-200" },
}
const input = "w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs font-semibold outline-none focus:border-[var(--primary)]"
const label = "text-[11px] font-bold text-zinc-600 dark:text-zinc-300"
const primary = "px-4 py-2.5 rounded-xl bg-[var(--primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-1.5"
const small = "px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold cursor-pointer"
const IST = { timeZone: "Asia/Kolkata" }
const clock = (hm) => { const [h, m] = hm.split(":").map(Number); return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "am" : "pm"}` }
const time = (v) => new Date(v).toLocaleTimeString("en-IN", { ...IST, hour: "numeric", minute: "2-digit", hour12: true })
const day = (v) => new Date(v).toLocaleDateString("en-IN", { ...IST, day: "numeric", month: "short", year: "numeric" })
const dayNames = (days) => (days.length === 7 ? "Every day" : days.map((d) => DAYS[d]).join(", "))
const Spin = () => <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" /></div>
const Failed = ({ onRetry }) => <div className={`${card} py-12 text-center text-xs font-semibold text-zinc-500`}>Could not load this. <button onClick={onRetry} className="text-[var(--primary)] font-bold cursor-pointer">Try again</button></div>

function Modal({ title, onClose, children }) {
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label={title} className={`${card} w-full max-w-md p-5 space-y-3 max-h-[90vh] overflow-y-auto`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">{title}</p>
          <button onClick={onClose} aria-label="Close" className="cursor-pointer"><X size={16} /></button>
        </div>
        {children}
      </div>
    </div>
  )
}

function SlotModal({ slot, franchises, onClose, onDone }) {
  const [f, setF] = useState({
    name: slot?.name || "", startTime: slot?.startTime || "12:00", endTime: slot?.endTime || "16:00", days: slot?.days || [0, 1, 2, 3, 4, 5, 6],
    capacity: String(slot?.capacity || 10), franchiseId: slot?.franchiseId || "", isActive: slot?.isActive ?? true,
  })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setF((p) => ({ ...p, [k]: e.target.value }))
  const locked = slot?.upcoming > 0
  const save = async () => {
    if (!f.name.trim()) return toast.error("Give the slot a name")
    if (!f.days.length) return toast.error("Choose at least one day")
    if (!(Number(f.capacity) >= 1)) return toast.error("Enter how many riders can book")
    setBusy(true)
    try {
      const body = { ...f, capacity: Number(f.capacity), franchiseId: f.franchiseId || null }
      if (slot) await adminClient.patch(`${BASE}/slots/${slot.id}`, body, REAL)
      else await adminClient.post(`${BASE}/slots`, body, REAL)
      toast.success(slot ? "Slot saved" : "Slot added")
      onDone()
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title={slot ? "Edit slot" : "Add slot"} onClose={onClose}>
      {locked && <p className="text-[11px] font-semibold text-amber-700">{slot.upcoming} upcoming booking(s): only the name, rider limit and on / off can change.</p>}
      <label className="block space-y-1"><span className={label}>Name</span><input className={input} value={f.name} onChange={set("name")} maxLength={60} placeholder="Lunch rush" /></label>
      <div className="grid grid-cols-2 gap-3">
        <label className="block space-y-1"><span className={label}>Starts</span><input type="time" className={input} value={f.startTime} onChange={set("startTime")} disabled={locked} /></label>
        <label className="block space-y-1"><span className={label}>Ends</span><input type="time" className={input} value={f.endTime} onChange={set("endTime")} disabled={locked} /></label>
      </div>
      {f.startTime && f.endTime && f.endTime < f.startTime && <p className="text-[11px] text-zinc-500 font-medium">Ends the next day.</p>}
      <div className="space-y-1"><span className={label}>Days</span>
        <div className="flex flex-wrap gap-1.5">
          {DAYS.map((d, i) => {
            const on = f.days.includes(i)
            return <button key={d} type="button" disabled={locked} aria-pressed={on} onClick={() => setF((p) => ({ ...p, days: on ? p.days.filter((x) => x !== i) : [...p.days, i].sort() }))}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border cursor-pointer disabled:opacity-60 ${on ? "bg-[var(--primary)] border-[var(--primary)] text-white" : "border-zinc-200 dark:border-zinc-700 text-zinc-500"}`}>{d}</button>
          })}
        </div>
      </div>
      <label className="block space-y-1"><span className={label}>Riders per day</span><input className={input} inputMode="numeric" value={f.capacity} onChange={(e) => setF((p) => ({ ...p, capacity: e.target.value.replace(/\D/g, "") }))} /></label>
      <label className="block space-y-1"><span className={label}>Who can book it</span>
        <select className={input} value={f.franchiseId} onChange={set("franchiseId")} disabled={locked}>
          <option value="">All riders</option>
          {franchises.map((x) => <option key={x.id} value={x.id}>Riders of {x.name}</option>)}
        </select>
      </label>
      <label className="flex items-center gap-2 text-xs font-semibold cursor-pointer"><input type="checkbox" checked={f.isActive} onChange={(e) => setF((p) => ({ ...p, isActive: e.target.checked }))} />Open for booking</label>
      <button disabled={busy} onClick={save} className={`${primary} w-full`}>{busy && <Loader2 size={12} className="animate-spin" />}{slot ? "Save slot" : "Add slot"}</button>
    </Modal>
  )
}

function SlotsTab({ data, failed, reload }) {
  const [edit, setEdit] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [busy, setBusy] = useState(false)
  if (!data) return failed ? <Failed onRetry={reload} /> : <Spin />
  const remove = async () => {
    setBusy(true)
    try {
      const res = await adminClient.delete(`${BASE}/slots/${removing.id}`, REAL)
      const n = res.data.data.released
      toast.success(n ? `Slot removed, ${n} booking(s) cancelled without a penalty` : "Slot removed")
      setRemoving(null)
      reload()
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="space-y-3">
      <button onClick={() => setEdit({})} className={primary}><Plus size={14} />Add slot</button>
      <Table rows={data.slots} empty="No slots yet. Add one and riders can book it in the delivery app." columns={[
        { key: "name", label: "Slot", render: (s) => <span>{s.name}{!s.isActive && <span className="ml-2 text-[10px] text-zinc-500">Off</span>}</span> },
        { key: "time", label: "Time", render: (s) => <span>{clock(s.startTime)} to {clock(s.endTime)}{s.endTime < s.startTime && <span className="block text-[10px] text-zinc-500">Ends the next day</span>}</span> },
        { key: "days", label: "Days", render: (s) => dayNames(s.days) },
        { key: "capacity", label: "Riders" },
        { key: "franchiseName", label: "For" },
        { key: "upcoming", label: "Booked" },
        { key: "act", label: "", render: (s) => (
          <span className="inline-flex gap-1.5">
            <button onClick={() => setEdit(s)} aria-label={`Edit ${s.name}`} className={small}><Pencil size={12} /></button>
            <button onClick={() => setRemoving(s)} aria-label={`Remove ${s.name}`} className={`${small} text-rose-600`}><Trash2 size={12} /></button>
          </span>
        ) },
      ]} />
      {edit && <SlotModal slot={edit.id ? edit : null} franchises={data.franchises} onClose={() => setEdit(null)} onDone={() => { setEdit(null); reload() }} />}
      {removing && (
        <Modal title={`Remove ${removing.name}?`} onClose={() => setRemoving(null)}>
          <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">{removing.upcoming ? `${removing.upcoming} upcoming booking(s) will be cancelled without a penalty, and the riders told.` : "Riders will not be able to book it any more."}</p>
          <button disabled={busy} onClick={remove} className="w-full py-2.5 rounded-xl bg-rose-600 text-white text-xs font-bold disabled:opacity-50 cursor-pointer">Remove slot</button>
        </Modal>
      )}
    </div>
  )
}

function BookingsTab({ franchises }) {
  const plus = (n) => { const d = new Date(); d.setDate(d.getDate() + n); return ymd(d) }
  const [q, setQ] = useState({ from: plus(-7), to: plus(7), franchiseId: "", show: "", search: "", page: 1 })
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(false)
  const [act, setAct] = useState(null)       // { type: "waive" | "release", row }
  const [reason, setReason] = useState("")
  const [busy, setBusy] = useState(false)
  const set = (patch) => setQ((p) => ({ ...p, page: 1, ...patch }))

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const { show, ...rest } = q
      const params = { ...rest, ...(["charged", "waived"].includes(show) ? { penalty: show } : { status: show }) }
      const res = await adminClient.get(`${BASE}/bookings`, { ...REAL, params })
      setData(res.data.data)
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [q])
  useEffect(() => { const t = setTimeout(load, 250); return () => clearTimeout(t) }, [load])

  const submit = async () => {
    setBusy(true)
    try {
      await adminClient.patch(`${BASE}/bookings/${act.row.id}/${act.type}`, { reason }, REAL)
      toast.success(act.type === "waive" ? "Penalty waived" : "Rider released without a penalty")
      setAct(null)
      load()
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setBusy(false)
    }
  }
  const t = data?.totals || {}
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2">
        <RangeBar from={q.from} to={q.to} onFrom={(from) => set({ from })} onTo={(to) => set({ to })} options={franchises} optionValue={q.franchiseId} onOption={(franchiseId) => set({ franchiseId })} optionLabel="All franchises" />
        <select aria-label="Show" className={`${input} !w-auto`} value={q.show} onChange={(e) => set({ show: e.target.value })}>
          <option value="">All bookings</option>
          {Object.entries(STATUS).map(([k, s]) => <option key={k} value={k}>{s.label}</option>)}
          <option value="charged">Penalty charged</option>
          <option value="waived">Penalty waived</option>
        </select>
        <input aria-label="Search rider" className={`${input} !w-48`} placeholder="Rider name or phone" value={q.search} onChange={(e) => set({ search: e.target.value })} />
      </div>
      {!data ? (failed ? <Failed onRetry={load} /> : <Spin />) : (
        <div className={`space-y-3 ${loading ? "opacity-60" : ""}`}>
          {failed && <Failed onRetry={load} />}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
            <Stat label="Booked" value={String(t.booked || 0)} hint="Not finished yet" />
            <Stat label="Completed" value={String(t.completed || 0)} />
            <Stat label="Not available" value={String(t.noShow || 0)} />
            <Stat label="Penalties charged" value={t.charged || 0} hint="Owed or paid, see Cash Flow" strong />
            <Stat label="Penalties waived" value={t.waived || 0} />
          </div>
          <Table rows={data.rows} empty="No gig bookings match these filters." columns={[
            { key: "rider", label: "Rider", render: (b) => <span>{b.rider.name}<span className="block text-[10px] text-zinc-500">{b.rider.phone}</span></span> },
            { key: "slotName", label: "Gig", render: (b) => <span>{b.slotName}<span className="block text-[10px] text-zinc-500">{day(b.startsAt)}, {time(b.startsAt)} to {time(b.endsAt)}</span></span> },
            { key: "status", label: "Status", render: (b) => (
              <span><span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${STATUS[b.status]?.cls}`}>{STATUS[b.status]?.label}</span>
                {b.running && <span className={`block text-[10px] mt-1 ${b.rider.online ? "text-emerald-600" : "text-rose-600"}`}>On now, rider {b.rider.online ? "online" : "offline"}</span>}
                {b.status === "released" && b.cancelReason && <span className="block text-[10px] text-zinc-500 mt-1 max-w-48 truncate" title={b.cancelReason}>{b.cancelReason}</span>}
              </span>
            ) },
            { key: "onlineMinutes", label: "Online", render: (b) => (b.onlineMinutes == null ? "" : `${b.onlineMinutes} of ${Math.round((new Date(b.endsAt) - new Date(b.startsAt)) / 60000)} min`) },
            { key: "penalty", label: "Penalty", render: (b) => (b.penalty.status === "none" ? "" : (
              <span className={b.penalty.status === "waived" ? "text-zinc-400" : "text-rose-600"}>{b.penalty.status === "waived" ? <s>{money(b.penalty.amount)}</s> : money(b.penalty.amount)}
                <span className="block text-[10px] text-zinc-500 max-w-48 truncate" title={b.penalty.waiveReason}>{b.penalty.status === "waived" ? `Waived: ${b.penalty.waiveReason}` : b.penalty.kind === "late_cancel" ? "Late cancellation" : "Not available"}</span>
              </span>
            )) },
            { key: "act", label: "", render: (b) => (b.penalty.status === "charged"
              ? <button className={small} onClick={() => { setReason(""); setAct({ type: "waive", row: b }) }}>Waive penalty</button>
              : b.status === "booked" ? <button className={small} onClick={() => { setReason(""); setAct({ type: "release", row: b }) }}>Release rider</button> : null) },
          ]} />
          {data.pages > 1 && (
            <div className="flex items-center gap-2 text-xs font-bold">
              <button className={small} disabled={data.page <= 1} onClick={() => set({ page: data.page - 1 })}>Previous</button>
              Page {data.page} of {data.pages}, {data.total} bookings
              <button className={small} disabled={data.page >= data.pages} onClick={() => set({ page: data.page + 1 })}>Next</button>
            </div>
          )}
        </div>
      )}
      {act && (
        <Modal title={act.type === "waive" ? `Waive ${money(act.row.penalty.amount)} for ${act.row.rider.name}?` : `Release ${act.row.rider.name} from this gig?`} onClose={() => setAct(null)}>
          <p className="text-xs font-medium text-zinc-600 dark:text-zinc-300">{act.type === "waive" ? "It is taken off what the rider owes. If they already paid it, the money stays in their wallet." : "The booking is cancelled without a penalty and the rider is told."}</p>
          <label className="block space-y-1"><span className={label}>Reason</span><input className={input} value={reason} onChange={(e) => setReason(e.target.value)} maxLength={300} /></label>
          <button disabled={busy || reason.trim().length < 3} onClick={submit} className={`${primary} w-full`}>{act.type === "waive" ? "Waive penalty" : "Release rider"}</button>
        </Modal>
      )}
    </div>
  )
}

const NUMBERS = [
  ["noShowPenalty", "Penalty if not available (₹)", "Charged when the gig ends and the rider was not online long enough. 0 = no penalty."],
  ["lateCancelPenalty", "Penalty for a late cancellation (₹)", "Charged when the rider cancels after free cancellation has ended. 0 = no penalty."],
  ["freeCancelHours", "Free cancellation until (hours before start)", "Cancelling earlier than this costs nothing."],
  ["minOnlinePercent", "Must be online for (% of the gig)", "Below this the rider counts as not available."],
  ["bookingDaysAhead", "Days riders can book ahead", "Today is included. At most 30."],
]
function RulesTab() {
  const [f, setF] = useState(null)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const load = useCallback(async () => {
    setFailed(false)
    try {
      const s = (await adminClient.get(`${BASE}/settings`, REAL)).data.data
      setF({ ...s, ...Object.fromEntries(NUMBERS.map(([k]) => [k, String(s[k])])) })
    } catch {
      setFailed(true)
    }
  }, [])
  useEffect(() => { load() }, [load])
  if (!f) return failed ? <Failed onRetry={load} /> : <Spin />
  const save = async () => {
    if (NUMBERS.some(([k]) => f[k].trim() === "")) return toast.error("Fill in every number (0 means none)")
    setBusy(true)
    try {
      await adminClient.put(`${BASE}/settings`, { ...f, ...Object.fromEntries(NUMBERS.map(([k]) => [k, Number(f[k])])) }, REAL)
      toast.success("Rules saved")
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setBusy(false)
    }
  }
  const check = (k, title, hint) => (
    <label className="flex items-start gap-2.5 cursor-pointer">
      <input type="checkbox" className="mt-0.5" checked={f[k]} onChange={(e) => setF((p) => ({ ...p, [k]: e.target.checked }))} />
      <span><span className="block text-xs font-bold text-zinc-900 dark:text-zinc-100">{title}</span><span className="block text-[11px] text-zinc-500 font-medium">{hint}</span></span>
    </label>
  )
  return (
    <div className={`${card} p-5 space-y-5 max-w-2xl`}>
      {check("enabled", "Riders can book gigs", "Off: no new bookings. Gigs already booked still count.")}
      {check("requireGigToGoOnline", "A booked gig is needed to go online", "On: riders can go online only from 30 minutes before a booked gig until it ends.")}
      <div className="grid sm:grid-cols-2 gap-4">
        {NUMBERS.map(([k, title, hint]) => (
          <label key={k} className="block space-y-1"><span className={label}>{title}</span>
            <input className={input} inputMode="decimal" value={f[k]} onChange={(e) => setF((p) => ({ ...p, [k]: e.target.value.replace(/[^0-9.]/g, "") }))} />
            <span className="block text-[11px] text-zinc-500 font-medium">{hint}</span>
          </label>
        ))}
      </div>
      <p className="text-[11px] text-zinc-500 font-medium">New rules apply to new bookings. A rider who already booked keeps the penalty they agreed to.</p>
      <button disabled={busy} onClick={save} className={primary}>{busy && <Loader2 size={12} className="animate-spin" />}Save rules</button>
    </div>
  )
}

export default function GigManagement() {
  const [tab, setTab] = useState("slots")
  const [slots, setSlots] = useState(null)
  const [failed, setFailed] = useState(false)
  const loadSlots = useCallback(async () => {
    setFailed(false)
    try {
      setSlots((await adminClient.get(`${BASE}/slots`, REAL)).data.data)
    } catch {
      setFailed(true)
    }
  }, [])
  useEffect(() => { loadSlots() }, [loadSlots, tab])
  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl mx-auto">
      <PageHead title="Gig Booking" sub="Delivery partners book a date and time slot. If they are then not available, they are charged a penalty." onRefresh={loadSlots} />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />
      {tab === "slots" ? <SlotsTab data={slots} failed={failed} reload={loadSlots} /> : tab === "bookings" ? <BookingsTab franchises={slots?.franchises || []} /> : <RulesTab />}
    </div>
  )
}
