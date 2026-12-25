import { useCallback, useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { REAL, errText, money, card, Tabs, BalanceCards, AccountCard, PayoutList, PayoutDrawer, RequestBox, PageHead } from "@food/components/payouts/PayoutKit"

// Franchise admin (online payment flow): pay what its stores' riders ask for and salary requests from store managers,
// and ask the super admin for the franchise's revenue after commission. "Not received" reports on what the franchise
// paid are decided by the super admin. Salaries can also be paid from the Salaries page.
const BASE = "/food/franchise/payouts"

export default function FranchisePayouts() {
  const [tab, setTab] = useState("topay")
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

  const incoming = desk?.incoming || []
  const disputes = desk?.disputes || []
  const mine = desk?.myRequests || []
  const open = [...incoming, ...disputes, ...mine].find((p) => p.id === openId) || null
  const pendingMine = mine.find((p) => p.status === "pending")

  return (
    <div className="p-4 lg:p-6 space-y-4 max-w-6xl mx-auto">
      <PageHead title="Payouts" sub="Pay your riders and salary requests, and request your revenue after commission from the super admin." onRefresh={load} loading={loading} />
      <Tabs value={tab} onChange={setTab} tabs={[
        { id: "topay", label: "To pay", count: incoming.filter((p) => p.status === "pending").length },
        { id: "disputes", label: "Not received reports", count: disputes.filter((p) => p.dispute?.status === "open").length },
        { id: "mine", label: "From the super admin" },
      ]} />

      {loading && !desk ? (
        <div className="py-16 flex justify-center"><Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" /></div>
      ) : tab === "topay" ? (
        <div className="space-y-3">
          <p className="text-xs text-zinc-500 font-medium">Riders ask for what they earned on your stores' deliveries; store managers ask for their own and their kitchen staff's salary. Send the money to the account shown, then mark it paid with the UTR. <Link to="/franchise-admin/salaries" className="font-bold text-[var(--primary)]">Salaries with attendance</Link></p>
          <PayoutList rows={incoming} onOpen={(p) => setOpenId(p.id)} showKind empty="Nothing to pay yet." />
        </div>
) : tab === "disputes" ? (
        <div className="space-y-2">
          <p className="text-xs text-zinc-500 font-medium">Someone says a payment marked paid never arrived. The super admin checks the proof and decides; reports on payments a store made before the change are decided here.</p>
          <PayoutList rows={disputes} onOpen={(p) => setOpenId(p.id)} showKind empty="No reports." />
        </div>
      ) : (
        <div className="space-y-3">
          <div className={`${card} p-3 text-xs font-semibold text-zinc-600 dark:text-zinc-300`}>
            Revenue from cleared orders {money(desk?.balance?.revenue)} − super admin commission {money(desk?.balance?.commission)}. GST and the platform fee stay with the super admin.
          </div>
          <BalanceCards balance={desk?.balance} holdHours={desk?.holdHours} />
          <AccountCard account={desk?.account} title="Franchise payout account" onSave={async (body) => { await adminClient.put(`${BASE}/account`, body, REAL); await load() }} />
          <RequestBox available={desk?.balance?.available} who="the platform"
            disabledReason={pendingMine ? `A request of ${money(pendingMine.amount)} is already waiting with the super admin.` : !desk?.account ? "Add the franchise payout account first." : !(desk?.balance?.available >= 1) ? "Nothing to request yet." : ""}
            onRequest={async (body) => { await adminClient.post(`${BASE}/request`, body, REAL); await load() }} />
          <PayoutList rows={mine} onOpen={(p) => setOpenId(p.id)} who={() => "Franchise payout"} empty="No request sent yet." />
        </div>
      )}

      {open && (
        <PayoutDrawer payout={open} base={BASE} onClose={() => setOpenId(null)} onDone={load}
          canPay={open.kind !== "franchise_payout"} canReject={open.kind !== "franchise_payout"}
          canReport={open.kind === "franchise_payout"} canResolve={open.payer?.type === "store"} />
      )}
    </div>
  )
}
