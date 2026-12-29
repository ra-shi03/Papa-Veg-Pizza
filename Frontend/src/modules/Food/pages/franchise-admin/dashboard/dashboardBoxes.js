import { adminClient } from "@/services/api/axios"

const ago = (v) => {
  const min = Math.max(0, Math.round((Date.now() - new Date(v)) / 60000))
  if (min < 60) return `${min} min ago`
  if (min < 1440) return `${Math.round(min / 60)} h ago`
  return `${Math.round(min / 1440)} d ago`
}

const read = (url, params) => adminClient.get(url, { params, _isFallback: true }).then((res) => res.data?.data || {}).catch((err) => {
  console.error("Dashboard box could not load:", url, err?.message)
  return {}
})

/**
 * The four boxes at the foot of the dashboard: latest reviews, refund requests waiting for a decision, open complaints,
 * and one feed of all of those (low ratings only), newest first. One that fails stays empty; the others still show.
 */
export async function loadDashboardBoxes() {
  const [rev, ref, com] = await Promise.all([
    read("/food/franchise/overview/reviews"),
    read("/food/franchise/refunds", { status: "pending" }),
    read("/food/admin/stores/complaints/desk", { limit: 50 }),
  ])

  const reviews = (rev.rows || []).map((r) => ({
    id: r._id, customer: r.customerName || "Customer", store: r.storeName || "", rating: r.rating,
    review: r.comment || "Rating only, no comment", reply: r.reply?.text || (typeof r.reply === "string" ? r.reply : ""), at: r.createdAt,
  }))
  const refunds = (ref.refunds || []).map((r) => ({
    requestId: r.id, id: r.orderNumber || "", customer: r.customerName || "Customer", store: r.storeName || "",
    amount: r.amount, reason: r.reason || "No reason given", at: r.createdAt,
  }))
  const complaints = (com.complaints || []).filter((c) => c.status === "Open" || c.status === "In Progress").map((c) => ({
    ticketId: c._id, id: c.ticketNumber, customer: c.customerName || "Customer", store: c.storeName || "",
    priority: String(c.priority || "medium").toLowerCase(), description: c.description || c.category || "", at: c.createdAt,
  }))

  const alerts = [
    ...complaints.map((c) => ({ id: `c-${c.ticketId}`, type: "complaint", title: `Complaint from ${c.customer}`, detail: `${c.store}: ${c.description}`, at: c.at, path: "customer-complaints" })),
    ...refunds.map((r) => ({ id: `r-${r.requestId}`, type: "refund", title: `Refund of ₹${r.amount} to decide`, detail: `${r.store}, order ${r.id}: ${r.reason}`, at: r.at, path: "refund-requests" })),
    ...reviews.filter((r) => r.rating <= 2).map((r) => ({ id: `v-${r.id}`, type: "review", title: `${r.rating} star rating from ${r.customer}`, detail: `${r.store}: ${r.review}`, at: r.at, path: "reviews-ratings" })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 20).map((a) => ({ ...a, time: ago(a.at) }))

  return { reviews: reviews.slice(0, 20), refunds, complaints, alerts }
}
