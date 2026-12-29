import React, { useState, useEffect } from 'react';
import { 
  X, FileText, Download, CheckCircle, Loader2 
} from 'lucide-react';
import { toast } from 'sonner';
import { getRefundRequests } from '../RefundRequestsData';

const day = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const today = () => day(new Date());
const PRESETS = [
  { label: 'Last 30 Days', range: () => { const d = new Date(); d.setDate(d.getDate() - 29); return { from: day(d), to: today() }; } },
  { label: "Today's Pending", pending: true, range: () => ({ from: today(), to: today() }) },
  { label: 'This Month', range: () => ({ from: `${today().slice(0, 8)}01`, to: today() }) },
];

export default function ExportRefundsModal({ isOpen, onClose, activeFilters }) {
  const [isVisible, setIsVisible] = useState(false);
  const [isRendered, setIsRendered] = useState(isOpen);
  const [format, setFormat] = useState('CSV'); // CSV only
  const [isDownloading, setIsDownloading] = useState(false);
  const [from, setFrom] = useState(activeFilters?.fromDate || '');
  const [to, setTo] = useState(activeFilters?.toDate || '');
  const [preset, setPreset] = useState('');
  const [pendingOnly, setPendingOnly] = useState(false);
  const [downloadComplete, setDownloadComplete] = useState(false);
  const [columns, setColumns] = useState([
    { key: 'refundNumber', label: 'Refund ID', checked: true },
    { key: 'orderNumber', label: 'Order Number', checked: true },
    { key: 'customerName', label: 'Customer Name', checked: true },
    { key: 'refundAmount', label: 'Refund Amount', checked: true },
    { key: 'status', label: 'Refund Status', checked: true },
    { key: 'gateway', label: 'Gateway Name', checked: true },
    { key: 'reason', label: 'Reason Code', checked: false },
    { key: 'createdAt', label: 'Requested Date', checked: true },
  ]);

  useEffect(() => {
    if (isOpen) {
      setIsRendered(true);
      setTimeout(() => setIsVisible(true), 10);
      setDownloadComplete(false);
      setIsDownloading(false);
    } else {
      setIsVisible(false);
      const timer = setTimeout(() => setIsRendered(false), 300);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  if (!isRendered) return null;

  const toggleColumn = (key) => {
    setColumns(prev => prev.map(col => col.key === key ? { ...col, checked: !col.checked } : col));
  };

  const handleSelectAll = () => {
    const allChecked = columns.every(c => c.checked);
    setColumns(prev => prev.map(col => ({ ...col, checked: !allChecked })));
  };

  const handleDownload = () => {
    const selectedCount = columns.filter(c => c.checked).length;
    if (selectedCount === 0) {
      toast.error('Please select at least one column to include in the report.');
      return;
    }

    setIsDownloading(true);
    getRefundRequests()
      .then((all) => {
        // the preset "Today's Pending" picks the status itself; otherwise the page's status filter applies
        const status = pendingOnly && preset ? 'requested' : activeFilters?.status;
        const rows = all.filter((r) => (!status || status === 'All' || r.status === status)
          && (!from || day(new Date(r.createdAt)) >= from) && (!to || day(new Date(r.createdAt)) <= to));
        if (!rows.length) { toast.error('No refund records to export.'); return; }
        const picked = columns.filter(c => c.checked);
        const cell = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
        const csv = [picked.map(c => cell(c.label)).join(','), ...rows.map(r => picked.map(c => cell(c.key === 'createdAt' ? new Date(r.createdAt).toLocaleString('en-IN') : r[c.key])).join(','))].join('\n');
        const link = document.createElement('a');
        link.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
        link.download = `refunds_${Date.now()}.csv`;
        link.click();
        setDownloadComplete(true);
        toast.success(`Exported ${rows.length} refund records`);
        setTimeout(() => onClose(), 800);
      })
      .catch((e) => toast.error(e?.message || 'Could not export'))
      .finally(() => setIsDownloading(false));
  };

  return (
    <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
      {/* Backdrop */}
      <div 
        className={`fixed inset-0 bg-black/40 dark:bg-black/60 backdrop-blur-sm transition-opacity duration-300 ${isVisible ? 'opacity-100' : 'opacity-0'}`}
        onClick={onClose}
      />

      {/* Modal Container */}
      <div 
        className={`w-full max-w-xl bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl border border-zinc-200 dark:border-zinc-800 overflow-hidden flex flex-col relative z-10 transition-all duration-300 transform ${isVisible ? 'scale-100 opacity-100' : 'scale-95 opacity-0'}`}
      >
        {/* Header */}
        <div className="px-4 py-3 border-b border-zinc-200 dark:border-zinc-800 flex justify-between items-center bg-zinc-50 dark:bg-zinc-900/50">
          <div>
            <h2 className="text-sm font-bold text-zinc-900 dark:text-zinc-50">Export Refund Records</h2>
            <p className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-0.5">Configure report formats and column attributes.</p>
          </div>
          <button 
            onClick={onClose}
            className="w-7 h-7 rounded-full flex items-center justify-center hover:bg-zinc-150 dark:hover:bg-zinc-805 text-zinc-500 transition-colors cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div className="p-4 space-y-4 overflow-y-auto max-h-[65vh] text-xs font-semibold">
          {/* Quick Presets */}
          <section>
            <label className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 mb-2 block uppercase tracking-wider">Quick Presets</label>
            <div className="flex flex-wrap gap-2">
              {PRESETS.map((p) => (
                <button
                  key={p.label}
                  type="button"
                  onClick={() => { const r = p.range(); setFrom(r.from); setTo(r.to); setPendingOnly(!!p.pending); setPreset(p.label); }}
                  className={`px-3 py-1.5 rounded-full border text-[10px] font-bold cursor-pointer ${preset === p.label
                    ? 'border-[var(--primary)] bg-red-500/5 text-[var(--primary)]'
                    : 'border-zinc-200 dark:border-zinc-800 text-zinc-650 dark:text-zinc-350'}`}
                >
                  {p.label}
                </button>
              ))}
            </div>
          </section>

          {/* Formats & Date range */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {/* File format */}
            <section>
              <label className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 mb-2 block uppercase tracking-wider">File Format</label>
              <div className="grid grid-cols-1 gap-2">
                <button 
                  type="button"
                  onClick={() => setFormat('CSV')}
                  className={`flex flex-col items-center justify-center p-2.5 rounded-xl border-2 transition-all cursor-pointer ${
                    format === 'CSV' 
                      ? 'border-[var(--primary)] bg-red-500/5 text-[var(--primary)] font-bold' 
                      : 'border-zinc-250 dark:border-zinc-800 text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-850/50'
                  }`}
                >
                  <FileText size={16} className="mb-1" />
                  <span className="text-[9px] font-bold">CSV</span>
                </button>
              </div>
            </section>

            {/* Date Range */}
            <section>
              <label className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 mb-2 block uppercase tracking-wider">Date Period</label>
              <div className="flex items-center gap-2">
                <input type="date" aria-label="From date" value={from} max={to || undefined} onChange={(e) => { setFrom(e.target.value); setPreset(''); }}
                  className="w-full h-9 px-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-250 dark:border-zinc-800 rounded-lg text-xs font-bold" />
                <input type="date" aria-label="To date" value={to} min={from || undefined} onChange={(e) => { setTo(e.target.value); setPreset(''); }}
                  className="w-full h-9 px-2 bg-zinc-50 dark:bg-zinc-950 border border-zinc-250 dark:border-zinc-800 rounded-lg text-xs font-bold" />
              </div>
              <p className="text-[9px] text-zinc-400 mt-1">Leave both empty for every date.</p>
            </section>
          </div>

          {/* Columns checklist */}
          <section>
            <div className="flex justify-between items-center mb-2">
              <label className="text-[10px] font-bold text-zinc-400 dark:text-zinc-500 uppercase tracking-wider">Columns to Include</label>
              <button 
                type="button"
                onClick={handleSelectAll}
                className="text-[var(--primary)] text-[10px] font-bold hover:underline cursor-pointer"
              >
                Toggle All
              </button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
              {columns.map((col) => (
                <label 
                  key={col.key}
                  className={`flex items-center gap-2 p-2 rounded-xl border border-transparent bg-zinc-50 dark:bg-zinc-950 hover:bg-zinc-100 dark:hover:bg-zinc-805/40 cursor-pointer transition-all ${
                    col.checked ? 'border-[var(--primary)]/10 ring-1 ring-[var(--primary)]/10' : ''
                  }`}
                >
                  <input 
                    type="checkbox"
                    checked={col.checked}
                    onChange={() => toggleColumn(col.key)}
                    className="w-3.5 h-3.5 rounded border-zinc-300 dark:border-zinc-700 text-[var(--primary)] focus:ring-[var(--primary)] cursor-pointer"
                  />
                  <span className="text-xs text-zinc-755 dark:text-zinc-300">{col.label}</span>
                </label>
              ))}
            </div>
          </section>
        </div>

        {/* Footer */}
        <div className="px-4 py-3 border-t border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900/50 flex justify-end gap-2.5">
          <button 
            onClick={onClose}
            disabled={isDownloading}
            className="h-8 px-4 rounded-lg text-xs font-bold hover:bg-zinc-200 dark:hover:bg-zinc-850 text-zinc-650 dark:text-zinc-350 transition-colors disabled:opacity-50 cursor-pointer"
          >
            Cancel
          </button>
          <button 
            onClick={handleDownload}
            disabled={isDownloading || downloadComplete}
            className={`h-8 px-4 rounded-lg text-xs font-bold flex items-center justify-center gap-1.5 shadow-md active:scale-95 transition-all min-w-[150px] ${
              downloadComplete 
                ? 'bg-emerald-600 hover:bg-emerald-700 text-white' 
                : 'bg-[var(--primary)] hover:opacity-90 text-white'
            }`}
          >
            {isDownloading ? (
              <>
                <Loader2 size={13} className="animate-spin" />
                <span>Exporting...</span>
              </>
            ) : downloadComplete ? (
              <>
                <CheckCircle size={13} />
                <span>Report Exported</span>
              </>
            ) : (
              <>
                <Download size={13} />
                <span>Generate Export</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
}
