import { useState } from "react"
import { Loader2, ChevronDown, ChevronUp } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { REAL, errText, money, monthLabel, card, ProofPicker } from "./PayoutKit"

// Salary pieces shared by the store manager (My salary, Staff salaries) and franchise admin (Salaries) screens.
// The month's attendance and the suggested amount come from the server (payouts/services/salary.service.js).

export const SALARY_STATE = {
  paid: { label: "Paid", cls: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-900" },
  pending: { label: "Requested", cls: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-900" },
  due: { label: "Due", cls: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-900" },
  running: { label: "This month", cls: "bg-sky-50 text-sky-700 border-sky-200 dark:bg-sky-950/30 dark:text-sky-400 dark:border-sky-900" },
  upcoming: { label: "Upcoming", cls: "bg-zinc-50 text-zinc-400 border-zinc-200" },
}
const DAY_CLS = { present: "bg-emerald-500", half_day: "bg-amber-400", leave: "bg-sky-400", absent: "bg-rose-500" }
const input = "w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs font-semibold outline-none"

export function StateBadge({ state, locked = false }) {
  const s = SALARY_STATE[state] || SALARY_STATE.due
  return (
    <span className="inline-flex items-center gap-1">
      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full border ${s.cls}`}>{s.label}</span>
      {locked && <span title="The salary is paid, so this month's attendance can no longer be changed" className="text-[10px] font-bold px-2 py-0.5 rounded-full border bg-zinc-100 text-zinc-600 border-zinc-300 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700">Attendance locked</span>}
    </span>
  )
}

/** Present / half day / leave / absent counts and the suggested amount for one month. */
export function SheetSummary({ sheet }) {
  if (!sheet) return null
  const items = [
    ["Present", sheet.present], ["Half days", sheet.halfDay], ["Leave", sheet.leave], ["Absent", sheet.absent],
    ["Paid days", `${sheet.paidDays} / ${sheet.workingDays}`], ["Suggested", money(sheet.suggested)],
  ]
  return (
    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1.5">
      {items.map(([k, v]) => (
        <div key={k} className="rounded-lg bg-zinc-50 dark:bg-zinc-950 px-2 py-1.5">
          <span className="block text-[9px] font-bold uppercase tracking-wider text-zinc-400">{k}</span>
          <span className={`text-xs font-black ${k === "Suggested" ? "text-[var(--primary)]" : "text-zinc-800 dark:text-zinc-200"}`}>{v}</span>
        </div>
      ))}
    </div>
  )
}

/** Every day of the month, coloured by its attendance mark (grey = nothing marked). */
export function AttendanceStrip({ period, days = [] }) {
  if (!period) return null
  const [y, m] = period.split("-").map(Number)
  const count = new Date(y, m, 0).getDate()
  const by = new Map(days.map((d) => [d.date, d]))
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1">
        {Array.from({ length: count }, (_, i) => {
          const date = `${period}-${String(i + 1).padStart(2, "0")}`
          const d = by.get(date)
          return (
            <span key={date} title={`${date}: ${d ? d.status.replace("_", " ") : "not marked"}${d?.late ? " (late)" : ""}`}
              className={`w-5 h-5 rounded text-[9px] font-bold flex items-center justify-center ${d ? `${DAY_CLS[d.status] || "bg-zinc-400"} text-white` : "bg-zinc-100 dark:bg-zinc-800 text-zinc-400"}`}>
              {i + 1}
            </span>
          )
        })}
      </div>
      <p className="text-[10px] text-zinc-400 font-medium">Green present · amber half day · blue leave · red absent · grey not marked</p>
    </div>
  )
}

/** Name, role and the personal details the franchise and store manager keep. */
export function PersonInfo({ person, extra }) {
  const [open, setOpen] = useState(false)
  const i = person.info || {}
  const rows = [
    ["Phone", i.phone], ["Email", i.email], ["Employee code", i.employeeCode], ["Store", i.storeName],
    ["Joined", i.joinedDate ? new Date(i.joinedDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : ""],
    ["Status", i.status], ["Gender", i.gender], ["Date of birth", i.dateOfBirth], ["Address", i.address],
    ["Emergency contact", [i.emergencyContactName, i.emergencyContact].filter(Boolean).join(" · ")],
    ["Shift", [i.shiftType, i.startTime && i.endTime ? `${i.startTime}–${i.endTime}` : ""].filter(Boolean).join(" · ")],
    ["Working days", (i.weeklyWorkingDays || []).join(", ") || "Every day"],
  ].filter(([, v]) => v)
  return (
    <div className="space-y-2">
      <div className="flex items-start justify-between gap-2 flex-wrap">
        <div>
          <p className="text-sm font-black text-zinc-900 dark:text-zinc-100">{i.name} <span className="text-[10px] text-zinc-400 font-bold">{person.type === "manager" ? "Store manager" : i.role || "Kitchen staff"}{i.employeeCode ? ` · ${i.employeeCode}` : ""}</span></p>
          <p className="text-[11px] text-zinc-500 font-medium">{person.salaryType} salary: {person.salary ? money(person.salary) : "not set"}{i.storeName ? ` · ${i.storeName}` : ""}{i.phone ? ` · ${i.phone}` : ""}</p>
        </div>
        <div className="flex items-center gap-2">
          {extra}
          <button onClick={() => setOpen((o) => !o)} className="text-[11px] font-bold text-zinc-500 inline-flex items-center gap-1 cursor-pointer">
            Personal details {open ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          </button>
        </div>
      </div>
      {open && (
        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1 text-xs rounded-xl border border-zinc-200 dark:border-zinc-800 p-3">
          {rows.map(([k, v]) => (
            <div key={k} className="flex gap-2"><dt className="text-zinc-400 font-semibold w-32 shrink-0">{k}</dt><dd className="font-bold text-zinc-800 dark:text-zinc-200 break-words">{v}</dd></div>
          ))}
        </dl>
      )}
    </div>
  )
}

/** Ask the franchise for a month's salary (the store manager, for themselves or a kitchen staff member). */
export function RequestSalaryButton({ path, period, sheet, onDone, label = "Request from franchise" }) {
  const [busy, setBusy] = useState(false)
  const go = async () => {
    setBusy(true)
    try {
      await adminClient.post(path, { period }, REAL)
      toast.success(`Salary for ${monthLabel(period)} requested (${money(sheet?.suggested)})`)
      onDone?.()
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <button disabled={busy || !(sheet?.suggested >= 1)} onClick={go} title={sheet?.suggested >= 1 ? "" : "No attendance worth paying yet"}
      className="px-3 py-2 rounded-lg bg-[var(--primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5">
      {busy && <Loader2 size={12} className="animate-spin" />}{label}
    </button>
  )
}

/** Franchise admin: record a salary it paid without a request (amount defaults to the suggested one). */
export function RecordSalaryModal({ person, month, onClose, onDone }) {
  const [form, setForm] = useState({ amount: month.sheet?.suggested ? String(month.sheet.suggested) : "", method: "bank_transfer", reference: "", note: "", proofUrl: "" })
  const [busy, setBusy] = useState(false)
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const differs = Number(form.amount) !== Number(month.sheet?.suggested)
  const save = async () => {
    setBusy(true)
    try {
      await adminClient.post("/food/franchise/payouts/salaries", { staffId: person.staffId, period: month.period, ...form }, REAL)
      toast.success(`Salary for ${monthLabel(month.period)} recorded as paid`)
      onDone?.()
      onClose()
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setBusy(false)
    }
  }
  const b = person.account
  return (
    <div className="fixed inset-0 z-[300] bg-black/40 flex items-center justify-center p-4" onClick={() => !busy && onClose()}>
      <div className={`w-full max-w-md ${card} p-5 space-y-3 max-h-[90vh] overflow-y-auto`} onClick={(e) => e.stopPropagation()}>
        <div>
          <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Record salary paid</p>
          <h2 className="text-base font-black text-zinc-900 dark:text-zinc-100">{person.info?.name} · {monthLabel(month.period)}</h2>
        </div>
        <SheetSummary sheet={month.sheet} />
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 p-3 text-xs">
          <p className="text-[10px] font-black uppercase tracking-wider text-zinc-400">Pay to</p>
          {b?.accountNumber && <p className="font-bold text-zinc-800 dark:text-zinc-200">{b.accountHolderName} · {b.accountNumber} · {b.ifscCode}</p>}
          {b?.upiId && <p className="font-bold text-zinc-800 dark:text-zinc-200">UPI: {b.upiId}</p>}
          {!b && <p className="text-zinc-500 font-medium">No bank account or UPI saved. Pay in person and record the receipt number.</p>}
        </div>
        <p className="text-xs text-zinc-500 font-medium">Send the money first, then record it here. A month can be paid once.</p>
        <input className={input} placeholder="Amount paid (₹)" inputMode="decimal" value={form.amount} onChange={set("amount")} />
        <select className={input} value={form.method} onChange={set("method")}>
          <option value="bank_transfer">Bank transfer</option>
          <option value="upi">UPI</option>
          <option value="cash">Cash</option>
        </select>
        <input className={input} placeholder={form.method === "cash" ? "Cash receipt number" : "UTR / transaction reference"} value={form.reference} onChange={set("reference")} />
        <input className={input} placeholder={differs ? "Why the amount differs (needed)" : "Note (optional)"} value={form.note} onChange={set("note")} />
        <ProofPicker value={form.proofUrl} method={form.method} onChange={(url) => setForm((f) => ({ ...f, proofUrl: url }))} />
        <div className="flex gap-2">
          <button disabled={busy || !form.reference.trim() || !form.amount || !form.proofUrl || (differs && form.note.trim().length < 5)} onClick={save}
            className="px-3 py-2 rounded-lg bg-[var(--primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5">{busy && <Loader2 size={12} className="animate-spin" />}Record as paid</button>
          <button onClick={onClose} className="px-3 py-2 rounded-lg border border-zinc-200 dark:border-zinc-700 text-xs font-bold cursor-pointer">Cancel</button>
        </div>
      </div>
    </div>
  )
}
