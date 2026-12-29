import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, RefreshCw, Send } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { BASE, btnGhost, card, errText } from "./petPoojaShared"

// Pet Pooja > Links & sync: what was sent to Pet Pooja and what came back. An order that did not reach Pet Pooja shows why
// and can be sent again.
const ACTIONS = {
  save_order: "Order sent", cancel_order: "Cancellation sent", test: "Connection test", menu_fetch: "Fetch menu",
  status_callback: "Order update from Pet Pooja", menu_push: "Menu from Pet Pooja", item_stock: "Item stock from Pet Pooja", store_status: "Store on / off from Pet Pooja",
}
const STATUS = {
  sent: ["Sent", "text-emerald-600"], applied: ["Done", "text-emerald-600"], pending: ["Sending", "text-amber-600"],
  failed: ["Failed", "text-rose-600"], skipped: ["Not sent", "text-rose-600"], ignored: ["No change needed", "text-zinc-500"],
}
const canResend = (r) => r.direction === "out" && ["save_order", "cancel_order"].includes(r.action) && ["failed", "skipped"].includes(r.status)
const when = (d) => new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit", hour12: true })

export default function PetPoojaSyncLog() {
  const [onlyNotSent, setOnlyNotSent] = useState(true)
  const [rows, setRows] = useState(null)
  const [error, setError] = useState("")
  const [sending, setSending] = useState("")
  const box = useRef(null)

  const load = useCallback(async () => {
    setError("")
    try {
      const params = onlyNotSent ? { notSent: true, limit: 50 } : { limit: 50 }
      setRows((await adminClient.get(`${BASE}/logs`, { params }))?.data?.data?.logs || [])
    } catch (e) {
      setError(errText(e))
    }
  }, [onlyNotSent])
  useEffect(() => { load() }, [load])

  // opened from the notice on the order screens
  const loaded = rows !== null
  useEffect(() => {
    if (loaded && window.location.hash === "#not-sent") box.current?.scrollIntoView({ behavior: "smooth" })
  }, [loaded])

  const resend = async (r) => {
    setSending(r._id)
    try {
      const d = (await adminClient.post(`${BASE}/logs/${r._id}/retry`))?.data?.data
      if (d?.status === "sent") toast.success(`Order ${r.orderNumber} reached Pet Pooja`)
      else toast.error(d?.lastError || "It did not reach Pet Pooja this time")
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setSending("")
      load()
    }
  }

  return (
    <section ref={box} id="not-sent" className={`${card} space-y-3`}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-black text-slate-900 dark:text-white">Sync log</h2>
          <p className="text-zinc-500 text-[11px] mt-1">Orders that did not reach Pet Pooja, with the reason. Fix the reason, then send the order again.</p>
        </div>
        <button type="button" onClick={load} className={btnGhost}><RefreshCw size={12} />Refresh</button>
      </div>
      <div className="flex gap-2">
        {[[true, "Not sent"], [false, "Everything"]].map(([v, text]) => (
          <button key={text} type="button" onClick={() => { setRows(null); setOnlyNotSent(v) }}
            className={`px-3 py-1.5 rounded-full text-[11px] font-bold border cursor-pointer ${onlyNotSent === v ? "bg-[var(--primary)] text-white border-transparent" : "border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300"}`}>
            {text}
          </button>
        ))}
      </div>
      {error ? <p className="text-xs font-semibold text-rose-600">{error}</p>
        : rows === null ? <Loader2 size={16} className="animate-spin text-zinc-400" />
          : rows.length === 0 ? <p className="text-xs text-zinc-500">{onlyNotSent ? "Every order reached Pet Pooja." : "Nothing has been sent or received yet."}</p>
            : (
              <ul className="divide-y divide-zinc-100 dark:divide-zinc-800 max-h-96 overflow-y-auto">
                {rows.map((r) => {
                  const [text, colour] = STATUS[r.status] || [r.status, "text-zinc-500"]
                  return (
                    <li key={r._id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 dark:text-white">
                          {ACTIONS[r.action] || r.action}{r.orderNumber ? ` · ${r.orderNumber}` : ""} <span className={colour}>{text}</span>
                        </p>
                        <p className="text-[11px] text-zinc-500 break-words">{when(r.updatedAt || r.createdAt)}{r.lastError || r.note ? ` · ${r.lastError || r.note}` : ""}</p>
                      </div>
                      {canResend(r) && (
                        <button type="button" disabled={!!sending} onClick={() => resend(r)} className={`${btnGhost} shrink-0`}>
                          {sending === r._id ? <Loader2 size={12} className="animate-spin" /> : <Send size={12} />}Send again
                        </button>
                      )}
                    </li>
                  )
                })}
              </ul>
            )}
    </section>
  )
}
