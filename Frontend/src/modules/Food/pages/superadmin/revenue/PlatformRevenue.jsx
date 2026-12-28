import { useCallback, useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { REAL, errText, Tabs, PageHead, money } from "@food/components/payouts/PayoutKit"
import { RangeBar, Stat, Table, Pager, CHANNEL, ymd, monthStart, day, ruleText, kindText } from "@food/components/revenue/RevenueKit"

// Super admin's share of every order (online payment flow): GST + platform fee + commission. All online money (and COD
// paid by QR, and riders' cash deposits) reaches the super admin; the rest is owed to the franchises (Payouts).
const BASE = "/food/admin/revenue"
const TABS = [
  { id: "overview", label: "Overview" },
  { id: "gst", label: "GST" },
  { id: "platform", label: "Platform fee" },
  { id: "commission", label: "Commission" },
]

export default function PlatformRevenue() {
  const [tab, setTab] = useState("overview")
  const [from, setFrom] = useState(monthStart())
  const [to, setTo] = useState(ymd(new Date()))
  const [franchiseId, setFranchiseId] = useState("")
  const [franchises, setFranchises] = useState([])
  const [page, setPage] = useState(1)
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(true)

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = { from, to, page, ...(franchiseId ? { franchiseId } : {}), ...(tab !== "overview" ? { tab } : {}) }
      const res = await adminClient.get(BASE, { ...REAL, params })
      const d = res?.data?.data || null
      setData(d)
      // the franchise filter lists those with orders in the range (kept once seen)
      if (!franchiseId && d?.byFranchise) setFranchises((prev) => {
        const map = new Map(prev.map((f) => [f.id, f]))
        d.byFranchise.filter((f) => f.franchiseId).forEach((f) => map.set(f.franchiseId, { id: f.franchiseId, name: f.name }))
        return [...map.values()]
      })
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setLoading(false)
    }
  }, [from, to, page, franchiseId, tab])
  useEffect(() => { load() }, [load])
  useEffect(() => { setPage(1) }, [from, to, franchiseId, tab])

  const t = data?.totals || {}
  const columns = {
    gst: [{ key: "gst", label: "GST", money: true }],
    platform: [{ key: "platformFee", label: "Platform fee", money: true }],
    commission: [
      { key: "commissionBase", label: "Franchise revenue", money: true },
      { key: "rule", label: "Rate", render: (r) => ruleText(r.commissionRule) },
      { key: "commission", label: "Commission", money: true },
    ],
  }[tab] || []

  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl mx-auto">
      <PageHead title="Revenue" sub="Your share of every order: GST, platform fee and the commission cut from each franchise's revenue." onRefresh={load} loading={loading} />
      <RangeBar from={from} to={to} onFrom={setFrom} onTo={setTo} options={franchises} optionValue={franchiseId} onOption={setFranchiseId} optionLabel="All franchises" />
      <Tabs tabs={TABS} value={tab} onChange={setTab} />

      {loading && !data ? (
        <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" /></div>
      ) : tab === "overview" ? (
        <div className="space-y-4">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Stat label="Overall revenue" value={t.overall} hint="GST + platform fee + commission" strong />
            <Stat label="GST" value={t.gst} hint="Collected on food and handling" />
            <Stat label="Platform fee" value={t.platformFee} hint="Charged to customers" />
            <Stat label="Commission" value={t.commission} hint="Cut from franchise revenue" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Stat label="Collected from customers" value={t.collected} hint={`${t.orders || 0} orders (${t.delivered || 0} delivered, ${t.cancelled || 0} cancelled with fee)`} />
            <Stat label="Owed to franchises" value={t.franchiseDue ?? t.franchiseNet} hint={t.riderKeptCash > 0 ? `After commission, less ${money(t.riderKeptCash)} rider pay kept from cash` : "Their revenue after commission"} />
            <Stat label={CHANNEL.online} value={t.byChannel?.online} hint="Razorpay at checkout" />
            <Stat label={CHANNEL.cod_online} value={t.byChannel?.cod_online} hint="Rider's QR at the door" />
          </div>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Stat label={CHANNEL.cash} value={t.byChannel?.cash} hint="Riders keep their pay, pay you the rest" />
            <Stat label="Cash still with riders" value={data?.cashWithRiders?.dues} hint={`${data?.cashWithRiders?.riders || 0} rider(s), all time · Cash Flow`} />
            <Stat label={CHANNEL.wallet} value={t.byChannel?.wallet} hint="Customer wallet" />
          </div>
          <p className="text-xs font-bold text-zinc-500">By franchise</p>
          <Table rows={data?.byFranchise} empty="No orders in this range." columns={[
            { key: "name", label: "Franchise" },
            { key: "orders", label: "Orders" },
            { key: "gst", label: "GST", money: true },
            { key: "platformFee", label: "Platform fee", money: true },
            { key: "commission", label: "Commission", money: true },
            { key: "overall", label: "Your revenue", money: true },
            { key: "franchiseDue", label: "Owed to franchise", money: true },
          ]} />
        </div>
      ) : (
        <div className="space-y-2">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            <Stat label={TABS.find((x) => x.id === tab)?.label} value={tab === "gst" ? t.gst : tab === "platform" ? t.platformFee : t.commission} strong hint="In this range" />
          </div>
          <Table rows={data?.rows} columns={[
            { key: "orderId", label: "Order" },
            { key: "date", label: "Date", render: (r) => day(r.date) },
            { key: "storeName", label: "Store", render: (r) => <span>{r.storeName}<span className="block text-[10px] text-zinc-400">{r.franchiseName}</span></span> },
            { key: "channel", label: "Payment", render: (r) => <span>{CHANNEL[r.channel]}<span className="block text-[10px] text-zinc-400">{kindText(r.kind)}</span></span> },
            { key: "customerPaid", label: "Customer paid", money: true },
            ...columns,
          ]} />
          <Pager page={data?.page} pages={data?.pages} total={data?.total} onPage={setPage} />
        </div>
      )}
      {data && <p className="text-[10px] text-zinc-400 font-medium">By order date. Delivered orders, and cancelled orders where a cancellation fee was kept. Fully refunded orders count for nothing.</p>}
    </div>
  )
}
