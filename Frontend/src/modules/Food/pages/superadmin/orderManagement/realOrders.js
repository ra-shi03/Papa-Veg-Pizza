// The super admin's order screens on real data: GET /food/admin/orders (list) and /food/admin/orders/:id (one order),

import { adminAPI } from "@food/api"
import { adminClient } from "@/services/api/axios"

const STATUS = {
  created: "Placed", confirmed: "Confirmed", preparing: "Preparing", ready_for_pickup: "Packed", reached_pickup: "Packed",
  picked_up: "Out For Delivery", reached_drop: "Out For Delivery", delivered: "Delivered",
  cancelled_by_user: "Cancelled", cancelled_by_store: "Cancelled", cancelled_by_admin: "Cancelled", cancelled: "Cancelled",
}
const ROLE = { USER: "Customer", STORE: "Store", STORE_MANAGER: "Store Manager", KITCHEN_STAFF: "Kitchen Staff", DELIVERY_PARTNER: "Rider", ADMIN: "Admin", SYSTEM: "System" }
const METHOD = { cash: "COD", wallet: "Wallet", razorpay: "Online", razorpay_qr: "QR" }
const PAID = ["paid", "authorized", "captured", "settled"]
const num = (v) => Number(v) || 0

/** Late in the kitchen (same rule as the store's Delayed Orders page): minutes past the time the food was promised. */
const delayOf = (o) => {
  const due = o.kitchen?.expectedReadyAt
  if (!due || o.kitchen?.delayResolvedAt || !["confirmed", "preparing"].includes(o.orderStatus)) return 0
  const late = Date.now() - new Date(due).getTime()
  return late > 0 ? Math.max(1, Math.floor(late / 60000)) : 0
}
const delayLabel = (m) => (!m ? "" : m < 60 ? `${m} min late` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min late` : `${Math.floor(m / 1440)} d late`)

const idOf = (v) => (v && typeof v === "object" ? String(v._id || "") : String(v || ""))
const statusOf = (o) => {
  const s = STATUS[o.orderStatus] || "Placed"
  return s === "Packed" && idOf(o.dispatch?.deliveryPartnerId) ? "Assigned" : s
}

/** What the rider recorded on the way (photos and times), for the delivery proof block. */
export const proofOf = (o) => ({
  billImageUrl: o.deliveryState?.billImageUrl || "",
  billImageAt: o.deliveryState?.billImageAt || null,
  handoverPhotoUrl: o.deliveryVerification?.handoverPhotoUrl || "",
  handoverPhotoAt: o.deliveryVerification?.handoverPhotoAt || null,
  dropOtpVerified: o.deliveryVerification?.dropOtp?.verified === true,
  pickedUpAt: o.deliveryState?.pickedUpAt || null,
  deliveredAt: o.deliveryState?.deliveredAt || null,
})

/** The staff who worked an order, once each: [{ _id, name }] */
export const staffOf = (kitchen = {}) => {
  const seen = new Set()
  const out = []
  const add = (p) => {
    const id = idOf(p?.staffId) || idOf(p?.userId)
    if (!id || seen.has(id)) return
    seen.add(id)
    out.push({ _id: id, name: p.name || "" })
  }
  ;(kitchen.crew || []).forEach(add)
  ;["pizza_chef", "baking_chef", "packaging_staff"].forEach((slot) => add(kitchen.staff?.[slot]))
  return out
}

export function toAdminOrder(o, { franchises = new Map(), stores = new Map() } = {}) {
  const pricing = o.pricing || {}
  const pay = o.payment || {}
  const addr = o.deliveryAddress || {}
  const [lng, lat] = addr.location?.coordinates || []
  const storeId = idOf(o.storeId)
  const st = stores.get(storeId) || (typeof o.storeId === "object" ? o.storeId : {}) || {}
  const franchiseId = idOf(o.franchiseId) || String(st.franchiseId || "")
  const partner = o.dispatch?.deliveryPartnerId && typeof o.dispatch.deliveryPartnerId === "object" ? o.dispatch.deliveryPartnerId : null
  const items = (o.items || []).map((i, idx) => {
    const qty = num(i.quantity) || 1
    return { _id: `${o._id}-${idx}`, productName: i.name || "Item", variant: [i.size, i.crust].filter(Boolean).join(" / "), quantity: qty, unitPrice: num(i.price), taxAmount: 0, subtotal: num(i.price) * qty }
  })
  return {
    _id: String(o._id),
    orderNumber: o.order_id || o.orderId || String(o._id),
    customerId: idOf(o.userId),
    franchiseId,
    storeId,
    deliveryPartnerId: partner ? String(partner._id || "") : idOf(o.dispatch?.deliveryPartnerId),
    subtotal: num(pricing.subtotal),
    taxAmount: num(pricing.tax),
    discountAmount: num(pricing.discount),
    deliveryFee: num(pricing.deliveryFee),
    grandTotal: num(pricing.total),
    orderType: o.isPickup === true ? "Pickup" : "Delivery",
    paymentMethod: METHOD[pay.method] || pay.method || "",
    paymentStatus: PAID.includes(pay.status) ? "Paid" : pay.status === "refunded" ? "Refunded" : pay.status === "failed" ? "Failed" : "Pending",
    orderStatus: statusOf(o),
    delayMinutes: delayOf(o),
    delayText: delayLabel(delayOf(o)),
    couponCode: pricing.couponCode || "",
    specialInstructions: o.note || "",
    createdAt: o.createdAt,
    updatedAt: o.updatedAt,
    eta: o.kitchen?.expectedReadyAt ? new Date(o.kitchen.expectedReadyAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "",
    customer: {
      _id: idOf(o.userId),
      name: o.customerName || o.userId?.name || o.userId?.fullName || "Customer",
      phone: o.customerPhone || o.userId?.phone || "",
      email: o.customerEmail || o.userId?.email || "",
      address: [addr.street, addr.city, addr.state, addr.zipCode].filter(Boolean).join(", "),
      lat: Number.isFinite(lat) ? lat : undefined,
      lng: Number.isFinite(lng) ? lng : undefined,
    },
    store: { _id: storeId, name: st.storeName || st.name || "Store", phone: st.phone || "", address: st.address || [st.area, st.city].filter(Boolean).join(", "), city: st.city || "", manager: "", timings: "", prepEta: "", lat: st.latitude, lng: st.longitude },
    franchise: { _id: franchiseId, name: franchises.get(franchiseId)?.name || "", city: franchises.get(franchiseId)?.city || "" },
    deliveryPartner: partner ? { _id: String(partner._id || ""), name: partner.name || partner.fullName || "", phone: partner.phone || "", vehicleNumber: partner.vehicleNumber || "", currentLat: o.lastRiderLocation?.coordinates?.[1], currentLng: o.lastRiderLocation?.coordinates?.[0] } : {},
    // who worked the order: the staff put on it, and on older orders the people on its stations
    staff: staffOf(o.kitchen),
    items,
    itemsCount: items.reduce((s, i) => s + i.quantity, 0),
    payment: {
      txnId: pay.razorpay?.paymentId || "", gateway: pay.method || "", time: o.createdAt,
      refundStatus: pay.refund?.status || "none", refundAmount: num(pay.refund?.amount),
    },
    delivery: proofOf(o),
    _raw: { statusHistory: o.statusHistory || [] },
  }
}

const lookups = async () => {
  const [f, s] = await Promise.all([adminAPI.getFranchises().catch(() => null), adminAPI.getStores({ limit: 1000 }).catch(() => null)])
  const franchiseList = Array.isArray(f?.data?.data) ? f.data.data : []
  const storeList = s?.data?.data?.stores || []
  return {
    franchiseList, storeList,
    franchises: new Map(franchiseList.map((x) => [String(x._id), x])),
    stores: new Map(storeList.map((x) => [String(x._id), x])),
  }
}

// The franchise / store names and filter lists are read again at most every 30 seconds
let cache = { at: 0, promise: null }
const cachedLookups = () => {
  if (!cache.promise || Date.now() - cache.at > 30000) cache = { at: Date.now(), promise: lookups() }
  return cache.promise
}

const picked = (v) => (v && v !== "All" ? v : undefined)
const STAGE = {
  Placed: "placed", Confirmed: "confirmed", Preparing: "preparing", Packed: "packed", Assigned: "assigned",
  "Out For Delivery": "out_for_delivery", Delivered: "delivered", Cancelled: "cancelled",
}
const METHOD_KEY = { COD: "cash", Wallet: "wallet", Online: "razorpay", QR: "razorpay_qr" }

/** The screen's filters as the server's query (the server searches, filters, sorts and pages over every order). */
const toQuery = (f = {}) => ({
  search: String(f.search || "").trim() || undefined,
  franchiseId: picked(f.franchise),
  storeId: picked(f.store),
  city: picked(f.city),
  orderType: picked(f.orderType),
  paymentMethod: METHOD_KEY[f.paymentMethod],
  paymentStatus: picked(f.paymentStatus),
  stage: STAGE[f.orderStatus] || f.stage,
  riderId: picked(f.rider),
  delayed: f.delayedOnly ? "true" : undefined,
  startDate: f.fromDate ? new Date(`${f.fromDate}T00:00:00`).toISOString() : undefined,
  endDate: f.toDate ? new Date(`${f.toDate}T23:59:59.999`).toISOString() : undefined,
})

export async function fetchAdminOrders(filters = {}, page = 1, limit = 5, sortBy = "createdAt", sortOrder = "desc") {
  const [res, lk] = await Promise.all([adminAPI.getOrders({ ...toQuery(filters), page, limit, sortBy, sortOrder }), cachedLookups()])
  const data = res?.data?.data || {}
  const total = num(data.total ?? data.meta?.total ?? data.pagination?.total)
  return { orders: (data.orders || []).map((o) => toAdminOrder(o, lk)), total, page, pages: Math.ceil(total / limit) }
}

/** Every order that matches (for the export), read 100 at a time. */
export async function fetchAllAdminOrders(filters = {}) {
  const all = []
  for (let page = 1; ; page += 1) {
    const { orders, total } = await fetchAdminOrders(filters, page, 100)
    all.push(...orders)
    if (orders.length < 100 || all.length >= total) return all
  }
}

/** The number cards, counted by the server over every order. */
export async function fetchAdminKpis() {
  const s = (await adminAPI.getOrdersSummary())?.data?.data || {}
  const stage = s.stages || {}
  return {
    totalOrders: num(s.totalOrders), todayOrders: num(s.todayOrders), completedOrders: num(stage.delivered), pendingOrders: num(stage.live),
    cancelledOrders: num(stage.cancelled), refundedOrders: num(s.refundedOrders), aov: num(s.averageOrderValue), totalRevenue: num(s.paidRevenue),
    live: {
      activeCount: num(stage.live), preparingCount: num(stage.confirmed) + num(stage.preparing), packedCount: num(stage.packed),
      assignedCount: num(stage.assigned), transitCount: num(stage.out_for_delivery), delayedCount: num(s.delayedOrders),
    },
  }
}

export async function fetchAdminOrder(orderId) {
  const [res, lk] = await Promise.all([adminAPI.getOrderById(orderId), cachedLookups()])
  const raw = res?.data?.data?.order
  if (!raw) throw new Error("Order not found")
  return toAdminOrder(raw, lk)
}

export async function fetchAdminOrderLogs(orderId) {
  const o = await fetchAdminOrder(orderId)
  return (o._raw.statusHistory || []).map((h, i) => ({
    _id: `${o._id}-log-${i}`, orderId: o._id, status: STATUS[h.to] || h.to || "", updatedBy: ROLE[h.byRole] || h.byRole || "System",
    role: ROLE[h.byRole] || h.byRole || "System", remarks: h.note || "", createdAt: h.at,
  }))
}

export async function fetchAdminTracking(orderId) {
  const o = await fetchAdminOrder(orderId)
  return {
    orderId: o._id, orderNumber: o.orderNumber, status: o.orderStatus, rider: o.deliveryPartner?.name ? o.deliveryPartner : null, eta: o.eta || "",
    customerLat: o.customer.lat, customerLng: o.customer.lng, storeLat: o.store.lat, storeLng: o.store.lng,
    riderLat: o.deliveryPartner?.currentLat, riderLng: o.deliveryPartner?.currentLng, lastUpdated: new Date().toISOString(),
  }
}

/** The franchise and store lists for the filters, from the server. */
export async function fetchFilterOptions() {
  const lk = await cachedLookups()
  return {
    franchises: lk.franchiseList.map((f) => ({ _id: String(f._id), name: f.name, city: f.city || "" })),
    stores: lk.storeList.map((s) => ({ _id: String(s._id), name: s.storeName, city: s.city || "", franchiseId: String(s.franchiseId || "") })),
  }
}

/** Orders still in progress (not delivered, not cancelled), for the live tracking screen. */
export async function fetchLiveOrders(filters = {}, page = 1, limit = 5, sortBy = "createdAt", sortOrder = "desc") {
  const result = await fetchAdminOrders({ ...filters, stage: "live" }, page, limit, sortBy, sortOrder)
  return { ...result, orders: result.orders.map((o) => ({ ...o, expectedDeliveryTime: o.eta })) }
}

/** One live order with its rider's last known position (no position is invented). */
export async function fetchLiveTracking(orderId) {
  const o = await fetchAdminOrder(orderId)
  const p = o.deliveryPartner || {}
  return {
    orderId: o._id, orderNumber: o.orderNumber, orderStatus: o.orderStatus, createdAt: o.createdAt,
    expectedDeliveryTime: o.eta, delayMinutes: o.delayMinutes, delayText: o.delayText, grandTotal: o.grandTotal, paymentMethod: o.paymentMethod, orderType: o.orderType,
    customer: o.customer, store: o.store, franchise: { name: o.franchise.name },
    rider: p.name ? { _id: p._id, name: p.name, phone: p.phone, vehicleNumber: p.vehicleNumber || "", lat: p.currentLat, lng: p.currentLng, status: o.orderStatus } : null,
  }
}

/** The order's real status history as timeline events. */
export async function fetchOrderEvents(orderId) {
  const logs = await fetchAdminOrderLogs(orderId)
  return logs.map((l) => ({ id: l._id, event: l.status, time: l.createdAt ? new Date(l.createdAt).toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit" }) : "", user: l.updatedBy, role: l.role }))
}

export async function fetchRiderDetails(riderId) {
  const res = await adminAPI.getDeliveryPartnerById(riderId)
  const d = res?.data?.data?.delivery
  if (!d) throw new Error("Rider not found")
  return { _id: d._id, name: d.name || "", phone: d.phone || "", vehicleNumber: d.vehicleNumber || "", status: d.availabilityStatus || "offline", averageRating: d.rating || 0, avatar: d.profilePhoto || "", lat: d.lastLat, lng: d.lastLng }
}

export async function fetchCustomerDetails(customerId) {
  const [res, past] = await Promise.all([adminAPI.getCustomerById(customerId), adminClient.get(`/food/admin/customers/${customerId}/history`).catch(() => null)])
  const c = res?.data?.data?.customer || res?.data?.data || {}
  const { orders = [], addresses = [] } = past?.data?.data || {}
  if (!c || !(c._id || c.id)) throw new Error("Customer not found")
  return { _id: c._id || c.id, name: c.name || "", phone: c.phone || "", address: c.address || addresses[0] || "", recentOrders: orders.slice(0, 5).map((o) => o.orderNumber), lifetimeOrders: c.totalOrders || 0, lifetimeSpend: c.totalSpent || 0, notes: "" }
}
