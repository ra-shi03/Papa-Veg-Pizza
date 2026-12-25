import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { useOrderEvents } from "../api/storeOrdersApi"
import { REAL, errText, money, monthLabel, card, Tabs, AccountCard, PayoutDrawer, PageHead } from "@food/components/payouts/PayoutKit"
import { StateBadge, SheetSummary, AttendanceStrip, PersonInfo, RequestSalaryButton } from "@food/components/payouts/SalaryKit"

// Store manager (online payment flow): the franchise admin pays the store manager's salary and the kitchen staff's.
// My salary: each month's attendance, the salary it suggests, and a request to the franchise. Staff salaries: each kitchen
// staff member's personal details, attendance and salary months; the manager asks the franchise to pay them and keeps
// their bank / UPI details (kitchen staff have no login). Riders are paid by the franchise admin too.
const BASE = "/food/store/payouts"

/** One person's months: pick a month to see its attendance, then request it (or open the payment). */
function Months({ person, requestPath, onOpen, onDone }) {
  const [period, setPeriod] = useState(person.months[0]?.period)
  const m = person.months.find((x) => x.period === period) || person.months[0]
  if (!m) return <p className="text-xs text-zinc-400 font-medium">No months to show yet.</p>
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-1.5">
        {person.months.map((x) => (
          <button key={x.period} onClick={() => setPeriod(x.period)}
            className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-bold cursor-pointer ${x.period === m.period ? "border-[var(--primary)] text-[var(--primary)]" : "border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-300"}`}>
            {monthLabel(x.period)} · {x.state === "paid" ? "Paid" : x.state === "pending" ? "Requested" : x.state === "running" ? "This month" : "Due"}
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2"><StateBadge state={m.state} locked={m.locked} /><span className="text-xs font-bold text-zinc-700 dark:text-zinc-300">{monthLabel(m.period)}</span></div>
      <SheetSummary sheet={m.sheet} />
      <AttendanceStrip period={m.period} days={m.sheet?.days} />
      <div className="flex flex-wrap items-center gap-2">
        {m.payoutId ? (
          <button onClick={() => onOpen(m.payoutId)} className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-bold cursor-pointer">
            {m.state === "paid" ? `Paid ${money(m.amount)}: view` : `Requested ${money(m.amount)}: view`}
          </button>
        ) : (
          <RequestSalaryButton path={requestPath} period={m.period} sheet={m.sheet} onDone={onDone} />
        )}
        {m.state === "running" && !m.payoutId && <span className="text-[11px] text-zinc-500 font-medium">The month is not over: the amount covers the days so far.</span>}
      </div>
    </div>
  )
}

export default function StorePayouts() {
  const [tab, setTab] = useState("mine")
  const [desk, setDesk] = useState(null)
  const [loading, setLoading] = useState(true)
  const [openId, setOpenId] = useState(null)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await adminClient.get(BASE, REAL)
      setDesk(res?.data?.data || null)
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setLoading(false)
    }
  }, [])
  useEffect(() => { load() }, [load])

  // Live: a salary paid or rejected by the franchise (store_event "payout") refreshes the page at once
  const reloadSoon = useRef(null)
  useOrderEvents(() => {
    clearTimeout(reloadSoon.current)
    reloadSoon.current = setTimeout(() => load(), 600)
  })
  useEffect(() => () => clearTimeout(reloadSoon.current), [])

  const me = desk?.me
  const staff = desk?.staff || []
  const all = [...(me?.payouts || []), ...staff.flatMap((s) => s.payouts || [])]
  const open = all.find((p) => p.id === openId) || null
  const waiting = staff.filter((s) => s.months.some((m) => m.state === "due")).length

  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl mx-auto">
      <PageHead title="Salaries" sub="Your salary and your kitchen staff's, from attendance. The franchise admin pays them: request a month here." onRefresh={load} loading={loading} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: "mine", label: "My salary" },
        { id: "staff", label: "Staff salaries", count: waiting },
      ]} />

      {loading && !desk ? (
        <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" /></div>
      ) : tab === "mine" ? (
        me ? (
          <div className="space-y-3">
            <div className={`${card} p-4 space-y-3`}>
              <PersonInfo person={me} />
              <Months person={me} requestPath={`${BASE}/my-salary/request`} onOpen={setOpenId} onDone={load} />
            </div>
            <AccountCard account={me.account} title="My salary account" onSave={async (body) => { await adminClient.put(`${BASE}/my-account`, body, REAL); await load() }} />
          </div>
        ) : <p className={`${card} py-12 text-center text-xs font-semibold text-zinc-400`}>Your staff record was not found.</p>
      ) : staff.length === 0 ? (
        <p className={`${card} py-12 text-center text-xs font-semibold text-zinc-400`}>No approved kitchen staff yet.</p>
      ) : (
        <div className="space-y-3">
          {staff.map((s) => (
            <div key={s.staffId} className={`${card} p-4 space-y-3`}>
              <PersonInfo person={s} />
              <Months person={s} requestPath={`${BASE}/staff/${s.staffId}/request`} onOpen={setOpenId} onDone={load} />
              {/* where the salary goes (kept by the manager: kitchen staff have no login) */}
              <AccountCard account={s.account} title="Salary payout details"
                onSave={async (body) => { await adminClient.put(`${BASE}/staff/${s.staffId}/account`, body, REAL); await load() }} />
            </div>
          ))}
        </div>
      )}

      {open && (
        <PayoutDrawer payout={open} base={BASE} onClose={() => setOpenId(null)} onDone={load}
          canReport={open.kind === "manager_salary"} />
      )}
    </div>
  )
}
