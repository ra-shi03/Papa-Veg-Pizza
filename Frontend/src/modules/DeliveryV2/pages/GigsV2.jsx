import { useCallback, useEffect, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"
import { AlertTriangle, CalendarClock, CheckCircle2, Clock, Loader2, Users } from "lucide-react"
import { toast } from "sonner"
import { deliveryAPI } from "@food/api"

// Gigs: the rider picks a date and a time slot, reads the penalty and confirms (docs/gig-booking.md).
// Every rule and amount comes from the server (super admin > Delivery App > Gig Booking).
const inr = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 2 })}`
const IST = { timeZone: "Asia/Kolkata" }
const time = (v) => new Date(v).toLocaleTimeString("en-IN", { ...IST, hour: "numeric", minute: "2-digit", hour12: true })
const day = (v) => new Date(v).toLocaleDateString("en-IN", { ...IST, weekday: "short", day: "numeric", month: "short" })
const hours = (g) => { const h = (new Date(g.endsAt) - new Date(g.startsAt)) / 3600000; return `${Number(h.toFixed(1))} hr` }
const errOf = (e) => e?.response?.data?.error || e?.response?.data?.message || "Something went wrong. Please try again."

const STATE = { booked: "Booked", full: "Full", started: "Started", clash: "You have a gig then" }
const RESULT = {
  completed: { label: "Completed", cls: "bg-green-50 text-green-700" },
  no_show: { label: "Missed", cls: "bg-red-50 text-red-600" },
  cancelled: { label: "Cancelled", cls: "bg-gray-100 text-gray-500" },
  released: { label: "Cancelled for you", cls: "bg-blue-50 text-blue-600" },
}

function Sheet({ children, onClose }) {
  return (
    <div className="fixed inset-0 z-[1000] flex items-end">
      <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} className="absolute inset-0 bg-black/70" />
      <motion.div role="dialog" aria-modal="true" initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 28, stiffness: 240 }}
        className="relative w-full max-h-[85vh] overflow-y-auto bg-white rounded-t-3xl p-6 pb-10">
        {children}
      </motion.div>
    </div>
  )
}

const Line = ({ label, value }) => (
  <div className="flex justify-between gap-4 py-2.5 text-sm border-b border-gray-100 last:border-0">
    <span className="text-gray-500 font-medium">{label}</span>
    <span className="font-bold text-gray-900 text-right">{value}</span>
  </div>
)

export default function GigsV2({ isOnline }) {
  const [view, setView] = useState("book")
  const [date, setDate] = useState("")
  const [data, setData] = useState(null)
  const [mine, setMine] = useState(null)
  const [failed, setFailed] = useState(false)
  const [loading, setLoading] = useState(true)
  const [confirm, setConfirm] = useState(null)     // { type: "book", slot } | { type: "cancel", gig }
  const [busy, setBusy] = useState(false)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const [g, m] = await Promise.all([deliveryAPI.getGigs(date), deliveryAPI.getMyGigs()])
      setData(g.data.data)
      setMine(m.data.data)
      setFailed(false)
    } catch {
      setFailed(true)
    } finally {
      setLoading(false)
    }
  }, [date])
  useEffect(() => { load() }, [load])

  const settings = data?.settings || {}
  const terms = [
    settings.noShowPenalty > 0 && `If you are not available: ${inr(settings.noShowPenalty)} penalty.`,
    settings.lateCancelPenalty > 0 && `If you cancel less than ${settings.freeCancelHours} hours before: ${inr(settings.lateCancelPenalty)} penalty.`,
  ].filter(Boolean)

  const act = async (fn, done) => {
    setBusy(true)
    try {
      await fn()
      toast.success(done)
    } catch (e) {
      toast.error(errOf(e))
    } finally {
      setBusy(false)
      setConfirm(null)
      load()
    }
  }
  const book = () => act(() => deliveryAPI.bookGig({
    slotId: confirm.slot.id, date: data.date, noShowPenalty: settings.noShowPenalty, lateCancelPenalty: settings.lateCancelPenalty,
  }), "Gig booked. Be online on time.")
  const cancel = () => act(() => deliveryAPI.cancelGig(confirm.gig.id, { maxPenalty: confirm.gig.cancelCost }), "Gig cancelled")

  if (!data && loading) return <div className="py-24 flex justify-center"><Loader2 className="w-7 h-7 animate-spin text-primary" /></div>
  if (!data || failed) {
    return (
      <div className="py-24 px-8 text-center">
        <p className="text-sm font-bold text-gray-800">Could not load gigs</p>
        <button onClick={load} className="mt-4 px-6 py-3 bg-primary text-white rounded-xl text-sm font-bold">Try again</button>
      </div>
    )
  }

  const running = mine?.upcoming?.find((g) => g.running)
  const upcoming = mine?.upcoming || []

  return (
    <div className="min-h-full bg-gray-100 px-4 pt-5 pb-28 font-poppins">
      <h1 className="text-xl font-black text-gray-900">Gigs</h1>
      <p className="text-xs text-gray-500 font-medium mt-0.5">Book the hours you want to deliver.</p>

      {running && (
        <div className={`mt-4 rounded-2xl p-4 ${isOnline ? "bg-green-600" : "bg-red-600"} text-white`}>
          <p className="text-sm font-bold">{running.slotName} is on now, until {time(running.endsAt)}</p>
          <p className="text-xs font-medium mt-1 text-white/90">
            {isOnline ? "You are online. Stay online for this gig." : `Go online now${running.terms.noShowPenalty > 0 ? ` to avoid the ${inr(running.terms.noShowPenalty)} penalty` : ""}.`}
          </p>
        </div>
      )}

      <div className="mt-4 grid grid-cols-2 gap-1 p-1 bg-white rounded-xl border border-gray-200">
        {[["book", "Book a gig"], ["mine", `My gigs${upcoming.length ? ` (${upcoming.length})` : ""}`]].map(([id, label]) => (
          <button key={id} onClick={() => setView(id)} aria-pressed={view === id} className={`py-2.5 rounded-lg text-sm font-bold ${view === id ? "bg-primary text-white" : "text-gray-500"}`}>{label}</button>
        ))}
      </div>

      {view === "book" ? (
        !data.enabled ? (
          <p className="mt-6 bg-white rounded-2xl p-8 text-center text-sm font-medium text-gray-500">Gig booking is closed right now.</p>
        ) : (
          <>
            <div className="mt-4 -mx-4 px-4 flex gap-2 overflow-x-auto no-scrollbar" style={{ scrollbarWidth: "none" }}>
              {data.dates.map((d, i) => {
                const on = d.date === data.date
                const at = new Date(`${d.date}T12:00:00+05:30`)
                return (
                  <button key={d.date} onClick={() => setDate(d.date)} aria-pressed={on}
                    className={`relative shrink-0 w-[62px] py-2.5 rounded-xl border text-center ${on ? "bg-gray-900 border-gray-900 text-white" : "bg-white border-gray-200 text-gray-800"}`}>
                    <span className={`block text-[11px] font-semibold ${on ? "text-white/70" : "text-gray-500"}`}>{i === 0 ? "Today" : at.toLocaleDateString("en-IN", { ...IST, weekday: "short" })}</span>
                    <span className="block text-lg font-black leading-tight">{at.toLocaleDateString("en-IN", { ...IST, day: "numeric" })}</span>
                    <span className={`block text-[11px] font-semibold ${on ? "text-white/70" : "text-gray-500"}`}>{at.toLocaleDateString("en-IN", { ...IST, month: "short" })}</span>
                    {d.booked > 0 && <CheckCircle2 aria-label="Gig booked" className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-white text-green-600" />}
                  </button>
                )
              })}
            </div>

            <div className={`mt-4 space-y-3 ${loading ? "opacity-60" : ""}`}>
              {data.slots.length === 0 && <p className="bg-white rounded-2xl p-8 text-center text-sm font-medium text-gray-500">No gigs on this day. Try another date.</p>}
              {data.slots.map((s) => (
                <div key={s.id} className="bg-white rounded-2xl p-4 border border-gray-200 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-bold text-gray-900 truncate">{s.name}</p>
                    <p className="text-sm font-semibold text-gray-700 mt-1">{time(s.startsAt)} to {time(s.endsAt)}</p>
                    <p className="text-xs text-gray-500 font-medium mt-1 flex items-center gap-3">
                      <span className="inline-flex items-center gap-1"><Clock className="w-3.5 h-3.5" />{hours(s)}</span>
                      {s.state === "open" && <span className="inline-flex items-center gap-1"><Users className="w-3.5 h-3.5" />{s.spotsLeft} left</span>}
                    </p>
                  </div>
                  {s.state === "open"
                    ? <button onClick={() => setConfirm({ type: "book", slot: s })} disabled={loading} className="px-5 py-2.5 rounded-xl bg-primary text-white text-sm font-bold active:scale-95 disabled:opacity-60">Book</button>
                    : <span className={`text-xs font-bold text-right ${s.state === "booked" ? "text-green-600" : "text-gray-400"}`}>{STATE[s.state]}</span>}
                </div>
              ))}
            </div>
            {terms.length > 0 && data.slots.length > 0 && (
              <div className="mt-4 flex gap-2.5 text-xs font-medium text-gray-600">
                <AlertTriangle className="w-4 h-4 shrink-0 text-amber-600" />
                <div className="space-y-0.5">{terms.map((t) => <p key={t}>{t}</p>)}</div>
              </div>
            )}
          </>
        )
      ) : (
        <div className="mt-4 space-y-3">
          <p className="text-xs font-semibold text-gray-600">
            {mine?.summary?.completed || 0} completed, {mine?.summary?.missed || 0} missed, {inr(mine?.summary?.penalties)} in penalties
          </p>
          {upcoming.length === 0 && (
            <div className="bg-white rounded-2xl p-8 text-center">
              <CalendarClock className="w-8 h-8 mx-auto text-gray-300" />
              <p className="mt-2 text-sm font-medium text-gray-500">No upcoming gigs.</p>
              <button onClick={() => setView("book")} className="mt-3 text-sm font-bold text-primary">Book a gig</button>
            </div>
          )}
          {upcoming.map((g) => (
            <div key={g.id} className="bg-white rounded-2xl p-4 border border-gray-200">
              <p className="text-sm font-bold text-gray-900">{g.slotName}</p>
              <p className="text-sm font-semibold text-gray-700 mt-1">{day(g.startsAt)}, {time(g.startsAt)} to {time(g.endsAt)}</p>
              <p className="text-xs text-gray-500 font-medium mt-1">
                {g.running ? "On now" : g.cancelCost > 0 ? `Cancelling now costs ${inr(g.cancelCost)}` : g.terms.lateCancelPenalty > 0 ? `Free to cancel until ${day(g.freeCancelUntil)}, ${time(g.freeCancelUntil)}` : "Free to cancel"}
              </p>
              {g.canCancel && <button onClick={() => setConfirm({ type: "cancel", gig: g })} className="mt-3 w-full py-2.5 rounded-xl border border-gray-300 text-sm font-bold text-gray-700">Cancel gig</button>}
            </div>
          ))}
          {mine?.past?.length > 0 && <h2 className="pt-3 text-sm font-bold text-gray-900">Past gigs</h2>}
          {mine?.past?.map((g) => (
            <div key={g.id} className="bg-white rounded-2xl p-4 border border-gray-200">
              <div className="flex justify-between items-start gap-3">
                <p className="text-sm font-bold text-gray-900">{g.slotName}</p>
                <span className={`shrink-0 text-xs font-bold px-2 py-0.5 rounded-full ${RESULT[g.status]?.cls || ""}`}>{RESULT[g.status]?.label || g.status}</span>
              </div>
              <p className="text-xs text-gray-500 font-medium mt-1">{day(g.startsAt)}, {time(g.startsAt)} to {time(g.endsAt)}{g.onlineMinutes != null ? `. Online ${g.onlineMinutes} min` : ""}</p>
              {g.status === "released" && g.cancelReason && <p className="text-xs text-gray-500 font-medium mt-1">{g.cancelReason}</p>}
              {g.penalty.status === "charged" && <p className="text-xs font-bold text-red-600 mt-1.5">{inr(g.penalty.amount)} penalty. Pay it in Pocket with "Pay to company".</p>}
              {g.penalty.status === "waived" && <p className="text-xs font-bold text-green-600 mt-1.5">{inr(g.penalty.amount)} penalty removed</p>}
            </div>
          ))}
        </div>
      )}

      <AnimatePresence>
        {confirm && (
          <Sheet key="sheet" onClose={() => !busy && setConfirm(null)}>
            {confirm.type === "book" ? (
              <>
                <h3 className="text-lg font-black text-gray-900">Confirm your gig</h3>
                <div className="mt-3">
                  <Line label="Gig" value={confirm.slot.name} />
                  <Line label="Date" value={day(confirm.slot.startsAt)} />
                  <Line label="Time" value={`${time(confirm.slot.startsAt)} to ${time(confirm.slot.endsAt)}`} />
                  <Line label="Be online for at least" value={`${settings.minOnlinePercent}% of the gig`} />
                </div>
                {(terms.length > 0) && (
                  <div className="mt-4 rounded-2xl bg-red-50 p-4 text-sm font-medium text-red-700 space-y-1.5">
                    {terms.map((t) => <p key={t}>{t}</p>)}
                    {settings.lateCancelPenalty > 0 && !confirm.slot.freeCancelNow && <p className="font-bold">This gig starts soon, so it can no longer be cancelled for free.</p>}
                  </div>
                )}
                <button onClick={book} disabled={busy} className="mt-5 w-full py-4 rounded-2xl bg-primary text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60">
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}Yes, I will be available
                </button>
              </>
            ) : (
              <>
                <h3 className="text-lg font-black text-gray-900">Cancel this gig?</h3>
                <p className="mt-2 text-sm text-gray-600 font-medium">{confirm.gig.slotName}, {day(confirm.gig.startsAt)}, {time(confirm.gig.startsAt)} to {time(confirm.gig.endsAt)}</p>
                <p className={`mt-4 rounded-2xl p-4 text-sm font-bold ${confirm.gig.cancelCost > 0 ? "bg-red-50 text-red-700" : "bg-green-50 text-green-700"}`}>
                  {confirm.gig.cancelCost > 0 ? `A penalty of ${inr(confirm.gig.cancelCost)} will be added to what you owe the company.` : "No penalty if you cancel now."}
                </p>
                <button onClick={cancel} disabled={busy} className="mt-5 w-full py-4 rounded-2xl bg-red-600 text-white text-sm font-bold flex items-center justify-center gap-2 disabled:opacity-60">
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}{confirm.gig.cancelCost > 0 ? `Cancel and pay ${inr(confirm.gig.cancelCost)}` : "Cancel gig"}
                </button>
              </>
            )}
            <button onClick={() => setConfirm(null)} disabled={busy} className="mt-2 w-full py-3 text-sm font-bold text-gray-500">{confirm.type === "book" ? "Not now" : "Keep my gig"}</button>
          </Sheet>
        )}
      </AnimatePresence>
    </div>
  )
}
