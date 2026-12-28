import { useState } from "react"
import { Loader2 } from "lucide-react"
import { Tabs, PageHead, card, money } from "@food/components/payouts/PayoutKit"
import { RangeBar, Stat, Table, Pager, day } from "@food/components/revenue/RevenueKit"
import { CashStatus, StatusFilter, CarryingNow, riderCell, useCashFlow, FOOTNOTE } from "@food/components/cashflow/CashFlowKit"

// Store manager: this store's cash orders. The rider collects the bill, keeps their pay and pays the company the rest.
// Shows who collected what and whether it reached the company; no rider wallet balances, no commission.
// Pickup orders paid in cash at the counter: the store keeps that cash (the franchise admin settles the company's share).
const TABS = [{ id: "orders", label: "Cash orders" }, { id: "riders", label: "By rider" }, { id: "counter", label: "At the counter" }]

export default function StoreCashFlow() {
  const [tab, setTab] = useState("orders")
  const cf = useCashFlow("/food/store/cash-flow")
  const t = cf.data?.totals || {}
  const counter = cf.data?.counter || {}
  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl mx-auto">
      <PageHead title="Cash Flow" sub="Cash orders of your store: what each rider collected, kept as their pay, and paid to the company." onRefresh={cf.load} loading={cf.loading} />
      <div className="flex flex-wrap items-end gap-2">
        <RangeBar from={cf.from} to={cf.to} onFrom={cf.setFrom} onTo={cf.setTo} />
        <StatusFilter value={cf.status} onChange={cf.setStatus} />
      </div>
      {cf.loading && !cf.data ? (
        <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" /></div>
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5">
            <Stat label="Cash collected" value={t.collected} hint={`${t.orders || 0} cash orders`} strong />
            <Stat label="Kept by riders" value={t.riderKept} hint="Their pay, out of the cash" />
            <Stat label="To the company" value={t.payable} hint="Collected minus rider pay" />
            <Stat label="Paid to company" value={t.paid} />
            <Stat label="Still with riders" value={t.pending} hint="Not paid yet" />
          </div>
          <CarryingNow carrying={cf.data?.carrying} />
          {counter.totals?.orders > 0 && (
            <p className={`${card} p-3 text-xs font-semibold text-zinc-600 dark:text-zinc-300`}>
              {money(counter.totals.collected)} taken in cash at the counter for {counter.totals.orders} pickup order(s) in this range. Keep it with the store's cash: your franchise admin settles the company's share.
            </p>
          )}
          <Tabs tabs={TABS} value={tab} onChange={setTab} />
          {tab === "orders" ? (
            <div className="space-y-2">
              <Table rows={cf.data?.rows} empty="No cash orders in this range." columns={[
                { key: "orderId", label: "Order" },
                { key: "deliveredAt", label: "Delivered", render: (r) => day(r.deliveredAt) },
                { key: "rider", label: "Rider", render: riderCell },
                { key: "collected", label: "Collected", money: true },
                { key: "riderKept", label: "Rider kept", money: true },
                { key: "payable", label: "To company", money: true },
                { key: "status", label: "State", render: (r) => <CashStatus status={r.status} pending={r.pending} /> },
              ]} />
              <Pager page={cf.data?.page} pages={cf.data?.pages} total={cf.data?.total} onPage={cf.setPage} />
            </div>
          ) : tab === "counter" ? (
            <Table rows={counter.rows} empty="No pickup orders paid in cash at the counter in this range." columns={[
              { key: "orderId", label: "Order" },
              { key: "deliveredAt", label: "Handed over", render: (r) => day(r.deliveredAt) },
              { key: "customerName", label: "Customer" },
              { key: "collected", label: "Cash taken", money: true },
            ]} />
          ) : (
            <Table rows={cf.data?.byRider} empty="No cash orders in this range." columns={[
              { key: "rider", label: "Rider", render: riderCell },
              { key: "orders", label: "Orders" },
              { key: "collected", label: "Collected", money: true },
              { key: "riderKept", label: "Kept", money: true },
              { key: "payable", label: "To company", money: true },
              { key: "paid", label: "Paid", money: true },
              { key: "pending", label: "Still with rider", money: true },
            ]} />
          )}
          <p className="text-[10px] text-zinc-400 font-medium">{FOOTNOTE}</p>
        </>
      )}
    </div>
  )
}
