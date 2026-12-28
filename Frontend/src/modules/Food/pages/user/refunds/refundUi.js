// Shared by the order details refund card, the request sheet and My refunds.

export const REFUND_STATUS = {
  pending: { label: "Waiting for approval", chip: "bg-amber-50 text-amber-700 dark:bg-amber-500/10 dark:text-amber-400" },
  processing: { label: "Being paid", chip: "bg-sky-50 text-sky-700 dark:bg-sky-500/10 dark:text-sky-400" },
  processed: { label: "Refunded", chip: "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-400" },
  rejected: { label: "Not approved", chip: "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400" },
  failed: { label: "Could not be paid", chip: "bg-red-50 text-red-700 dark:bg-red-500/10 dark:text-red-400" },
}

export const refundStatusOf = (status) => REFUND_STATUS[status] || REFUND_STATUS.pending

// Where the money goes once the super admin approves it
export const destinationLabel = (d) => (d === "source" ? "Original payment method" : "Papa Veg Wallet")

export const rupees = (v) => `₹${(Math.round((Number(v) || 0) * 100) / 100).toLocaleString("en-IN")}`

export const refundWhen = (value) =>
  value
    ? new Date(value).toLocaleString("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", hour12: true })
    : ""

export const errorText = (err, fallback) => err?.response?.data?.message || err?.response?.data?.error || fallback
