import React, { useState, useMemo } from "react";
import apiClient from "@/services/api/axios";
import { downloadCsv } from "../orders/utils/orderDocs";
import { useOutletContext } from "react-router-dom";
import { RefreshCw, FileDown, Download, AlertCircle } from "lucide-react";
import { toast } from "sonner";

// Custom Hooks & Sub-components
import { useComplaintsList } from "./hooks/useComplaints";
import ComplaintStatsCards from "./components/ComplaintStatsCards";
import ComplaintFilters from "./components/ComplaintFilters";
import ComplaintsTable from "./components/ComplaintsTable";

// Modals
import ComplaintDetailsModal from "./components/ComplaintDetailsModal";
import ResolveComplaintModal from "./components/ResolveComplaintModal";

// Local fallback database seeds for real-time stats calculation

export default function Complaints() {
  const { role } = useOutletContext(); // Retrieve user role from outlet context

  // ----------------------------------------------------
  // States: Filters, Pagination & Sorting
  // ----------------------------------------------------
  const [filters, setFilters] = useState({
    search: "",
    complaintType: "All",
    priority: "All",
    status: "All",
    startDate: "",
    endDate: "",
    page: 1,
    limit: 10,
    sortBy: "createdAt",
    sortOrder: "desc"
  });

  // ----------------------------------------------------
  // States: Modal Visibility & Selected Items
  // ----------------------------------------------------
  const [selectedComplaintId, setSelectedComplaintId] = useState(null);
  const [modalVisibility, setModalVisibility] = useState({
    details: false,
    resolve: false
  });

  // Fetch paginated complaints data
  const { data, isLoading, isError, refetch } = useComplaintsList(filters);

  // ----------------------------------------------------
  // Headline numbers: computed by the server over every complaint of the store
  // ----------------------------------------------------
  const stats = useMemo(() => ({
    openComplaints: 0,
    criticalComplaints: 0,
    resolvedToday: 0,
    pendingRefunds: 0,
    avgResolutionTime: "N/A",
    satisfactionScore: "N/A",
    ...(data?.stats || {}),
  }), [data]);

  // ----------------------------------------------------
  // Callbacks: Filters, Pagination, & Sorting
  // ----------------------------------------------------
  const handleFilterChange = (newFilters) => {
    setFilters(newFilters);
  };

  const handleSortChange = (sortBy, sortOrder) => {
    setFilters(prev => ({
      ...prev,
      sortBy,
      sortOrder,
      page: 1
    }));
  };

  const handlePageChange = (newPage) => {
    setFilters(prev => ({
      ...prev,
      page: newPage
    }));
  };

  // ----------------------------------------------------
  // Interactive Dashboard Click Logic
  // ----------------------------------------------------
  const handleCardClick = (cardId) => {
    if (cardId === "open") {
      setFilters(prev => ({
        ...prev,
        status: prev.status === "pending" ? "All" : "pending",
        page: 1
      }));
      toast.success(filters.status === "pending" ? "Cleared Open Filter" : "Filtered by Pending Complaints");
    } else if (cardId === "critical") {
      setFilters(prev => ({
        ...prev,
        priority: prev.priority === "critical" ? "All" : "critical",
        page: 1
      }));
      toast.success(filters.priority === "critical" ? "Cleared Critical Filter" : "Filtered by Critical Priority");
    } else if (cardId === "resolvedToday") {
      setFilters(prev => ({
        ...prev,
        status: prev.status === "resolved" ? "All" : "resolved",
        page: 1
      }));
      toast.success(filters.status === "resolved" ? "Cleared Resolved Filter" : "Filtered by Resolved Complaints");
    }
  };

  // ----------------------------------------------------
  // Action Handlers
  // ----------------------------------------------------
  const handleActionClick = (action, payload) => {
    if (action === "viewDetails") {
      setSelectedComplaintId(payload);
      setModalVisibility(prev => ({ ...prev, details: true }));
    } else if (action === "resolve") {
      setSelectedComplaintId(payload);
      setModalVisibility(prev => ({ ...prev, resolve: true }));
    }
  };

  // Callback to transition from details modal to resolve modal
  const handleDetailsToResolveTransition = (complaintId) => {
    setSelectedComplaintId(complaintId);
    setModalVisibility({
      details: false,
      resolve: true
    });
  };

  // Export handlers
  // Every complaint matching the current filters (all pages, up to 2000), straight from the server
  const [exporting, setExporting] = useState("");
  const fetchAllComplaints = async () => {
    const all = [];
    for (let page = 1; page <= 20; page += 1) {
      const res = await apiClient.get("/food/store/complaints", { params: { ...filters, page, limit: 100 } });
      const d = res?.data?.data || {};
      all.push(...(d.complaints || []));
      if (page >= (d.pagination?.pages || 1)) break;
    }
    return all;
  };
  const COMPLAINT_COLUMNS = [
    ["ticketNumber", "Ticket"], [(c) => (c.createdAt ? new Date(c.createdAt).toLocaleString("en-IN") : ""), "Raised"],
    ["customerName", "Customer"], ["orderNumber", "Order"], ["complaintType", "Type"], ["priority", "Priority"], ["status", "Status"],
    ["description", "Description"], [(c) => c.resolution?.actionTaken || "", "Action taken"], [(c) => c.resolution?.resolvedBy || "", "Resolved by"],
    [(c) => (c.resolution?.resolvedAt ? new Date(c.resolution.resolvedAt).toLocaleString("en-IN") : ""), "Resolved at"],
    [(c) => c.resolution?.refundAmount ?? "", "Refund (Rs)"],
  ];
  const runExport = async (kind) => {
    setExporting(kind);
    try {
      const list = await fetchAllComplaints();
      if (!list.length) { toast.info("No complaints match these filters."); return; }
      const stamp = new Date().toISOString().slice(0, 10);
      if (kind === "csv") {
        downloadCsv(`complaints_${stamp}.csv`, COMPLAINT_COLUMNS, list);
        toast.success(`Downloaded ${list.length} complaints`);
      } else {
        const [{ jsPDF }, { default: autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
        const doc = new jsPDF({ orientation: "landscape" });
        doc.setFontSize(14);
        doc.text("Customer complaints report", 14, 14);
        doc.setFontSize(9);
        const by = (k) => list.reduce((m, c) => ({ ...m, [c[k] || "-"]: (m[c[k] || "-"] || 0) + 1 }), {});
        const line = (o) => Object.entries(o).map(([k, v]) => `${k}: ${v}`).join("   ");
        doc.text(`${stamp} · ${list.length} complaints · Open ${stats.openComplaints} · Critical ${stats.criticalComplaints} · Resolved today ${stats.resolvedToday} · Avg resolution ${stats.avgResolutionTime}`, 14, 20);
        doc.text(`By status   ${line(by("status"))}`, 14, 25);
        doc.text(`By type   ${line(by("complaintType"))}`, 14, 30);
        autoTable(doc, {
          startY: 35,
          head: [["Ticket", "Raised", "Customer", "Order", "Type", "Priority", "Status", "Description"]],
          body: list.map((c) => COMPLAINT_COLUMNS.slice(0, 8).map(([k]) => String((typeof k === "function" ? k(c) : c[k]) ?? "").slice(0, 120))),
          styles: { fontSize: 7 },
          headStyles: { fillColor: [40, 40, 40] },
        });
        doc.save(`complaints-report_${stamp}.pdf`);
        toast.success("Report downloaded");
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || "Could not export the complaints");
    } finally {
      setExporting("");
    }
  };
  const handleExportCSV = () => runExport("csv");
  const handleDownloadReports = () => runExport("pdf");

  const handleRefresh = async () => {
    const res = await refetch();
    if (res.isError) toast.error("Could not refresh the complaints");
    else toast.success("Complaints refreshed");
  };

  return (
    <div className="p-6 md:p-8 space-y-6">
      {/* PAGE HEADER */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 bg-white dark:bg-zinc-900 p-6 rounded-3xl border border-zinc-150 dark:border-zinc-800 shadow-sm transition-all">
        <div>
          <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-white">
            Customer Complaints Management
          </h1>
          <p className="text-zinc-550 dark:text-zinc-400 text-xs mt-1 font-semibold leading-normal">
            Manage customer complaints, refund requests, replacement orders, supervisor investigations, and service quality logs.
          </p>
        </div>
        
        {/* Actions Button Grid */}
        <div className="flex items-center gap-2 shrink-0">
          <button
            onClick={handleExportCSV}
            className="flex items-center gap-1.5 px-4.5 py-2.5 bg-neutral-50 dark:bg-zinc-850 hover:bg-neutral-100 dark:hover:bg-zinc-850 text-zinc-650 dark:text-zinc-300 font-bold rounded-2xl text-xs border border-zinc-200 dark:border-zinc-850 transition-all cursor-pointer shadow-sm"
          >
            <FileDown size={13} className="text-zinc-400" />
            <span>Export CSV</span>
          </button>

          <button
            onClick={handleDownloadReports}
            className="flex items-center gap-1.5 px-4.5 py-2.5 bg-neutral-50 dark:bg-zinc-850 hover:bg-neutral-100 dark:hover:bg-zinc-850 text-zinc-650 dark:text-zinc-300 font-bold rounded-2xl text-xs border border-zinc-200 dark:border-zinc-850 transition-all cursor-pointer shadow-sm"
          >
            <Download size={13} className="text-zinc-400" />
            <span>Download Reports</span>
          </button>

          <button
            onClick={handleRefresh}
            className="p-2.5 bg-[var(--primary)] hover:bg-[var(--primary-hover)] text-white font-bold rounded-2xl transition-all cursor-pointer shadow-sm shadow-[var(--primary)]/10"
            title="Refresh Data"
          >
            <RefreshCw size={13} className={isLoading ? "animate-spin" : ""} />
          </button>
        </div>
      </div>

      {/* DASHBOARD CARDS */}
      <ComplaintStatsCards
        stats={stats}
        isLoading={isLoading}
        onCardClick={handleCardClick}
        activeFilters={filters}
      />

      {/* FILTER SECTION */}
      <ComplaintFilters
        filters={filters}
        onFilterChange={handleFilterChange}
      />

      {/* COMPLAINTS TABLE */}
      <ComplaintsTable
        complaints={data?.complaints || []}
        pagination={data?.pagination || {}}
        isLoading={isLoading}
        sortBy={filters.sortBy}
        sortOrder={filters.sortOrder}
        onSortChange={handleSortChange}
        onPageChange={handlePageChange}
        onActionClick={handleActionClick}
        userRole={role}
      />

      {/* ----------------------------------------------------
          MODALS INTEGRATION
      ---------------------------------------------------- */}
      {/* 1. XL details modal */}
      <ComplaintDetailsModal
        visible={modalVisibility.details}
        onClose={() => setModalVisibility(prev => ({ ...prev, details: false }))}
        complaintId={selectedComplaintId}
        onResolveTrigger={handleDetailsToResolveTransition}
        userRole={role}
      />

      {/* 2. Resolve action modal */}
      <ResolveComplaintModal
        visible={modalVisibility.resolve}
        onClose={() => setModalVisibility(prev => ({ ...prev, resolve: false }))}
        complaintId={selectedComplaintId}
        userRole={role}
      />
    </div>
  );
}
