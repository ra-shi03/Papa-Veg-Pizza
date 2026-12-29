import { useState, useEffect, useCallback, useRef } from "react";
import { toast } from "sonner";
import { adminClient } from "@/services/api/axios";

import { breakdown, dailySeries, shareByStore } from "./orderStats";

// Customers have no photo: a picture of their first letter
const avatarOf = (name) => {
  const letter = (String(name || "C").match(/[\p{L}\p{N}]/u)?.[0] || "C").toUpperCase();
  return `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40"><rect width="40" height="40" fill="#e4e4e7"/><text x="20" y="26" font-family="sans-serif" font-size="17" font-weight="700" text-anchor="middle" fill="#52525b">${letter}</text></svg>`)}`;
};

// A franchise admin watches orders; the store changes them (accept, staff, rider, cancel). Every chart and figure below
// is worked out from the orders loaded here (the last 30 days, plus older ones when asked for) and the refund requests.
let dbOrders = [];
// Wallet refunds the store managers of this franchise asked for (GET /food/franchise/refunds). Approving credits the
// customer's wallet at once; there is no later "process" step.
let dbRefundRequests = [];
const REFUND_UI_STATUS = { pending: "Pending", processing: "Pending", processed: "Processed", rejected: "Rejected", failed: "Failed" };
const mapRefundRequest = (r) => ({
  requestId: r.id,
  orderNumber: r.orderNumber,
  customer: { name: r.customerName || "Customer", phone: "", avatar: avatarOf(r.customerName) },
  store: { storeId: r.storeId || "", storeName: r.storeName || "", name: r.storeName || "" },
  refundAmount: Number(r.amount) || 0,
  refundStatus: REFUND_UI_STATUS[r.status] || r.status,
  requestedAt: r.createdAt,
  processedAt: r.processedAt || null,
  reason: r.reason || "",
  description: r.reason || "",
  attachments: [],
  approvedBy: r.status === "processed" ? "Franchise Admin" : "",
  paymentTransactionId: "",
  paymentInfo: { processedAmount: r.status === "processed" ? Number(r.amount) || 0 : 0, processingDate: r.processedAt || null },
  timeline: [
    { status: "Requested", updatedBy: "Store Manager", timestamp: r.createdAt, remarks: r.reason || "" },
    ...(r.status === "processed" ? [{ status: "Approved", updatedBy: "Franchise Admin", timestamp: r.processedAt, remarks: "Credited to the customer's wallet." }] : []),
    ...(r.status === "rejected" ? [{ status: "Rejected", updatedBy: "Franchise Admin", timestamp: r.processedAt, remarks: r.rejectionReason || "" }] : []),
  ],
});
export const syncRefundRequests = async () => {
  try {
    const res = await adminClient.get("/food/franchise/refunds", { params: { status: "All" }, _isFallback: true });
    const list = res?.data?.data?.refunds;
    dbRefundRequests = Array.isArray(list) ? list.map(mapRefundRequest) : [];
    notifyListeners();
  } catch (err) {
    toast.error(err?.response?.data?.message || "Could not load the refund requests");
  }
};
// Simple Pub/Sub for Query Invalidation
const listeners = new Set();
const notifyListeners = () => {
  listeners.forEach((listener) => listener());
};

const FRANCHISE_STATUS = {
  payment_verified: "Pending",
  awaiting_confirmation: "Pending",
  confirmed: "Confirmed",
  preparing: "Preparing",
  baking: "Baking",
  packaging: "Packed",
  ready: "Ready For Pickup",
  out_for_delivery: "Out For Delivery",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

const toFranchiseOrder = (o) => {
  const status = o.deliveryPartnerId && o.status === "ready" ? "Rider Assigned" : FRANCHISE_STATUS[o.status] || "Pending";
  const addr = o.deliveryAddress || {};
  const staffNames = Object.values(o.assignedStaff || {}).filter(Boolean).map((p) => p.name);
  const online = o.paymentMethod !== "COD";
  const cancelled = status === "Cancelled";
  const cancelledAt = [...(o.timeline || [])].reverse().find((t) => String(t.status).startsWith("cancelled"))?.timestamp || o.createdAt;
  const role = o.orderStatus === "cancelled_by_user" ? "CUSTOMER" : o.orderStatus === "cancelled_by_admin" ? "SYSTEM" : "STORE";
  const refundRequired = online && o.paymentStatus !== "pending";
  const review = o.feedback?.store;
  return {
    id: o._id,
    orderNumber: o.orderNumber,
    customerId: o.customerId || "",
    acceptedAt: o.acceptedAt || null,
    readyAt: o.readyAt || null,
    deliveredAt: o.deliveredAt || null,
    deliveryMinutes: o.totalDuration ?? null,   // from the customer placing it to it being delivered
    rating: review ? { rating: review.rating, review: review.comment, createdAt: review.ratedAt, riderRating: o.feedback?.deliveryPartner?.rating || null } : null,
    // the staff who worked the order (named on the order details)
    staff: o.assignedStaffList || [],
    customer: {
      name: o.customer?.name || "Customer",
      phone: o.customer?.phone || "",
      email: o.customer?.email || "",
      avatar: avatarOf(o.customer?.name),
      address: [addr.houseNumber, addr.landmark, addr.city, addr.pincode].filter(Boolean).join(", "),
      coords: null,
    },
    store: { storeId: o.storeId, name: o.storeName || "Store" },
    orderType: "Delivery",
    placedAt: o.createdAt,
    estimatedDeliveryTime: o.expectedReadyAt || o.createdAt,
    orderStatus: status,
    pricing: {
      subtotal: o.subtotal,
      tax: o.taxes,
      deliveryFee: o.deliveryCharges,
      discount: o.discountAmount,
      total: o.grandTotal,
    },
    paymentMethod: online ? "Online" : "Cash",
    paymentStatus: o.paymentStatus === "paid" ? "Paid" : o.paymentStatus === "refunded" ? "Refunded" : "Pending",
    transactionId: "",
    couponApplied: null,
    deliveryPartner: o.deliveryPartnerId
      ? { riderId: o.deliveryPartnerId, name: o.deliveryPartner?.name || "Assigned rider", vehicleType: [o.deliveryPartner?.vehicleType, o.deliveryPartner?.vehicleName].filter(Boolean).join(" · "), phone: o.deliveryPartner?.phone || "" }
      : null,
    deliveryProof: o.delivery || null,
    items: (o.items || []).map((i) => ({
      productId: i.productId,
      productName: i.name,
      variant: [i.size, i.variant].filter(Boolean).join(" / "),
      quantity: i.quantity,
      price: i.unitPrice,
      image: i.image,
      specialInstructions: [...(i.customizations?.extraToppings || []).map((t) => `+ ${t}`), i.customizations?.specialInstructions].filter(Boolean).join(", "),
    })),
    timeline: (o.timeline || []).map((t) => ({ status: t.status, updatedBy: t.note || "System", timestamp: t.timestamp })),
    remarks: o.kitchenNote || "",
    kitchen: { supervisor: o.kitchenSupervisor?.name || "", staff: staffNames, stage: o.kitchenStage },
    ...(cancelled ? {
      cancellation: {
        cancelledBy: role === "CUSTOMER" ? "Customer" : role === "SYSTEM" ? "Admin" : "Store",
        role,
        reason: o.cancelReason || "No reason given",
        remarks: "",
        refundRequired,
        refundAmount: refundRequired ? o.refundAmount || o.grandTotal : 0,
        refundStatus: !refundRequired ? "None" : o.refundStatus === "processed" ? "Completed" : o.refundStatus === "failed" ? "Failed" : "Pending",
        createdAt: cancelledAt,
      },
    } : {}),
  };
};

const PAGE = 200;
const FIRST_DAYS = 30;        // loaded when a page opens; older orders come with "Load older orders"
let loaded = { from: null, all: false, loadingOlder: false };   // which orders are in memory
let syncTimer = null;
let syncing = null;           // the load in progress, so two are never running together
let lastSyncAt = 0;
let paused = false;
const newOrderListeners = new Set();

// Someone else signed in without a page reload: never show them the previous account's orders
let account = null;
const accountId = () => {
  try { const u = JSON.parse(localStorage.getItem("admin_user") || "null"); return String(u?._id || u?.id || u?.email || ""); } catch { return ""; }
};
const resetForAccount = () => {
  const id = accountId();
  if (account !== null && account !== id) {
    dbOrders = [];
    dbRefundRequests = [];
    loaded = { from: null, all: false, loadingOlder: false };
    lastSyncAt = 0;
  }
  account = id;
};

const fetchOrders = async (params) => {
  const res = await adminClient.get("/food/franchise/orders", { params: { limit: PAGE, ...params }, _isFallback: true });
  return Array.isArray(res?.data?.data) ? res.data.data : [];
};

const addOrders = (list) => {
  if (!list.length) return;
  const byId = new Map(dbOrders.map((o) => [o.id, o]));
  list.forEach((o) => byId.set(o._id, toFranchiseOrder(o)));
  dbOrders = [...byId.values()].sort((a, b) => new Date(b.placedAt) - new Date(a.placedAt));
  notifyListeners();
};

// Page after page, from newest to oldest, until there are no more (or `pages` pages). True when the end was reached.
const fetchPages = async (params, pages = Infinity) => {
  let before = params.before;
  for (let n = 0; n < pages; n += 1) {
    const list = await fetchOrders({ ...params, ...(before ? { before } : {}) });
    addOrders(list);
    if (list.length < PAGE) return true;
    before = list[list.length - 1]._id;
  }
  return false;
};

const runSync = async () => {
  const startedAt = Date.now();
  try {
    if (!loaded.from) {
      const from = new Date();
      from.setHours(0, 0, 0, 0);
      from.setDate(from.getDate() - FIRST_DAYS);
      await fetchPages({ from: from.toISOString() });
      loaded = { ...loaded, from };
      notifyListeners();
    } else {
      // only what changed since the last read, with a minute to spare
      const known = new Set(dbOrders.map((o) => o.id));
      const newest = dbOrders[0]?.placedAt;
      await fetchPages({ changedWithin: Math.ceil((startedAt - lastSyncAt) / 1000) + 60 });
      const fresh = dbOrders.filter((o) => !known.has(o.id) && (!newest || new Date(o.placedAt) >= new Date(newest)));
      if (fresh.length) newOrderListeners.forEach((fn) => fn(fresh));
    }
    lastSyncAt = startedAt;
  } catch (err) {
    console.warn("Could not load franchise orders:", err?.message);
  }
};

export const syncFranchiseOrders = () => {
  syncing = syncing || runSync().finally(() => { syncing = null; });
  return syncing;
};

/** Up to 1,000 more orders from before the ones already loaded. */
const loadOlderOrders = async () => {
  if (loaded.loadingOlder || loaded.all || !loaded.from) return;
  loaded = { ...loaded, loadingOlder: true };
  notifyListeners();
  try {
    const oldest = dbOrders[dbOrders.length - 1];
    const all = await fetchPages(oldest ? { before: oldest.id } : {}, 5);
    const from = dbOrders.length ? new Date(dbOrders[dbOrders.length - 1].placedAt) : loaded.from;
    loaded = { from: from < loaded.from ? from : loaded.from, all, loadingOlder: false };
  } catch (err) {
    loaded = { ...loaded, loadingOlder: false };
    toast.error(err?.response?.data?.message || "Could not load older orders");
  }
  notifyListeners();
};

/** Which orders the page is showing, and the way to get older ones. */
export function useLoadedOrders() {
  const [state, setState] = useState(loaded);
  useEffect(() => {
    const update = () => setState(loaded);
    update();
    return subscribe(update);
  }, []);
  return { ...state, loadOlder: loadOlderOrders };
}

/** Calls `onNew(orders)` when an order comes in while the page is open. */
export function useNewOrders(onNew) {
  const fn = useRef(onNew);
  fn.current = onNew;
  useEffect(() => {
    const listener = (orders) => fn.current(orders);
    newOrderListeners.add(listener);
    return () => newOrderListeners.delete(listener);
  }, []);
}

/** Stops / starts the automatic refresh (Live Orders > Auto Poll). */
export const pauseOrderPolling = (value) => { paused = value; };

// Polls while at least one screen is subscribed, so new orders and kitchen progress appear live.
const subscribe = (listener) => {
  if (!listeners.size) resetForAccount();
  listeners.add(listener);
  if (listeners.size === 1) {
    syncFranchiseOrders();
    syncTimer = setInterval(() => { if (!paused) syncFranchiseOrders(); }, 8000);
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
  };
};

// placed in the chosen days; "today" also keeps older orders that are still being worked on
const inDays = (o, range) => {
  const start = new Date();
  start.setHours(0, 0, 0, 0);
  const placed = new Date(o.placedAt);
  const daysBack = (n) => { const d = new Date(start); d.setDate(d.getDate() - n); return d; };
  if (range === "yesterday") return placed >= daysBack(1) && placed < start;
  if (range === "week") return placed >= daysBack(6);
  return placed >= start || !["Delivered", "Cancelled"].includes(o.orderStatus);
};

// Hook for Live Orders list query
export function useLiveOrders(filters = {}) {
  const [data, setData] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchOrders = useCallback(() => {
    setIsLoading(!loaded.from);   // a refresh keeps the rows on screen
    // Simulate network delay
    const timer = setTimeout(() => {
      let filtered = dbOrders.filter((o) => inDays(o, filters.dateRange));

      // Filters
      if (filters.storeId && filters.storeId !== "all") {
        filtered = filtered.filter((o) => o.store.storeId === filters.storeId);
      }
      if (filters.status && filters.status !== "all") {
        filtered = filtered.filter((o) => o.orderStatus === filters.status);
      }
      if (filters.paymentStatus && filters.paymentStatus !== "all") {
        filtered = filtered.filter((o) => o.paymentStatus === filters.paymentStatus);
      }
      if (filters.riderId && filters.riderId !== "all") {
        if (filters.riderId === "unassigned") {
          filtered = filtered.filter((o) => !o.deliveryPartner);
        } else {
          filtered = filtered.filter((o) => o.deliveryPartner?.riderId === filters.riderId);
        }
      }
      if (filters.searchQuery) {
        const query = filters.searchQuery.toLowerCase().trim();
        filtered = filtered.filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(query) ||
            o.customer.name.toLowerCase().includes(query) ||
            o.customer.phone.includes(query)
        );
      }

      setData(filtered);
      setIsLoading(false);
    }, 400);

    return () => clearTimeout(timer);
  }, [
    filters.storeId,
    filters.status,
    filters.paymentStatus,
    filters.riderId,
    filters.searchQuery,
    filters.dateRange,
  ]);

  useEffect(() => {
    fetchOrders();
    return subscribe(fetchOrders);
  }, [fetchOrders]);

  return {
    data,
    isLoading,
    refetch: syncFranchiseOrders,
  };
}

// Hook for fetching a single order details
export function useOrder(orderId) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchOrder = useCallback(() => {
    if (!orderId) {
      setData(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const timer = setTimeout(() => {
      const order = dbOrders.find((o) => o.id === orderId);
      if (order) {
        setData(order);
        setError(null);
      } else {
        setError(new Error("Order not found"));
        setData(null);
      }
      setIsLoading(false);
    }, 300);

    return () => clearTimeout(timer);
  }, [orderId]);

  useEffect(() => {
    fetchOrder();
    return subscribe(fetchOrder);
  }, [fetchOrder]);

  return {
    data,
    isLoading,
    error,
    refetch: fetchOrder,
  };
}

// Hook for fetching stores
export function useStores() {
  const [data, setData] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const update = () => {
      const seen = new Map();
      dbOrders.forEach((o) => seen.set(o.store.storeId, { storeId: o.store.storeId, storeName: o.store.name }));
      setData([...seen.values()]);
      setIsLoading(false);
    };
    update();
    return subscribe(update);
  }, []);

  return { data, isLoading };
}

// The riders who appear on the loaded orders (for the rider filter)
export function useDeliveryPartners() {
  const [data, setData] = useState([]);

  useEffect(() => {
    const update = () => {
      const seen = new Map();
      dbOrders.forEach((o) => o.deliveryPartner && seen.set(o.deliveryPartner.riderId, o.deliveryPartner));
      setData([...seen.values()]);
    };
    update();
    return subscribe(update);
  }, []);

  return { data, isLoading: false };
}


// Hook for Completed Orders list query
export function useCompletedOrders(filters = {}) {
  const [data, setData] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchOrders = useCallback(() => {
    setIsLoading(!loaded.from);   // a refresh keeps the rows on screen
    const timer = setTimeout(() => {
      let filtered = dbOrders.filter((o) => o.orderStatus === "Delivered");

      // Filter by Store
      if (filters.storeId && filters.storeId !== "all") {
        filtered = filtered.filter((o) => o.store.storeId === filters.storeId);
      }
      // Filter by Rider
      if (filters.riderId && filters.riderId !== "all") {
        filtered = filtered.filter((o) => o.deliveryPartner?.riderId === filters.riderId);
      }
      // Filter by Rating
      if (filters.rating && filters.rating !== "all") {
        const targetRating = Number(filters.rating);
        filtered = filtered.filter((o) => o.rating?.rating === targetRating);
      }
      // Filter by Min / Max Amount
      if (filters.minAmount) {
        filtered = filtered.filter((o) => o.pricing.total >= Number(filters.minAmount));
      }
      if (filters.maxAmount) {
        filtered = filtered.filter((o) => o.pricing.total <= Number(filters.maxAmount));
      }
      // Filter by search query
      if (filters.searchQuery) {
        const query = filters.searchQuery.toLowerCase().trim();
        filtered = filtered.filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(query) ||
            o.customer.name.toLowerCase().includes(query) ||
            o.customer.phone.includes(query)
        );
      }

      setData(filtered);
      setIsLoading(false);
    }, 400);

    return () => clearTimeout(timer);
  }, [
    filters.storeId,
    filters.riderId,
    filters.rating,
    filters.minAmount,
    filters.maxAmount,
    filters.searchQuery,
  ]);

  useEffect(() => {
    fetchOrders();
    return subscribe(fetchOrders);
  }, [fetchOrders]);

  return {
    data,
    isLoading,
    refetch: syncFranchiseOrders,
  };
}

export function useOrderDetails(orderId) {
  return useOrder(orderId);
}

export function useOrderReview(orderId) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    if (!orderId) {
      setData(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const timer = setTimeout(() => {
      const order = dbOrders.find((o) => o.id === orderId);
      setData(order?.rating || null);
      setIsLoading(false);
    }, 200);

    return () => clearTimeout(timer);
  }, [orderId]);

  return { data, isLoading };
}

// Hook for Cancelled Orders list query
export function useCancelledOrders(filters = {}) {
  const [data, setData] = useState([]);
  const [isLoading, setIsLoading] = useState(true);

  const fetchOrders = useCallback(() => {
    setIsLoading(!loaded.from);   // a refresh keeps the rows on screen
    const timer = setTimeout(() => {
      let filtered = dbOrders.filter((o) => o.orderStatus === "Cancelled");

      // Filter by Store
      if (filters.storeId && filters.storeId !== "all") {
        filtered = filtered.filter((o) => o.store.storeId === filters.storeId);
      }
      
      // Filter by Cancellation Type (role/cancellation.role or cancellation type)
      if (filters.cancellationType && filters.cancellationType !== "all") {
        const type = filters.cancellationType;
        if (type === "Cancelled By Customer") {
          filtered = filtered.filter((o) => o.cancellation?.role === "CUSTOMER" && o.cancellation?.reason !== "Payment Failure");
        } else if (type === "Cancelled By Store") {
          filtered = filtered.filter((o) => o.cancellation?.role === "STORE");
        } else if (type === "Cancelled By System") {
          filtered = filtered.filter((o) => o.cancellation?.role === "SYSTEM" && o.cancellation?.reason !== "Payment Failure");
        } else if (type === "Payment Failure") {
          filtered = filtered.filter((o) => o.cancellation?.reason === "Payment Failure");
        }
      }

      // Filter by Refund Status
      if (filters.refundStatus && filters.refundStatus !== "all") {
        filtered = filtered.filter((o) => o.cancellation?.refundStatus === filters.refundStatus);
      }

      // Filter by search query
      if (filters.searchQuery) {
        const query = filters.searchQuery.toLowerCase().trim();
        filtered = filtered.filter(
          (o) =>
            o.orderNumber.toLowerCase().includes(query) ||
            o.customer.name.toLowerCase().includes(query) ||
            o.customer.phone.includes(query)
        );
      }

      setData(filtered);
      setIsLoading(false);
    }, 400);

    return () => clearTimeout(timer);
  }, [
    filters.storeId,
    filters.cancellationType,
    filters.refundStatus,
    filters.searchQuery,
  ]);

  useEffect(() => {
    fetchOrders();
    return subscribe(fetchOrders);
  }, [fetchOrders]);

  return {
    data,
    isLoading,
    refetch: syncFranchiseOrders,
  };
}

// Hook for fetching a single cancelled order details
export function useCancelledOrderDetails(orderId) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchOrder = useCallback(() => {
    if (!orderId) {
      setData(null);
      setIsLoading(false);
      return;
    }

    setIsLoading(true);
    const timer = setTimeout(() => {
      const order = dbOrders.find((o) => o.id === orderId && o.orderStatus === "Cancelled");
      if (order) {
        setData(order);
        setError(null);
      } else {
        setError(new Error("Cancelled order not found"));
        setData(null);
      }
      setIsLoading(false);
    }, 300);

    return () => clearTimeout(timer);
  }, [orderId]);

  useEffect(() => {
    fetchOrder();
    return subscribe(fetchOrder);
  }, [fetchOrder]);

  return {
    data,
    isLoading,
    error,
    refetch: fetchOrder,
  };
}

// Hook for fetching refund data summary
export function useRefundData() {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    const timer = setTimeout(() => {
      const cancelled = dbOrders.filter((o) => o.orderStatus === "Cancelled");
      const pendingRefunds = cancelled.filter((o) => o.cancellation?.refundStatus === "Pending");
      const initiatedRefunds = cancelled.filter((o) => o.cancellation?.refundStatus === "Initiated");
      const completedRefunds = cancelled.filter((o) => o.cancellation?.refundStatus === "Completed");
      const totalRefundAmount = completedRefunds.reduce((sum, o) => sum + (o.cancellation?.refundAmount || 0), 0);

      setData({
        pendingCount: pendingRefunds.length,
        initiatedCount: initiatedRefunds.length,
        completedCount: completedRefunds.length,
        totalAmount: totalRefundAmount,
        refundsList: cancelled.map(o => ({
          orderId: o.id,
          orderNumber: o.orderNumber,
          amount: o.cancellation?.refundAmount || 0,
          status: o.cancellation?.refundStatus || "None",
          method: o.refund?.refundMethod || "UPI"
        }))
      });
      setIsLoading(false);
    }, 205);
    return () => clearTimeout(timer);
  }, []);

  return { data, isLoading };
}

// Cancellation cards and charts, worked out from the loaded orders and kept up to date as they refresh
const cancellationStats = () => {
  const cancelled = dbOrders.filter((o) => o.orderStatus === "Cancelled");
  const now = new Date();
  const sameMonth = (v) => new Date(v).getMonth() === now.getMonth() && new Date(v).getFullYear() === now.getFullYear();
  const refunded = cancelled.filter((o) => o.cancellation.refundStatus === "Completed");
  const reasons = breakdown(cancelled.map((o) => o.cancellation.reason));
  const byStore = shareByStore(dbOrders, (o) => o.orderStatus === "Cancelled");
  const statuses = breakdown(cancelled.filter((o) => o.cancellation.refundRequired).map((o) => o.cancellation.refundStatus));
  return {
    kpis: {
      cancelledToday: cancelled.filter((o) => new Date(o.cancellation.createdAt).toDateString() === now.toDateString()).length,
      customerCancellations: cancelled.filter((o) => o.cancellation.role === "CUSTOMER").length,
      storeCancellations: cancelled.filter((o) => o.cancellation.role === "STORE").length,
      refundPending: cancelled.filter((o) => o.cancellation.refundStatus === "Pending").length,
      cancellationPercentage: `${dbOrders.length ? ((cancelled.length / dbOrders.length) * 100).toFixed(1) : "0.0"}%`,
      mostCommonReason: reasons[0]?.name || "None",
      refundAmountThisMonth: refunded.filter((o) => sameMonth(o.cancellation.createdAt)).reduce((s, o) => s + o.cancellation.refundAmount, 0),
      cancelledRevenue: cancelled.reduce((s, o) => s + o.pricing.total, 0),
      highestCancellationStore: byStore[0]?.percentage ? byStore[0].name : "None",
      highestCancellationStorePercentage: `${byStore[0]?.percentage || 0}%`,
    },
    cancellationTrend: dailySeries(cancelled, (o) => o.cancellation.createdAt, "cancelledOrders"),
    cancellationReasons: reasons,
    storeCancellations: byStore,
    refundStatusDistribution: statuses,
  };
};

export function useCancellationAnalytics() {
  const [data, setData] = useState(null);

  useEffect(() => {
    const update = () => setData(cancellationStats());
    update();
    return subscribe(update);
  }, []);

  return { data, isLoading: !data };
}

// Mutation: Initiate Refund
export function useRefundRequests(filters = {}) {
  const [data, setData] = useState([]);
  const [totalCount, setTotalCount] = useState(0);
  const [isLoading, setIsLoading] = useState(true);

  const fetchRefundRequests = useCallback(() => {
    setIsLoading(true);
    const timer = setTimeout(() => {
      let filtered = [...dbRefundRequests];

      // Filter by Status
      if (filters.status && filters.status !== "all") {
        filtered = filtered.filter((r) => r.refundStatus.toLowerCase() === filters.status.toLowerCase());
      }

      // Filter by Store
      if (filters.storeId && filters.storeId !== "all") {
        filtered = filtered.filter((r) => r.store.storeId === filters.storeId);
      }

      // Filter by Amount Range
      if (filters.minAmount) {
        filtered = filtered.filter((r) => r.refundAmount >= Number(filters.minAmount));
      }
      if (filters.maxAmount) {
        filtered = filtered.filter((r) => r.refundAmount <= Number(filters.maxAmount));
      }

      // Filter by Search Query (ID or Order Number)
      if (filters.searchQuery) {
        const query = filters.searchQuery.toLowerCase().trim();
        filtered = filtered.filter(
          (r) =>
            r.requestId.toLowerCase().includes(query) ||
            r.orderNumber.toLowerCase().includes(query) ||
            r.customer.name.toLowerCase().includes(query) ||
            r.customer.phone.includes(query)
        );
      }

      // Filter by Date presets
      if (filters.datePreset && filters.datePreset !== "all") {
        const now = new Date();
        filtered = filtered.filter((r) => {
          const reqDate = new Date(r.requestedAt);
          const diffTime = Math.abs(now - reqDate);
          const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
          
          if (filters.datePreset === "today") return diffDays <= 1;
          if (filters.datePreset === "yesterday") return diffDays > 1 && diffDays <= 2;
          if (filters.datePreset === "week") return diffDays <= 7;
          if (filters.datePreset === "month") return diffDays <= 30;
          return true;
        });
      }

      // Sorting: default to requestedAt descending
      filtered.sort((a, b) => new Date(b.requestedAt) - new Date(a.requestedAt));

      setTotalCount(filtered.length);

      // Pagination
      const page = filters.page || 1;
      const limit = filters.limit || 10;
      const startIndex = (page - 1) * limit;
      const paginated = filtered.slice(startIndex, startIndex + limit);

      setData(paginated);
      setIsLoading(false);
    }, 350);

    return () => clearTimeout(timer);
  }, [
    filters.status,
    filters.storeId,
    filters.minAmount,
    filters.maxAmount,
    filters.searchQuery,
    filters.datePreset,
    filters.page,
    filters.limit,
  ]);

  useEffect(() => {
    syncRefundRequests();
  }, []);

  useEffect(() => {
    fetchRefundRequests();
    return subscribe(fetchRefundRequests);
  }, [fetchRefundRequests]);

  return {
    data,
    totalCount,
    isLoading,
    refetch: fetchRefundRequests,
  };
}

// Hook for fetching a single refund request
export function useRefundRequest(id) {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchRefundRequest = useCallback(() => {
    if (!id) {
      setData(null);
      setIsLoading(false);
      return;
    }
    setIsLoading(true);
    const timer = setTimeout(() => {
      const request = dbRefundRequests.find((r) => r.requestId === id);
      if (request) {
        setData(request);
        setError(null);
      } else {
        setError(new Error("Refund request not found"));
      }
      setIsLoading(false);
    }, 250);

    return () => clearTimeout(timer);
  }, [id]);

  useEffect(() => {
    fetchRefundRequest();
    return subscribe(fetchRefundRequest);
  }, [fetchRefundRequest]);

  return {
    data,
    isLoading,
    error,
    refetch: fetchRefundRequest,
  };
}

// Hook for fetching refund analytics totals
export function useRefundAnalytics() {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchAnalytics = useCallback(() => {
    setIsLoading(true);
    const timer = setTimeout(() => {
      const pending = dbRefundRequests.filter((r) => r.refundStatus === "Pending").length;
      const approved = dbRefundRequests.filter((r) => r.refundStatus === "Approved").length;
      const processed = dbRefundRequests.filter((r) => r.refundStatus === "Processed").length;

      // Sum of refundAmount
      const refundAmountVal = dbRefundRequests
        .filter((r) => r.refundStatus !== "Rejected")
        .reduce((sum, r) => sum + r.refundAmount, 0);

      // Average Resolution Time (difference between processedAt and requestedAt)
      const processedRequests = dbRefundRequests.filter(
        (r) => r.refundStatus === "Processed" && r.processedAt && r.requestedAt
      );
      let avgResolutionDays = 0; // no processed refunds yet
      if (processedRequests.length > 0) {
        const totalMs = processedRequests.reduce((sum, r) => {
          const start = new Date(r.requestedAt);
          const end = new Date(r.processedAt);
          return sum + (end - start);
        }, 0);
        const avgMs = totalMs / processedRequests.length;
        const avgDays = avgMs / (1000 * 60 * 60 * 24);
        avgResolutionDays = Number(avgDays.toFixed(1));
      }

      const todayStart = new Date();
      todayStart.setHours(0, 0, 0, 0);
      const monthStart = new Date(todayStart.getFullYear(), todayStart.getMonth(), 1);
      const paid = dbRefundRequests.filter((r) => r.refundStatus === "Processed");
      const paidSince = (from) => paid.filter((r) => new Date(r.processedAt) >= from).reduce((s, r) => s + r.refundAmount, 0);
      const rejected = dbRefundRequests.filter((r) => r.refundStatus === "Rejected").length;
      const byStore = breakdown(paid.map((r) => r.store.name));

      setData({
        pendingCount: pending,
        approvedCount: approved,
        processedCount: processed,
        totalRefundAmount: refundAmountVal,
        avgResolutionTime: `${avgResolutionDays} Days`,
        refundAmountToday: paidSince(todayStart),
        refundAmountThisMonth: paidSince(monthStart),
        highestRefundStore: byStore[0]?.name || "",
        averageRefundValue: paid.length ? paid.reduce((s, r) => s + r.refundAmount, 0) / paid.length : 0,
        // of the requests decided so far, how many were paid
        refundSuccessRate: paid.length + rejected ? `${Math.round((paid.length / (paid.length + rejected)) * 100)}%` : "-",
      });
      setIsLoading(false);
    }, 200);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    fetchAnalytics();
    return subscribe(fetchAnalytics);
  }, [fetchAnalytics]);

  return { data, isLoading };
}

// Hook for fetching chart-specific datasets
export function useRefundChartData() {
  const [data, setData] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  const fetchChartData = useCallback(() => {
    setIsLoading(true);
    const timer = setTimeout(() => {
      const colors = { Pending: "#f97316", Processed: "#10b981", Rejected: "#ef4444", Failed: "#6b7280" };
      const paid = dbRefundRequests.filter((r) => r.refundStatus === "Processed");
      const paidOrders = new Set(paid.map((r) => r.orderNumber));

      setData({
        refundTrend: dailySeries(paid, (r) => r.processedAt, "refundAmount", (r) => r.refundAmount),
        refundStatusDistribution: breakdown(dbRefundRequests.map((r) => r.refundStatus)).map((e) => ({ ...e, fill: colors[e.name] || e.fill })),
        refundReasonsDistribution: breakdown(dbRefundRequests.map((r) => r.reason || "No reason given")),
        storeRefundChart: shareByStore(dbOrders, (o) => paidOrders.has(o.orderNumber)),
      });
      setIsLoading(false);
    }, 200);

    return () => clearTimeout(timer);
  }, []);

  useEffect(() => {
    fetchChartData();
    return subscribe(fetchChartData);
  }, [fetchChartData]);

  return { data, isLoading };
}

// ==========================================
// REFUND MUTATIONS
// ==========================================

// Mutation: Approve Refund Request
export function useApproveRefund() {
  const [isLoading, setIsLoading] = useState(false);

  // Approving credits the customer's wallet with the amount the store manager asked for
  const mutateAsync = async ({ requestId }) => {
    setIsLoading(true);
    try {
      await adminClient.post(`/food/franchise/refunds/${requestId}/approve`, {});
      await syncRefundRequests();
      toast.success("Refund approved. The customer's wallet has been credited.");
      return { success: true };
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || "Could not approve the refund");
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const mutate = (variables, options = {}) => {
    mutateAsync(variables).then((data) => options.onSuccess?.(data)).catch((err) => options.onError?.(err));
  };

  return { mutate, mutateAsync, isLoading };
}

// Mutation: Reject Refund Request
export function useRejectRefund() {
  const [isLoading, setIsLoading] = useState(false);

  const mutateAsync = async ({ requestId, rejectionReason, remarks }) => {
    setIsLoading(true);
    try {
      await adminClient.post(`/food/franchise/refunds/${requestId}/reject`, { reason: [rejectionReason, remarks].filter(Boolean).join(" - ") });
      await syncRefundRequests();
      toast.success("Refund request rejected.");
      return { success: true };
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || "Could not reject the refund");
      throw err;
    } finally {
      setIsLoading(false);
    }
  };

  const mutate = (variables, options = {}) => {
    mutateAsync(variables).then((data) => options.onSuccess?.(data)).catch((err) => options.onError?.(err));
  };

  return { mutate, mutateAsync, isLoading };
}

// Mutation: Process Refund (Approved -> Processed)
