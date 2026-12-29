import React, { useState } from "react"
import { RotateCcw, X, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"

export default function RefundRequests({ refunds: list = [], onRefresh, loading }) {
  const [selectedRefund, setSelectedRefund] = useState(null)
  const [rejectReason, setRejectReason] = useState("")
  const [actionLoading, setActionLoading] = useState(false)

  const open = (refund) => {
    setRejectReason("")
    setSelectedRefund(refund)
  }

  // Approving puts the amount in the customer's wallet at once; rejecting needs a reason for the store
  const decide = async (decision) => {
    setActionLoading(true)
    try {
      await adminClient.post(`/food/franchise/refunds/${selectedRefund.requestId}/${decision}`, decision === "reject" ? { reason: rejectReason.trim() } : {})
      toast.success(decision === "approve" ? `₹${selectedRefund.amount} added to the customer's wallet` : "Refund request rejected")
      setSelectedRefund(null)
      onRefresh()
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || "That did not work. Try again.")
    } finally {
      setActionLoading(false)
    }
  }

  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-850 p-4 rounded-3xl shadow-sm flex flex-col h-[320px]">
      <div className="flex items-center justify-between mb-3 shrink-0">
        <div>
          <h3 className="text-xs font-black text-zinc-900 dark:text-white flex items-center gap-1.5 uppercase tracking-wide">
            <RotateCcw size={14} className="text-[var(--primary)] animate-pulse" />
            Refund Requests
          </h3>
          <p className="text-[10px] text-zinc-400 font-semibold mt-0.5">Wallet refunds your store managers asked for</p>
        </div>

        <button onClick={onRefresh} className="p-1 text-zinc-400 hover:text-zinc-650 dark:hover:text-zinc-200 cursor-pointer">
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin">
        <table className="min-w-full divide-y divide-zinc-100 dark:divide-zinc-800 text-left">
          <thead>
            <tr className="text-[8px] font-extrabold uppercase text-zinc-400 tracking-wider">
              <th className="py-2 px-2.5">Order ID</th>
              <th className="py-2 px-2.5">Customer</th>
              <th className="py-2 px-2.5">Amount</th>
              <th className="py-2 px-2.5">Reason</th>
              <th className="py-2 px-2.5 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            {loading ? (
              Array.from({ length: 3 }).map((_, idx) => (
                <tr key={idx} className="animate-pulse">
                  <td className="py-3 px-2.5"><div className="h-3 w-16 bg-zinc-100 dark:bg-zinc-800 rounded" /></td>
                  <td className="py-3 px-2.5"><div className="h-3 w-20 bg-zinc-100 dark:bg-zinc-800 rounded" /></td>
                  <td className="py-3 px-2.5"><div className="h-3 w-10 bg-zinc-100 dark:bg-zinc-800 rounded" /></td>
                  <td className="py-3 px-2.5"><div className="h-3 w-28 bg-zinc-100 dark:bg-zinc-800 rounded" /></td>
                  <td className="py-3 px-2.5 text-right"><div className="h-5 w-24 bg-zinc-100 dark:bg-zinc-800 rounded ml-auto" /></td>
                </tr>
              ))
            ) : list.length > 0 ? (
              list.map((refund) => (
                <tr
                  key={refund.requestId}
                  onClick={() => open(refund)}
                  className="hover:bg-[var(--primary)]/[0.03] hover:shadow-inner cursor-pointer transition-all duration-200"
                >
                  <td className="py-2.5 px-2.5 font-bold text-zinc-900 dark:text-white">{refund.id}</td>
                  <td className="py-2.5 px-2.5">{refund.customer}</td>
                  <td className="py-2.5 px-2.5 font-black text-[var(--primary)]">₹{refund.amount}</td>
                  <td className="py-2.5 px-2.5 max-w-[120px] truncate text-zinc-400 font-medium" title={refund.reason}>
                    {refund.reason}
                  </td>
                  <td className="py-2.5 px-2.5 text-right" onClick={(e) => e.stopPropagation()}>
                    <button
                      onClick={() => open(refund)}
                      className="px-2 py-0.5 rounded-lg text-[9px] font-bold bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] transition-all cursor-pointer"
                    >
                      Review
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="5" className="text-center py-12 text-zinc-400">
                  <RotateCcw size={32} className="mx-auto text-zinc-300 dark:text-zinc-700 stroke-[1.5] mb-2" />
                  No pending refund requests found
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Refund Details Modal */}
      {selectedRefund && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-white dark:bg-zinc-900 rounded-[2rem] border border-zinc-150 dark:border-zinc-800 max-w-md w-full overflow-hidden shadow-2xl animate-fade-up text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            {/* Modal Header */}
            <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-950 border-b border-zinc-100 dark:border-zinc-850 flex justify-between items-center">
              <div>
                <span className="text-[9px] font-extrabold uppercase bg-[var(--primary)]/10 text-[var(--primary)] px-2 py-0.5 rounded-full border border-[var(--primary)]/20">
                  Waiting for your decision
                </span>
                <h3 className="text-base font-black text-zinc-900 dark:text-white mt-1">Refund for order {selectedRefund.id}</h3>
              </div>
              <button onClick={() => setSelectedRefund(null)} className="p-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-full hover:bg-[var(--primary)]/10 hover:text-[var(--primary)] transition-colors cursor-pointer">
                <X size={14} />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-6 max-h-[320px] overflow-y-auto scrollbar-thin">
              <div className="space-y-3">
                  <div className="grid grid-cols-2 gap-4 p-3 bg-zinc-50/50 dark:bg-zinc-950/30 border border-zinc-100 dark:border-zinc-850 rounded-2xl">
                    <div>
                      <p className="text-[9px] uppercase text-zinc-400 font-bold">Customer Name</p>
                      <p className="font-extrabold text-zinc-900 dark:text-white mt-0.5">{selectedRefund.customer}</p>
                    </div>
                    <div>
                      <p className="text-[9px] uppercase text-zinc-400 font-bold">Refund Amount</p>
                      <p className="font-extrabold text-[var(--primary)] mt-0.5">₹{selectedRefund.amount}</p>
                    </div>
                  </div>

                  <div>
                    <p className="text-[9px] uppercase text-zinc-400 font-bold mb-1.5">Reason for Request</p>
                    <p className="p-3 bg-zinc-50/50 dark:bg-zinc-950/30 border border-zinc-100 dark:border-zinc-850 rounded-xl leading-relaxed">
                      {selectedRefund.reason}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="refund-reject-reason" className="block text-[9px] uppercase text-zinc-400 font-bold mb-1.5">Why reject it (needed only to reject)</label>
                    <textarea
                      id="refund-reject-reason"
                      rows="2"
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      className="w-full p-2.5 bg-zinc-50 dark:bg-zinc-950 border border-zinc-200 dark:border-zinc-850 rounded-xl outline-none focus:border-[var(--primary)]"
                    />
                  </div>
              </div>
            </div>

            {/* Modal Footer */}
            <div className="px-6 py-4 bg-zinc-50 dark:bg-zinc-950 border-t border-zinc-100 dark:border-zinc-850 flex gap-2">
              <button
                disabled={actionLoading || !rejectReason.trim()}
                onClick={() => decide("reject")}
                className="flex-1 disabled:opacity-50 disabled:cursor-not-allowed py-2 bg-zinc-100 hover:bg-zinc-200 text-zinc-700 dark:bg-zinc-800 dark:hover:bg-zinc-700 dark:text-zinc-200 text-xs font-bold rounded-xl transition-all cursor-pointer flex items-center justify-center gap-1.5 border border-[var(--primary)]/20"
              >
                Reject Refund
              </button>
              <button
                disabled={actionLoading}
                onClick={() => decide("approve")}
                className="flex-1 disabled:opacity-50 py-2 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white text-xs font-bold rounded-xl transition-all shadow-md shadow-[var(--primary)]/10 cursor-pointer flex items-center justify-center gap-1.5 border-0"
              >
                Approve Refund
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
