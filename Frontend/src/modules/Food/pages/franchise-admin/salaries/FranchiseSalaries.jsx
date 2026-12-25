import { useCallback, useEffect, useMemo, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { REAL, errText, money, monthLabel, card, Tabs, PageHead, PayoutDrawer } from "@food/components/payouts/PayoutKit"
import { StateBadge, SheetSummary, AttendanceStrip, PersonInfo, RecordSalaryModal } from "@food/components/payouts/SalaryKit"

// Franchise admin: pays the salaries of its store managers and kitchen staff (online payment flow). For the chosen month
// each person shows their personal details, attendance and the salary it suggests (pro-rated); pay a request the store
// manager sent, or record a salary paid without one.
const BASE = "/food/franchise/payouts"
const field = "h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold outline-none"
const thisMonth = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}` }

export default function FranchiseSalaries() {
  const [period, setPeriod] = useState(thisMonth())
  const [storeId, setStoreId] = useState("")
  const [tab, setTab] = useState("managers")
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)
  const [openId, setOpenId] = useState(null)
  const [record, setRecord] = useState(null)   // { person, month }

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const res = await adminClient.get(`${BASE}/salaries`, { ...REAL, params: { period, ...(storeId ? { storeId } : {}) } })
      setData(res?.data?.data || null)
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setLoading(false)
    }
  }, [period, storeId])
  useEffect(() => { load() }, [load])

  const people = data?.people || []
  const managers = people.filter((p) => p.type === "manager")
  const staff = people.filter((p) => p.type === "staff")
  const rows = tab === "managers" ? managers : staff
  const waiting = (list) => list.filter((p) => p.months[0]?.state === "pending").length
  const allPayouts = useMemo(() => people.flatMap((p) => p.payouts || []), [people])
  const open = allPayouts.find((p) => p.id === openId) || null
  const t = data?.totals || {}

  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl mx-auto">
      <PageHead title="Salaries" sub="Pay your store managers and kitchen staff from their attendance. Store managers can request a month; you can also record a payment directly." onRefresh={load} loading={loading} />
      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[10px] font-bold uppercase tracking-wider text-zinc-400">Month
          <input type="month" className={field} value={period} max={thisMonth()} onChange={(e) => e.target.value && setPeriod(e.target.value)} />
        </label>
        <select className={field} value={storeId} onChange={(e) => setStoreId(e.target.value)} aria-label="Store">
          <option value="">All stores</option>
          {(data?.stores || []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        {[["Still to pay (suggested)", t.suggested, true], ["Requested, waiting", t.pending], [`Paid for ${monthLabel(period)}`, t.paid]].map(([label, v, strong]) => (
          <div key={label} className={`${card} p-3`}>
            <span className="block text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</span>
            <span className={`text-xl font-black ${strong ? "text-[var(--primary)]" : "text-zinc-900 dark:text-zinc-100"}`}>{money(v)}</span>
          </div>
        ))}
      </div>
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: "managers", label: "Store managers", count: waiting(managers) },
        { id: "staff", label: "Kitchen staff", count: waiting(staff) },
      ]} />

      {loading && !data ? (
        <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" /></div>
      ) : rows.length === 0 ? (
        <p className={`${card} py-12 text-center text-xs font-semibold text-zinc-400`}>{tab === "managers" ? "No store managers." : "No approved kitchen staff."}</p>
      ) : (
        <div className="space-y-3">
          {rows.map((p) => {
            const m = p.months[0]
            return (
              <div key={p.staffId} className={`${card} p-4 space-y-3`}>
                <PersonInfo person={p} extra={<StateBadge state={m.state} locked={m.locked} />} />
                <SheetSummary sheet={m.sheet} />
                <AttendanceStrip period={m.period} days={m.sheet?.days} />
                <div className="flex flex-wrap items-center gap-2">
                  {m.payoutId ? (
                    <button onClick={() => setOpenId(m.payoutId)} className="px-3 py-2 rounded-lg bg-[var(--primary)] text-white text-xs font-bold cursor-pointer">
                      {m.state === "pending" ? `Pay request (${money(m.amount)})` : `View payment (${money(m.amount)})`}
                    </button>
                  ) : m.state !== "upcoming" ? (
                    <button disabled={!p.salary} onClick={() => setRecord({ person: p, month: m })} title={p.salary ? "" : "Set the salary in their profile first"}
                      className="px-3 py-2 rounded-lg border border-[var(--primary)] text-[var(--primary)] text-xs font-bold disabled:opacity-50 cursor-pointer">Record payment</button>
                  ) : null}
                  {!p.account && <span className="text-[11px] text-amber-600 font-semibold">No bank / UPI details saved{p.type === "staff" ? " (the store manager adds them)" : ""}</span>}
                  {m.state === "running" && <span className="text-[11px] text-zinc-500 font-medium">The month is not over: the suggestion covers the days so far.</span>}
                </div>
              </div>
            )
          })}
        </div>
      )}

      {open && (
        <PayoutDrawer payout={open} base={BASE} onClose={() => setOpenId(null)} onDone={load}
          canPay={open.status === "pending"} canReject={open.status === "pending"} />
      )}
      {record && <RecordSalaryModal person={record.person} month={record.month} onClose={() => setRecord(null)} onDone={load} />}
    </div>
  )
}
