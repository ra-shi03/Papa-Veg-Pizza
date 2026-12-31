import { useEffect, useState } from "react"
import { Loader2, X } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { REAL, errText, Tabs, PageHead, card, money, when } from "@food/components/payouts/PayoutKit"
import { RangeBar, Stat, Table, Pager, day } from "@food/components/revenue/RevenueKit"
import { CashStatus, StatusFilter, CarryingNow, riderCell, useCashFlow, FOOTNOTE } from "@food/components/cashflow/CashFlowKit"

// Super admin: every rupee of a cash order comes to you. Riders keep their pay out of the cash and pay you the rest
// (Razorpay from the app, or cash / bank / UPI at the office, recorded here). You keep GST + platform fee + commission
// and pay the franchise the rest (Payouts), less the rider pay already kept out of the cash.
// Cash at the counter: stores keep the cash of pickup orders paid at the store; your share of it comes off the
// franchise's payouts, and a franchise that owes more than it is owed pays you (Razorpay, or recorded here).
const BASE = "/food/admin/cash-flow"
const TABS = [
  { id: "riders", label: "Riders" },
  { id: "orders", label: "Cash orders" },
  { id: "franchises", label: "By franchise" },
  { id: "counter", label: "Counter cash (franchises)" },
  { id: "payments", label: "Payments received" },
]
const METHOD = { cash: "Cash", bank_transfer: "Bank transfer", upi: "UPI", razorpay: "Razorpay" }
const input = "w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs font-semibold outline-none focus:border-[var(--primary)]"
const label = "text-[10px] font-black uppercase tracking-wider text-zinc-400"

/** Money a rider handed over at the office: Pay to company (at most the dues) or a wallet deposit. */
function ReceiptModal({ rider, onClose, onDone }) {
  const [purpose, setPurpose] = useState(rider.dues > 0 ? "cod_settlement" : "wallet_recharge")
  const [amount, setAmount] = useState(rider.dues > 0 ? String(rider.dues) : "")
  const [method, setMethod] = useState("cash")
  const [reference, setReference] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      await adminClient.post(`${BASE}/riders/${rider.riderId}/receipts`, { purpose, amount, method, reference, note }, REAL)
      toast.success(`Recorded ${money(amount)} from ${rider.name}`)
      onDone()
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className={`${card} w-full max-w-md p-5 space-y-3`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Record payment from {rider.name}</p>
          <button onClick={onClose} className="cursor-pointer"><X size={16} /></button>
        </div>
        <p className="text-[11px] text-zinc-500 font-medium">Owes {money(rider.dues)}{rider.penaltyDue > 0 ? ` (${money(rider.penaltyDue)} gig penalties)` : ""} · wallet balance {money(rider.balance)}</p>
        <label className="block space-y-1"><span className={label}>What is it for</span>
          <select className={input} value={purpose} onChange={(e) => setPurpose(e.target.value)}>
            <option value="cod_settlement" disabled={!(rider.dues > 0)}>Pay to company (cash orders, gig penalties)</option>
            <option value="wallet_recharge">Wallet deposit</option>
          </select>
        </label>
        <label className="block space-y-1"><span className={label}>Amount (₹)</span>
          <input className={input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
        </label>
        <label className="block space-y-1"><span className={label}>Paid by</span>
          <select className={input} value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="cash">Cash</option><option value="bank_transfer">Bank transfer</option><option value="upi">UPI</option>
          </select>
        </label>
        <label className="block space-y-1"><span className={label}>{method === "cash" ? "Cash receipt number" : "UTR / reference"}</span>
          <input className={input} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={40} />
        </label>
        <label className="block space-y-1"><span className={label}>Note (optional)</span>
          <input className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        </label>
        <button disabled={busy} onClick={save} className="w-full py-2.5 rounded-xl bg-[var(--primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-1.5">
          {busy && <Loader2 size={12} className="animate-spin" />}Record payment
        </button>
      </div>
    </div>
  )
}

/** Money a franchise paid by bank transfer / UPI / cash for the counter cash its stores kept (at most what it owes). */
function FranchiseReceiptModal({ franchise, onClose, onDone }) {
  const [amount, setAmount] = useState(franchise.owedToCompany > 0 ? String(franchise.owedToCompany) : "")
  const [method, setMethod] = useState("bank_transfer")
  const [reference, setReference] = useState("")
  const [note, setNote] = useState("")
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      await adminClient.post(`${BASE}/franchises/${franchise.franchiseId}/receipts`, { amount, method, reference, note }, REAL)
      toast.success(`Recorded ${money(amount)} from ${franchise.name}`)
      onDone()
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/40" onClick={onClose}>
      <div className={`${card} w-full max-w-md p-5 space-y-3`} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between">
          <p className="text-sm font-bold text-zinc-900 dark:text-zinc-100">Record payment from {franchise.name}</p>
          <button onClick={onClose} className="cursor-pointer"><X size={16} /></button>
        </div>
        <p className="text-[11px] text-zinc-500 font-medium">Owes {money(franchise.owedToCompany)} for cash its stores kept at the counter (after its payouts)</p>
        <label className="block space-y-1"><span className={label}>Amount (₹)</span>
          <input className={input} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} />
        </label>
        <label className="block space-y-1"><span className={label}>Paid by</span>
          <select className={input} value={method} onChange={(e) => setMethod(e.target.value)}>
            <option value="bank_transfer">Bank transfer</option><option value="upi">UPI</option><option value="cash">Cash</option>
          </select>
        </label>
        <label className="block space-y-1"><span className={label}>{method === "cash" ? "Cash receipt number" : "UTR / reference"}</span>
          <input className={input} value={reference} onChange={(e) => setReference(e.target.value)} maxLength={40} />
        </label>
        <label className="block space-y-1"><span className={label}>Note (optional)</span>
          <input className={input} value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} />
        </label>
        <button disabled={busy} onClick={save} className="w-full py-2.5 rounded-xl bg-[var(--primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer inline-flex items-center justify-center gap-1.5">
          {busy && <Loader2 size={12} className="animate-spin" />}Record payment
        </button>
      </div>
    </div>
  )
}

export default function PlatformCashFlow() {
  const [tab, setTab] = useState("riders")
  const [franchiseId, setFranchiseId] = useState("")
  const [franchises, setFranchises] = useState([])
  const [receiptFor, setReceiptFor] = useState(null)
  const [franchiseReceiptFor, setFranchiseReceiptFor] = useState(null)
  const cf = useCashFlow(BASE, franchiseId ? { franchiseId } : {})
  const t = cf.data?.totals || {}
  const o = cf.data?.outstanding || {}

  // the franchise filter lists those seen with cash orders (kept once seen)
  useEffect(() => {
    if (!franchiseId && cf.data?.byFranchise) setFranchises((prev) => {
      const map = new Map(prev.map((f) => [f.id, f]))
      cf.data.byFranchise.filter((f) => f.franchiseId).forEach((f) => map.set(f.franchiseId, { id: f.franchiseId, name: f.name }))
      return [...map.values()]
    })
  }, [cf.data, franchiseId])

  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl mx-auto">
      <PageHead title="Cash Flow" sub="Cash orders: riders keep their pay and pay you the rest. Who owes what, since when, and what came in." onRefresh={cf.load} loading={cf.loading} />
      <div className="flex flex-wrap items-end gap-2">
        <RangeBar from={cf.from} to={cf.to} onFrom={cf.setFrom} onTo={cf.setTo} options={franchises} optionValue={franchiseId} onOption={setFranchiseId} optionLabel="All franchises" />
        <StatusFilter value={cf.status} onChange={cf.setStatus} />
      </div>
      {cf.loading && !cf.data ? (
        <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
            <Stat label="Owed by riders now" value={o.dues} hint={`${o.ridersOwing || 0} rider(s), all time`} strong />
            <Stat label="Owed by franchises" value={o.franchisesOwe} hint={`${o.franchisesOwing || 0} franchise(s): counter cash beyond their payouts`} />
            <Stat label="Wallets below zero" value={o.walletsBelowZero} hint="From before the cash flow rule" />
            <Stat label="Rider deposits held" value={o.deposits} hint="Covers the cash they carry" />
            <Stat label="Out for delivery" value={cf.data?.carrying?.payable} hint={`${cf.data?.carrying?.orders || 0} cash order(s) to come in`} />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
            <Stat label="Cash collected" value={t.collected} hint={`${t.orders || 0} cash orders in range`} />
            <Stat label="Kept by riders" value={t.riderKept} hint="Off the franchise payouts" />
            <Stat label="Due to you" value={t.payable} />
            <Stat label="Paid" value={t.paid} />
            <Stat label="Still with riders" value={t.pending} />
          </div>
          <CarryingNow carrying={cf.data?.carrying} />
          <Tabs tabs={TABS} value={tab} onChange={setTab} />
          {tab === "riders" ? (
            <Table rows={cf.data?.riders} empty="No rider has held cash yet." columns={[
              { key: "rider", label: "Rider", render: (r) => <span>{r.name}<span className="block text-[10px] text-zinc-400">{r.phone} · {r.franchiseName}</span></span> },
              { key: "dues", label: "Owes", render: (r) => <span>{money(r.dues)}{r.penaltyDue > 0 && <span className="block text-[10px] text-zinc-400">{money(r.penaltyDue)} gig penalties</span>}</span> },
              { key: "oldestPendingAt", label: "Unpaid since", render: (r) => (r.oldestPendingAt ? day(r.oldestPendingAt) : "—") },
              { key: "deposit", label: "Deposit", money: true },
              { key: "balance", label: "Wallet balance", money: true },
              { key: "carrying", label: "Carrying", money: true },
              { key: "cashOrderLimit", label: "Can take", render: (r) => (r.canTakeCashOrders ? `up to ${money(r.cashOrderLimit)}` : "Paused") },
              { key: "act", label: "", render: (r) => <button onClick={() => setReceiptFor(r)} className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold cursor-pointer">Record payment</button> },
            ]} />
          ) : tab === "orders" ? (
            <div className="space-y-2">
              <Table rows={cf.data?.rows} empty="No cash orders in this range." columns={[
                { key: "orderId", label: "Order" },
                { key: "deliveredAt", label: "Delivered", render: (r) => day(r.deliveredAt) },
                { key: "storeName", label: "Store", render: (r) => <span>{r.storeName}<span className="block text-[10px] text-zinc-400">{r.franchiseName}</span></span> },
                { key: "rider", label: "Rider", render: riderCell },
                { key: "collected", label: "Collected", money: true },
                { key: "riderKept", label: "Rider kept", money: true },
                { key: "payable", label: "Due to you", money: true },
                { key: "status", label: "State", render: (r) => <CashStatus status={r.status} pending={r.pending} /> },
              ]} />
              <Pager page={cf.data?.page} pages={cf.data?.pages} total={cf.data?.total} onPage={cf.setPage} />
            </div>
          ) : tab === "franchises" ? (
            <Table rows={cf.data?.byFranchise} empty="No cash orders in this range." columns={[
              { key: "name", label: "Franchise" },
              { key: "orders", label: "Orders" },
              { key: "collected", label: "Collected", money: true },
              { key: "riderKept", label: "Rider kept", money: true },
              { key: "payable", label: "Due to you", money: true },
              { key: "paid", label: "Paid", money: true },
              { key: "pending", label: "Still with riders", money: true },
            ]} />
          ) : tab === "counter" ? (
            <div className="space-y-3">
              <Table rows={cf.data?.franchises} empty="No store has taken cash at the counter yet." columns={[
                { key: "name", label: "Franchise" },
                { key: "counterCollected", label: "Counter cash (range)", render: (r) => <span>{money(r.counterCollected)}<span className="block text-[10px] text-zinc-400">{r.counterOrders} order(s) · your share {money(r.counterForCompany)}</span></span> },
                { key: "storeKeptCash", label: "Kept at counters (all time)", money: true },
                { key: "available", label: "You owe them now", money: true },
                { key: "owedToCompany", label: "They owe you", money: true },
                { key: "paidToCompany", label: "Paid to you", money: true },
                { key: "act", label: "", render: (r) => (r.owedToCompany > 0 ? <button onClick={() => setFranchiseReceiptFor(r)} className="px-2.5 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-700 text-[11px] font-bold cursor-pointer">Record payment</button> : null) },
              ]} />
              <Table rows={cf.data?.counter?.rows} empty="No pickup orders paid in cash at the counter in this range." columns={[
                { key: "orderId", label: "Order" },
                { key: "deliveredAt", label: "Handed over", render: (r) => day(r.deliveredAt) },
                { key: "storeName", label: "Store", render: (r) => <span>{r.storeName}<span className="block text-[10px] text-zinc-400">{r.franchiseName}</span></span> },
                { key: "collected", label: "Cash taken", money: true },
                { key: "franchiseKeeps", label: "Franchise share", money: true },
                { key: "forCompany", label: "Your share", money: true },
              ]} />
            </div>
          ) : (
            <div className="space-y-3">
            <Table rows={cf.data?.payments} empty="No payments yet." columns={[
              { key: "date", label: "When", render: (r) => when(r.date) },
              { key: "rider", label: "Rider", render: riderCell },
              { key: "purpose", label: "For", render: (r) => (r.purpose === "wallet_recharge" ? "Wallet deposit" : "Cash orders") },
              { key: "source", label: "How", render: (r) => <span>{r.source === "office" ? "At the office" : "App"}<span className="block text-[10px] text-zinc-400">{METHOD[r.method] || r.method}</span></span> },
              { key: "reference", label: "Reference", render: (r) => <span>{r.reference}{r.by ? <span className="block text-[10px] text-zinc-400">by {r.by}{r.note ? ` · ${r.note}` : ""}</span> : null}</span> },
              { key: "amount", label: "Amount", money: true },
            ]} />
            <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500 pt-1">From franchises (counter cash)</p>
            <Table rows={cf.data?.franchisePayments} empty="No franchise has paid yet." columns={[
              { key: "date", label: "When", render: (r) => when(r.date) },
              { key: "franchiseName", label: "Franchise" },
              { key: "source", label: "How", render: (r) => <span>{r.source === "office" ? "Recorded here" : "Paid in their panel"}<span className="block text-[10px] text-zinc-400">{METHOD[r.method] || r.method}</span></span> },
              { key: "reference", label: "Reference", render: (r) => <span>{r.reference}{r.by ? <span className="block text-[10px] text-zinc-400">by {r.by}{r.note ? ` · ${r.note}` : ""}</span> : null}</span> },
              { key: "amount", label: "Amount", money: true },
            ]} />
            </div>
          )}
          <p className="text-[10px] text-zinc-400 font-medium">{FOOTNOTE} The figures above the tabs are all time.</p>
        </>
      )}
      {receiptFor && <ReceiptModal rider={receiptFor} onClose={() => setReceiptFor(null)} onDone={() => { setReceiptFor(null); cf.load() }} />}
      {franchiseReceiptFor && <FranchiseReceiptModal franchise={franchiseReceiptFor} onClose={() => setFranchiseReceiptFor(null)} onDone={() => { setFranchiseReceiptFor(null); cf.load() }} />}
    </div>
  )
}
