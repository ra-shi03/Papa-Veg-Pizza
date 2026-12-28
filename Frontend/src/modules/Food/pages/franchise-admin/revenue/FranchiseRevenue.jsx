import { useCallback, useEffect, useState } from "react"
import { Link } from "react-router-dom"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { REAL, errText, Tabs, PageHead, money } from "@food/components/payouts/PayoutKit"
import { RangeBar, Stat, Table, Pager, CHANNEL, ymd, monthStart, day, ruleText, kindText } from "@food/components/revenue/RevenueKit"

// Franchise revenue (online payment flow): order amount (after coupon) + packaging (with handling) + delivery fee +
// cancellation fee. The super admin's commission is cut from that total; the rest is paid to the franchise (Payouts),
// which pays its store managers, kitchen staff and riders (Salaries, Payouts).
const BASE = "/food/franchise/revenue"
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "order", label: "Order amount" },
  { id: "packaging", label: "Packaging fee" },
  { id: "delivery", label: "Delivery fee" },
  { id: "cancellation", label: "Cancellation fee" },
]
const TAB_COL = { order: ["food", "Order amount"], packaging: ["packaging", "Packaging + handling"], delivery: ["delivery", "Delivery fee"], cancellation: ["cancellation", "Cancellation fee"] }
const TAB_TOTAL = { order: "food", packaging: "packaging", delivery: "delivery", cancellation: "cancellation" }

export default function FranchiseRevenue() {
  const [tab, setTab] = useState("overview")
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(ymd(new Date()))
  const [storeId, setStoreId] = useState("")
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = { from, to, page, ...(storeId ? { storeId } : {}), ...(tab !== "overview" ? { tab } : {}) }
      const res = await adminClient.get(BASE, { ...REAL, params })
      setData(res?.data?.data || null)
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setLoading(false)
    }
  }, [from, to, page, storeId, tab])
  useEffect(() => { load() }, [load])
  useEffect(() => { setPage(1) }, [from, to, storeId, tab])

  const t = data?.totals || {}
  const b = data?.balance || {}
  const [colKey, colLabel] = TAB_COL[tab] || []

  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl mx-auto">
      <PageHead title="Revenue" sub="Your revenue from every order, the super admin's commission cut from it, and what is left for you." onRefresh={load} loading={loading} />
      <RangeBar from={from} to={to} onFrom={setFrom} onTo={setTo} options={data?.stores} optionValue={storeId} onOption={setStoreId} optionLabel="All stores" />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {loading && !data ? (
        <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" /></div>
      ) : tab === "overview" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Stat label="Overall revenue" value={t.revenue} hint="Order + packaging + delivery + cancellation" strong />
            <Stat label="Commission to super admin" value={t.commission} hint="Cut from the overall revenue" />
            <Stat label="Your revenue after commission" value={t.net} hint={`${t.orders || 0} orders in this range`} strong />
            <Stat label="Rider pay on these orders" value={t.riderPay} hint={t.riderKeptCash > 0 ? `${money(t.riderKeptCash)} kept from cash: due to you ${money(t.due)}` : "You pay riders (Payouts)"} />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Stat label="Order amount" value={t.food} hint="Food, after coupon discounts" />
            <Stat label="Packaging fee" value={t.packaging} hint="Packaging + handling charge" />
            <Stat label="Delivery fee" value={t.delivery} />
            <Stat label="Cancellation fee" value={t.cancellation} hint="Kept on late cancellations" />
          </div>
          <div className="flex items-center justify-between">
            <p className="text-xs font-bold text-zinc-500">Owed by the super admin now (all time)</p>
            <Link to="/franchise-admin/payouts" className="text-xs font-bold text-[var(--primary)]">Request payout</Link>
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Stat label="Available to request" value={b.available} strong hint="After the 24 h hold" />
            <Stat label="On hold" value={b.onHold} hint="Orders of the last 24 h" />
            <Stat label="Requested, waiting" value={b.pending} />
            <Stat label="Received so far" value={b.paid} />
          </div>
          <p className="text-xs font-bold text-zinc-500">By store</p>
          <Table rows={data?.byStore} columns={[
            { key: "name", label: "Store" },
            { key: "orders", label: "Orders" },
            { key: "food", label: "Order amount", money: true },
            { key: "packaging", label: "Packaging", money: true },
            { key: "delivery", label: "Delivery", money: true },
            { key: "cancellation", label: "Cancellation", money: true },
            { key: "revenue", label: "Revenue", money: true },
            { key: "commission", label: "Commission", money: true },
            { key: "net", label: "After commission", money: true },
          ]} />
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Stat label={colLabel} value={t[TAB_TOTAL[tab]]} strong hint="In this range" />
          </div>
          <Table rows={data?.rows} columns={[
            { key: "orderId", label: "Order" },
            { key: "date", label: "Date", render: (r) => day(r.date) },
            { key: "storeName", label: "Store" },
            { key: "channel", label: "Payment", render: (r) => <span>{CHANNEL[r.channel]}<span className="block text-[10px] text-zinc-400">{kindText(r.kind)}</span></span> },
            { key: colKey, label: colLabel, money: true },
            { key: "revenue", label: "Order revenue", money: true },
            { key: "commission", label: "Commission", render: (r) => <span>₹{Number(r.commission || 0).toLocaleString("en-IN")}<span className="block text-[10px] text-zinc-400">{ruleText(r.commissionRule)}</span></span> },
            { key: "net", label: "After commission", money: true },
          ]} />
          <Pager page={data?.page} pages={data?.pages} total={data?.total} onPage={setPage} />
        </div>
      )}
      {data && <p className="text-[10px] text-zinc-400 font-medium">By order date. Delivered orders, and cancelled orders where a cancellation fee was kept. GST and the platform fee belong to the super admin and are not part of your revenue.</p>}
    </div>
  )
}
