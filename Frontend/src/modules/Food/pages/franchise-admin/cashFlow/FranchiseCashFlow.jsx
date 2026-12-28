import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { initRazorpayPayment } from "@food/utils/razorpay"
import { getCompanyNameAsync } from "@food/utils/businessSettings"
import { Tabs, PageHead, card, money, when, REAL, errText } from "@food/components/payouts/PayoutKit"
import { RangeBar, Stat, Table, Pager, day } from "@food/components/revenue/RevenueKit"
import { CashStatus, StatusFilter, CarryingNow, riderCell, useCashFlow, FOOTNOTE } from "@food/components/cashflow/CashFlowKit"

// Franchise admin: cash orders of all its stores. Riders keep their pay out of the cash (the franchise's own cost), so
// that pay is not paid to them again and comes off what the super admin pays the franchise. What a rider still owes is
// shown for this franchise's orders only.
//
// Cash at the counter: pickup orders paid in cash at a store. The store keeps the cash, so the company's share of it
// (GST + platform fee + commission) comes off what the super admin pays the franchise. When the franchise owes more than
// it is owed, it pays the rest here (Pay to company, Razorpay) or by bank transfer the super admin records.
const TABS = [{ id: "orders", label: "Cash orders" }, { id: "stores", label: "By store" }, { id: "riders", label: "By rider" }, { id: "counter", label: "At the counter" }]
const METHOD = { razorpay: "Razorpay", bank_transfer: "Bank transfer", upi: "UPI", cash: "Cash" }

/** What the franchise owes the company after netting against its payouts, and the Pay to company button. */
function CompanyAccount({ company, onDone }) {
  const owed = Number(company?.owedToCompany) || 0
  const [amount, setAmount] = useState("")
  const [busy, setBusy] = useState(false)
  useEffect(() => { setAmount(owed > 0 ? String(owed) : "") }, [owed])
  if (!company) return null

  const pay = async () => {
    const amt = Math.round(Number(amount) * 100) / 100
    if (!(amt >= 1)) return toast.error("Enter an amount of at least ₹1")
    if (amt > owed + 0.005) return toast.error(`Your franchise owes ${money(owed)}: pay at most that`)
    setBusy(true)
    try {
      const res = await adminClient.post("/food/franchise/cash-flow/pay", { amount: amt }, REAL)
      const rp = res?.data?.data?.razorpay
      if (!rp?.orderId || !rp?.key) throw new Error("Payment gateway not ready. Please try again.")
      await initRazorpayPayment({
        key: rp.key, amount: rp.amount, currency: rp.currency || "INR", order_id: rp.orderId,
        name: await getCompanyNameAsync(), description: `Franchise: paid to company - ${money(amt)}`,
        handler: async (r) => {
          try {
            await adminClient.post("/food/franchise/cash-flow/pay/verify", {
              razorpayOrderId: r.razorpay_order_id, razorpayPaymentId: r.razorpay_payment_id, razorpaySignature: r.razorpay_signature,
            }, REAL)
            toast.success(`Paid ${money(amt)} to the company`)
            onDone()
          } catch (e) {
            toast.error(errText(e))
          } finally {
            setBusy(false)
          }
        },
        onError: (e) => { toast.error(e?.description || "Payment failed"); setBusy(false) },
        onClose: () => setBusy(false),
      })
    } catch (e) {
      toast.error(errText(e))
      setBusy(false)
    }
  }

  return (
    <div className={`${card} p-4 space-y-3`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">With the company (all time)</p>
          {owed > 0 ? (
            <p className="text-lg font-black text-rose-600">You owe {money(owed)}</p>
          ) : (
            <p className="text-lg font-black text-emerald-600">You owe nothing</p>
          )}
          <p className="text-[11px] text-zinc-500 font-medium max-w-xl">
            Your stores kept {money(company.storeKeptCash)} taken in cash at the counter. The company's share of it comes off what the super admin pays you
            {owed > 0 ? "; it is more than you are owed right now, so pay the rest." : ` (you are owed ${money(company.available)} now, see Payouts).`}
            {company.onHold ? ` Orders from the last ${company.holdHours || 24} h count once the hold is over.` : ""}
          </p>
        </div>
        {owed > 0 && (
          <div className="flex items-end gap-2">
            <input className="h-10 w-28 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 text-xs font-semibold outline-none" inputMode="decimal"
              value={amount} onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ""))} aria-label="Amount to pay" />
            <button disabled={busy} onClick={pay} className="h-10 px-4 rounded-xl bg-[var(--primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5">
              {busy && <Loader2 size={12} className="animate-spin" />}Pay to company
            </button>
          </div>
        )}
      </div>
      {company.payments?.length > 0 && (
        <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 divide-y divide-zinc-100 dark:divide-zinc-800 text-[11px]">
          {company.payments.map((p) => (
            <div key={p.id} className="flex justify-between gap-2 px-3 py-1.5">
              <span className="text-zinc-500">{when(p.date)} · {p.source === "office" ? "Recorded by the company" : "Paid here"} · {METHOD[p.method] || p.method}{p.reference ? ` · ${p.reference}` : ""}</span>
              <span className={`font-bold ${p.status === "Completed" ? "text-emerald-600" : "text-zinc-400"}`}>{money(p.amount)}{p.status === "Pending" ? " (paying now)" : ""}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default function FranchiseCashFlow() {
  const [tab, setTab] = useState("orders")
  const [storeId, setStoreId] = useState("")
  const cf = useCashFlow("/food/franchise/cash-flow", storeId ? { storeId } : {})
  const t = cf.data?.totals || {}
  const counter = cf.data?.counter || {}
  const ct = counter.totals || {}
  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl mx-auto">
      <PageHead title="Cash Flow" sub="Cash orders of your stores: collected by riders, their pay kept, the rest paid to the super admin." onRefresh={cf.load} loading={cf.loading} />
      <div className="flex flex-wrap items-end gap-2">
        <RangeBar from={cf.from} to={cf.to} onFrom={cf.setFrom} onTo={cf.setTo} options={cf.data?.stores} optionValue={storeId} onOption={setStoreId} optionLabel="All stores" />
        <StatusFilter value={cf.status} onChange={cf.setStatus} />
      </div>
      {cf.loading && !cf.data ? (
        <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
            <Stat label="Cash collected" value={t.collected} hint={`${t.orders || 0} cash orders`} strong />
            <Stat label="Kept by riders" value={t.riderKept} hint="Rider pay, out of the cash" />
            <Stat label="To the super admin" value={t.payable} hint="Collected minus rider pay" />
            <Stat label="Paid by riders" value={t.paid} />
            <Stat label="Still with riders" value={t.pending} hint="On your orders" />
          </div>
          {cf.data?.payoutEffect?.riderKeptCash > 0 && (
            <p className={`${card} p-3 text-xs font-semibold text-zinc-600 dark:text-zinc-300`}>
              {money(cf.data.payoutEffect.riderKeptCash)} of rider pay was kept out of the cash in this range. {cf.data.payoutEffect.note}
            </p>
          )}
          <CompanyAccount company={cf.data?.company} onDone={cf.load} />
          <CarryingNow carrying={cf.data?.carrying} showStore />
          <Tabs tabs={TABS} value={tab} onChange={setTab} />
          {tab === "orders" ? (
            <div className="space-y-2">
              <Table rows={cf.data?.rows} empty="No cash orders in this range." columns={[
                { key: "orderId", label: "Order" },
                { key: "deliveredAt", label: "Delivered", render: (r) => day(r.deliveredAt) },
                { key: "storeName", label: "Store" },
                { key: "rider", label: "Rider", render: riderCell },
                { key: "collected", label: "Collected", money: true },
                { key: "riderKept", label: "Rider kept", money: true },
                { key: "payable", label: "To super admin", money: true },
                { key: "status", label: "State", render: (r) => <CashStatus status={r.status} pending={r.pending} /> },
              ]} />
              <Pager page={cf.data?.page} pages={cf.data?.pages} total={cf.data?.total} onPage={cf.setPage} />
            </div>
          ) : tab === "stores" ? (
            <Table rows={cf.data?.byStore} empty="No cash orders in this range." columns={[
              { key: "name", label: "Store" },
              { key: "orders", label: "Orders" },
              { key: "collected", label: "Collected", money: true },
              { key: "riderKept", label: "Rider kept", money: true },
              { key: "payable", label: "To super admin", money: true },
              { key: "paid", label: "Paid", money: true },
              { key: "pending", label: "Still with riders", money: true },
            ]} />
          ) : tab === "counter" ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <Stat label="Cash at the counter" value={ct.collected} hint={`${ct.orders || 0} pickup order(s), kept by your stores`} strong />
                <Stat label="Your share" value={ct.franchiseKeeps} hint="Order + packaging, after commission" />
                <Stat label="Company's share" value={ct.forCompany} hint="GST + platform fee + commission: off your payouts" />
              </div>
              <Table rows={counter.byStore} empty="No pickup orders paid in cash in this range." columns={[
                { key: "name", label: "Store" },
                { key: "orders", label: "Orders" },
                { key: "collected", label: "Cash taken", money: true },
                { key: "franchiseKeeps", label: "Your share", money: true },
                { key: "forCompany", label: "Company's share", money: true },
              ]} />
              <Table rows={counter.rows} empty="No pickup orders paid in cash in this range." columns={[
                { key: "orderId", label: "Order" },
                { key: "deliveredAt", label: "Handed over", render: (r) => day(r.deliveredAt) },
                { key: "storeName", label: "Store" },
                { key: "collected", label: "Cash taken", money: true },
                { key: "franchiseKeeps", label: "Your share", money: true },
                { key: "forCompany", label: "Company's share", money: true },
              ]} />
            </div>
          ) : (
            <Table rows={cf.data?.byRider} empty="No cash orders in this range." columns={[
              { key: "rider", label: "Rider", render: riderCell },
              { key: "orders", label: "Orders" },
              { key: "collected", label: "Collected", money: true },
              { key: "riderKept", label: "Kept", money: true },
              { key: "payable", label: "To super admin", money: true },
              { key: "paid", label: "Paid", money: true },
              { key: "pending", label: "Still owed (your orders)", money: true },
            ]} />
          )}
          <p className="text-[10px] text-zinc-400 font-medium">{FOOTNOTE}</p>
        </>
      )}
    </div>
  )
}
