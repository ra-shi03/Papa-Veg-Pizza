import { useState, useEffect } from "react";
import { storeOrdersApi, LIVE_POLL_MS, useLiveIndicator } from "../../api/storeOrdersApi";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { downloadFile } from "@/shared/utils/downloadUtils";
import { downloadReportPdf } from "../utils/orderDocs";





const inDateRange = (o, f) => {
  const created = new Date(o.createdAt);
  const startOfToday = new Date();
  startOfToday.setHours(0, 0, 0, 0);
  const days = (n) => created >= new Date(startOfToday.getTime() - (n - 1) * 86400000);
  if (f.dateRangeType === "Today" && created < startOfToday) return false;
  if (f.dateRangeType === "Yesterday" && !(created >= new Date(startOfToday.getTime() - 86400000) && created < startOfToday)) return false;
  if (f.dateRangeType === "Last 7 Days" && !days(7)) return false;
  if (f.dateRangeType === "Last 30 Days" && !days(30)) return false;
  if (f.startDate && f.endDate) {
    const end = new Date(f.endDate);
    end.setHours(23, 59, 59, 999);
    if (created < new Date(f.startDate) || created > end) return false;
  }
  return true;
};

export function useCompletedOrders(filters = {}) {
  const query = useQuery({
    queryKey: ["completedOrders", filters],
    queryFn: async () => {
      // The customer's rating of the store on each order (feedback.store.rating); null until they rate it.
      let list = (await storeOrdersApi.list("completed", { search: filters.search }))
        .filter((o) => inDateRange(o, filters))
        .map((o) => ({ ...o, customerRating: Number(o.feedback?.store?.rating) || null }));
      if (filters.paymentType && filters.paymentType !== "All") {
        list = list.filter((o) => o.paymentMethod.toLowerCase() === String(filters.paymentType).toLowerCase());
      }

      if (filters.rating && filters.rating !== "All") {
        list = list.filter((o) => o.customerRating === Number(filters.rating));
      }

      const totalOrders = list.length;
      const rated = list.filter((o) => o.customerRating);
      const timed = list.filter((o) => Number(o.totalDuration) > 0);
      const totalRevenue = list.reduce((sum, o) => sum + o.grandTotal, 0);
      const page = parseInt(filters.page) || 1;
      const limit = parseInt(filters.limit) || 10;
      return {
        orders: list.slice((page - 1) * limit, page * limit),
        totalOrders,
        totalRevenue,
        averageOrderValue: totalOrders ? Math.round(totalRevenue / totalOrders) : 0,
        averageDeliveryTime: timed.length ? Math.round(timed.reduce((sum, o) => sum + Number(o.totalDuration), 0) / timed.length) : 0,
        averageCustomerRating: rated.length ? Math.round((rated.reduce((sum, o) => sum + o.customerRating, 0) / rated.length) * 10) / 10 : 0,
        highValueOrdersCount: list.filter((o) => o.grandTotal > 1000).length,
        pagination: { total: totalOrders, page, limit },
      };
    },
    refetchInterval: LIVE_POLL_MS * 4,
    staleTime: 5000,
  });
  return { ...query, socketConnected: useLiveIndicator(query) };
}

export function useReorderOrder() {
  const queryClient = useQueryClient();

  return useMutation({
    // The same items again for the same customer: the server places it at today's prices, cash on delivery, and tells
    // the customer. Only which lines and how many are sent; customer, address and what was picked come from the old order.
    mutationFn: async ({ previousOrderId, items }) => {
      try {
        return await storeOrdersApi.reorder(previousOrderId, items.map((it) => ({ index: it.lineIndex, quantity: it.quantity })));
      } catch (err) {
        throw new Error(err?.response?.data?.message || err?.response?.data?.error || err?.message || "Could not place the order");
      }
    },
    onSuccess: (res) => {
      queryClient.invalidateQueries({ queryKey: ["incomingOrders"] });
      queryClient.invalidateQueries({ queryKey: ["completedOrders"] });
      toast.success(res?.message || "Order placed for the customer");
    },
    onError: (err) => {
      toast.error(err.message);
    }
  });
}

// Completed Orders > Export: the server builds the report for the chosen days (GET /food/store/orders/export). CSV comes
// as a file from the server, PDF is drawn here from the same rows, and "email" sends the CSV to the manager's own email.
export function useExportCompletedOrders() {
  return useMutation({
    mutationFn: async ({ format, from, to, emailReport }) => {
      if (emailReport) {
        const res = await storeOrdersApi.emailReport({ from, to });
        return { emailed: true, message: res?.message || "Report sent to your email" };
      }
      if (format === "PDF") {
        const report = await storeOrdersApi.exportReport({ from, to });
        if (!report?.rows?.length) throw new Error("No completed orders in these days.");
        downloadReportPdf(report);
        return { message: `Downloaded ${report.rows.length} orders as PDF` };
      }
      const blob = await storeOrdersApi.exportCsv({ from, to });
      downloadFile({ data: blob, filename: `completed-orders_${from}_to_${to}.csv`, type: "text/csv;charset=utf-8" });
      return { message: "CSV downloaded (opens in Excel)" };
    },
    onSuccess: (data) => toast.success(data.message),
    onError: async (err) => {
      // a blob error body (CSV request) carries the server's message as JSON text
      let message = err?.response?.data?.message || err?.response?.data?.error || err.message
      const body = err?.response?.data
      if (body instanceof Blob) {
        try { const j = JSON.parse(await body.text()); message = j.message || j.error || message } catch { /* keep */ }
      }
      toast.error(`Could not export: ${message}`);
    }
  });
}
