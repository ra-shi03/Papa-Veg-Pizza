import { useEffect, useState } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { Loader2, Wallet, CreditCard, X } from "lucide-react"
import { toast } from "sonner"
import { userAPI } from "@food/api"
import { destinationLabel, errorText, rupees, refundWhen } from "./refundUi"

const REASONS = ["Food quality", "Wrong item", "Missing item", "Late delivery", "Order cancelled", "Other"]

/**
 * Bottom sheet to ask for a refund on one order. `info` is GET /food/user/refunds/order/:orderId (canRequest, maxAmount,
 * destinations, windowEndsAt). The server checks everything again; this only helps the customer ask for what it will take.
 */
export default function RefundRequestSheet({ open, orderId, orderNumber, info, onClose, onDone }) {
  const max = Number(info?.maxAmount) || 0
  const destinations = info?.destinations?.length ? info.destinations : ["wallet"]
  const [reason, setReason] = useState("")
  const [note, setNote] = useState("")
  const [full, setFull] = useState(true)
  const [amount, setAmount] = useState("")
  const [destination, setDestination] = useState("wallet")
  const [sending, setSending] = useState(false)

  useEffect(() => {
    if (!open) return
    setReason("")
    setNote("")
    setFull(true)
    setAmount("")
    setDestination("wallet")
  }, [open])

  const part = Number(amount)
  const partOk = full || (amount !== "" && part > 0 && part <= max && /^\d+(\.\d{1,2})?$/.test(String(amount)))
  const text = [reason, note.trim()].filter(Boolean).join(": ")
  const canSend = !!reason && (reason !== "Other" || note.trim().length >= 3) && partOk && !sending

  const send = async () => {
    if (!canSend) return
    setSending(true)
    try {
      const res = await userAPI.requestRefund({
        orderId,
        reason: text,
        destination,
        ...(full ? {} : { amount: part }),
      })
      toast.success("Refund request sent. We will let you know once it is reviewed.")
      onDone?.(res?.data?.data?.refund || null)
    } catch (err) {
      toast.error(errorText(err, "Could not send the refund request"))
    } finally {
      setSending(false)
    }
  }

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          className="fixed inset-0 z-40 flex items-end justify-center bg-black/50 backdrop-blur-[2px]"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          onClick={() => !sending && onClose?.()}
        >
          <motion.div
            role="dialog"
            aria-label="Request a refund"
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] dark:bg-[#161616]"
            initial={{ y: "100%" }} animate={{ y: 0 }} exit={{ y: "100%" }} transition={{ type: "spring", damping: 28, stiffness: 320 }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-extrabold text-gray-900 dark:text-gray-100">Request a refund</h2>
                <p className="text-xs text-gray-500">Order #{orderNumber} · up to {rupees(max)}</p>
              </div>
              <button type="button" onClick={onClose} disabled={sending} aria-label="Close" className="rounded-full p-1.5 text-gray-500 hover:bg-gray-100 dark:hover:bg-gray-800">
                <X className="h-5 w-5" />
              </button>
            </div>

            <p className="mb-2 text-xs font-bold uppercase tracking-wide text-gray-400">What went wrong?</p>
            <div className="flex flex-wrap gap-2">
              {REASONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => setReason(r)}
                  className={`rounded-full border px-3 py-1.5 text-xs font-semibold active:scale-95 ${reason === r ? "border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]" : "border-gray-200 text-gray-600 dark:border-gray-700 dark:text-gray-300"}`}
                >
                  {r}
                </button>
              ))}
            </div>
            <textarea
              value={note}
              onChange={(e) => setNote(e.target.value.slice(0, 400))}
              rows={3}
              placeholder={reason === "Other" ? "Tell us what happened (required)" : "Anything else we should know? (optional)"}
              className="mt-3 w-full resize-none rounded-xl border border-gray-200 bg-transparent p-3 text-sm text-gray-800 outline-none focus:border-[var(--primary)] dark:border-gray-700 dark:text-gray-100"
            />

            <p className="mb-2 mt-4 text-xs font-bold uppercase tracking-wide text-gray-400">How much?</p>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" onClick={() => setFull(true)} className={`rounded-xl border p-3 text-left active:scale-[0.98] ${full ? "border-[var(--primary)] bg-[var(--primary)]/5" : "border-gray-200 dark:border-gray-700"}`}>
                <span className="block text-sm font-bold text-gray-900 dark:text-gray-100">{rupees(max)}</span>
                <span className="block text-[11px] text-gray-500">Everything left on this order</span>
              </button>
              <button type="button" onClick={() => setFull(false)} className={`rounded-xl border p-3 text-left active:scale-[0.98] ${!full ? "border-[var(--primary)] bg-[var(--primary)]/5" : "border-gray-200 dark:border-gray-700"}`}>
                <span className="block text-sm font-bold text-gray-900 dark:text-gray-100">Part of it</span>
                <span className="block text-[11px] text-gray-500">Choose an amount</span>
              </button>
            </div>
            {!full && (
              <div className="mt-2">
                <div className="flex items-center rounded-xl border border-gray-200 px-3 focus-within:border-[var(--primary)] dark:border-gray-700">
                  <span className="text-sm font-bold text-gray-500">₹</span>
                  <input
                    type="number"
                    inputMode="decimal"
                    min="1"
                    max={max}
                    step="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder={`1 to ${max}`}
                    className="w-full bg-transparent px-2 py-2.5 text-sm text-gray-800 outline-none dark:text-gray-100"
                  />
                </div>
                {amount !== "" && !partOk && <p className="mt-1 text-[11px] text-red-500">Enter an amount from ₹1 to {rupees(max)}</p>}
              </div>
            )}

            {destinations.length > 1 && (
              <>
                <p className="mb-2 mt-4 text-xs font-bold uppercase tracking-wide text-gray-400">Refund to</p>
                <div className="space-y-2">
                  {destinations.map((d) => {
                    const Icon = d === "source" ? CreditCard : Wallet
                    return (
                      <button key={d} type="button" onClick={() => setDestination(d)} className={`flex w-full items-center gap-3 rounded-xl border p-3 text-left active:scale-[0.99] ${destination === d ? "border-[var(--primary)] bg-[var(--primary)]/5" : "border-gray-200 dark:border-gray-700"}`}>
                        <Icon className="h-4 w-4 text-gray-500" />
                        <span className="flex-1">
                          <span className="block text-sm font-semibold text-gray-900 dark:text-gray-100">{destinationLabel(d)}</span>
                          <span className="block text-[11px] text-gray-500">{d === "source" ? "Back to the card / UPI you paid with (takes a few working days)" : "Instantly usable on your next order"}</span>
                        </span>
                      </button>
                    )
                  })}
                </div>
              </>
            )}
            {destinations.length === 1 && (
              <p className="mt-4 flex items-center gap-2 text-xs text-gray-500"><Wallet className="h-4 w-4" /> Approved refunds go to your Papa Veg Wallet.</p>
            )}
            {info?.windowEndsAt && <p className="mt-2 text-[11px] text-gray-400">You can ask until {refundWhen(info.windowEndsAt)}.</p>}

            <button
              type="button"
              onClick={send}
              disabled={!canSend}
              className="mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[var(--primary)] py-3 text-sm font-bold text-white shadow-md active:scale-[0.98] disabled:opacity-50"
            >
              {sending && <Loader2 className="h-4 w-4 animate-spin" />}
              {sending ? "Sending" : `Request ${full ? rupees(max) : partOk && amount !== "" ? rupees(part) : "refund"}`}
            </button>
            <p className="mt-2 text-center text-[11px] text-gray-400">Our team reviews every request. Nothing is charged to you.</p>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
