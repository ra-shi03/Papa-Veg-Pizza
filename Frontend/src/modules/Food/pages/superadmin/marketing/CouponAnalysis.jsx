import React, { useState, useEffect } from 'react';
import { Calendar, Download, Ticket, Banknote, Gift, ShoppingBasket, User, RefreshCw, Inbox } from 'lucide-react';
import { api } from './CouponsData';
import { toast } from 'sonner';

const RANGES = [['7', 'Last 7 Days'], ['30', 'Last 30 Days'], ['90', 'Last 90 Days'], ['', 'All Time']];

export default function CouponAnalysis() {
  const [hoveredBar, setHoveredBar] = useState(null);
  const [loading, setLoading] = useState(true);
  const [days, setDays] = useState('30');
  const [analytics, setAnalytics] = useState({});

  const fetchAnalytics = async () => {
    setLoading(true);
    try {
      setAnalytics((await api.getCouponAnalytics(days)) || {});
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || 'Could not load the coupon numbers.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchAnalytics();
  }, [days]);

  const rangeText = RANGES.find(([v]) => v === days)[1];
  const dailyBars = analytics.dailyUsage || [];
  const weeks = analytics.weeklyTrend || [];
  const maxRevenue = Math.max(...weeks.map(w => w.revenue), 0);
  const maxCustomers = Math.max(...weeks.map(w => w.newCustomers), 0);
  const weekLabel = (from) => new Date(`${from}T00:00:00`).toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });

  const handleExport = () => {
    const rows = analytics.byCoupon || [];
    if (!rows.length) return toast.error('No coupon was used in this period.');
    // text that starts like a formula is kept as text when the file opens in Excel
    const cell = (v) => `"${String(v ?? '').replace(/"/g, '""').replace(/^([=+\-@])/, "'$1")}"`;
    const csv = ['Coupon Code,Title,Orders,Revenue (INR),Discount Given (INR)', ...rows.map(r => [cell(r.code), cell(r.title), r.redemptions, r.revenueGenerated, r.discountGiven].join(','))].join('\n');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob(['\ufeff', csv], { type: 'text/csv;charset=utf-8' }));
    link.download = `coupon_performance_${days ? `last_${days}_days` : 'all_time'}.csv`;
    link.click();
    toast.success(`${rows.length} coupon${rows.length === 1 ? '' : 's'} exported`);
  };

  const maxUses = Math.max(...dailyBars.map(b => b.uses || 0), 0);

  return (
    <div className="space-y-4 animate-in fade-in duration-500">
      {/* Quick Filters & Bulk Actions */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 bg-white dark:bg-zinc-900 p-3 border border-zinc-200 dark:border-zinc-800 rounded-xl shadow-sm">
        <div className="flex items-center gap-2">
          <label className="flex items-center gap-1.5 p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800">
            <Calendar size={14} className="text-zinc-500 dark:text-zinc-400 shrink-0" />
            <select value={days} onChange={(e) => setDays(e.target.value)} aria-label="Period" className="bg-transparent text-xs font-bold text-zinc-800 dark:text-zinc-200 outline-none cursor-pointer">
              {RANGES.map(([v, label]) => <option key={v} value={v}>{label}</option>)}
            </select>
          </label>
          <button 
            onClick={fetchAnalytics}
            disabled={loading}
            className="p-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 hover:bg-zinc-50 dark:hover:bg-zinc-850 transition-colors cursor-pointer"
            title="Refresh Analytics"
          >
            <RefreshCw size={13} className={loading ? 'animate-spin' : ''} />
          </button>
        </div>
        <div className="flex gap-2 w-full sm:w-auto">
          <button 
            onClick={handleExport}
            className="flex-1 sm:flex-none flex items-center justify-center gap-1.5 px-3 py-1.5 border border-zinc-300 dark:border-zinc-700 rounded-lg text-xs font-bold text-zinc-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-all cursor-pointer"
          >
            <Download size={12} /> Export Report
          </button>
        </div>
      </div>

      {/* KPI Cards Grid (Bento Style) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        {/* Total Uses */}
        <div className="p-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl flex items-center justify-between shadow-sm hover:shadow-md transition-shadow">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Total Uses</span>
            <h3 className="text-lg font-black text-black dark:text-white font-mono">
              {loading ? '-' : (analytics.totalUses || 0).toLocaleString('en-IN')}
            </h3>
            <p className="text-[10px] font-semibold flex items-center gap-0.5 text-zinc-400 mt-0.5">
              Orders with a coupon, {rangeText.toLowerCase()}
            </p>
          </div>
          <div className="p-1.5 bg-[var(--primary)]/10 text-[var(--primary)] rounded-lg shrink-0">
            <Ticket size={14} />
          </div>
        </div>

        {/* Revenue */}
        <div className="p-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl flex items-center justify-between shadow-sm hover:shadow-md transition-shadow">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Revenue</span>
            <h3 className="text-lg font-black text-black dark:text-white font-mono">
              {loading ? '-' : `₹${(analytics.revenue || 0).toLocaleString('en-IN')}`}
            </h3>
            <p className="text-[10px] font-semibold flex items-center gap-0.5 text-emerald-600 dark:text-emerald-400 mt-0.5">
              From those orders
            </p>
          </div>
          <div className="p-1.5 bg-[var(--primary)]/10 text-[var(--primary)] rounded-lg shrink-0">
            <Banknote size={14} />
          </div>
        </div>

        {/* Discount Given */}
        <div className="p-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl flex items-center justify-between shadow-sm hover:shadow-md transition-shadow">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">Discount Given</span>
            <h3 className="text-lg font-black text-black dark:text-white font-mono">
              {loading ? '-' : `₹${(analytics.discountGiven || 0).toLocaleString('en-IN')}`}
            </h3>
            <p className="text-[10px] font-semibold flex items-center gap-0.5 text-rose-500 mt-0.5">
              Off customers' bills
            </p>
          </div>
          <div className="p-1.5 bg-[var(--primary)]/10 text-[var(--primary)] rounded-lg shrink-0">
            <Gift size={14} />
          </div>
        </div>

        {/* Average Order Value (AOV) */}
        <div className="p-3 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl flex items-center justify-between shadow-sm hover:shadow-md transition-shadow">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[10px] font-bold text-zinc-500 uppercase tracking-wider">AOV</span>
            <h3 className="text-lg font-black text-black dark:text-white font-mono">
              {loading ? '-' : `₹${(analytics.aov || 0).toLocaleString('en-IN')}`}
            </h3>
            <p className="text-[10px] font-semibold flex items-center gap-0.5 text-zinc-400 mt-0.5">
              Average order with a coupon
            </p>
          </div>
          <div className="p-1.5 bg-[var(--primary)]/10 text-[var(--primary)] rounded-lg shrink-0">
            <ShoppingBasket size={14} />
          </div>
        </div>
      </div>

      {/* Charts Section */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Daily Usage Chart */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3.5 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h4 className="text-xs font-bold text-black dark:text-white">Daily Coupon Usage</h4>
              <p className="text-[10px] text-zinc-400 mt-0.5">Orders with a coupon in the last 7 days</p>
            </div>
          </div>
          
          <div className="h-36 relative flex items-end gap-2 px-2 border-b border-zinc-150 dark:border-zinc-800 pb-1">
            {dailyBars.map((bar, i) => {
              const barHeightPct = maxUses > 0 ? Math.max(8, Math.round((bar.uses / maxUses) * 100)) : 8;
              return (
                <div 
                  key={i}
                  onMouseEnter={() => setHoveredBar(i)}
                  onMouseLeave={() => setHoveredBar(null)}
                  className="flex-1 flex flex-col items-center justify-end h-full group relative cursor-pointer"
                >
                  <div 
                    className={`w-full rounded-t transition-all ${
                      hoveredBar === i ? 'bg-[var(--primary)]' : 
                      bar.uses > 0 ? 'bg-[var(--primary)]/70' : 
                      'bg-zinc-200 dark:bg-zinc-800'
                    }`}
                    style={{ height: `${barHeightPct}%` }}
                  ></div>
                  
                  {/* Tooltip */}
                  {hoveredBar === i && (
                    <div className="absolute -top-7 bg-zinc-900 text-white text-[9px] px-2 py-0.5 rounded shadow-lg whitespace-nowrap z-10 pointer-events-none">
                      {bar.day}: {bar.uses || 0} uses
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          <div className="flex justify-between mt-3 text-[9px] text-black/50 dark:text-white/50 font-bold uppercase tracking-widest px-2">
            {dailyBars.map(b => (
              <span key={b.date}>{b.day}</span>
            ))}
          </div>
        </div>

        {/* Revenue vs Customer Acquisition */}
        <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-3.5 shadow-sm">
          <div className="flex justify-between items-center mb-4">
            <div>
              <h4 className="text-xs font-bold text-black dark:text-white">New Customers Acquired</h4>
              <p className="text-[10px] text-zinc-400 mt-0.5">Coupon revenue, and customers whose first order used a coupon, week by week</p>
            </div>
            <div className="flex gap-2">
              <div className="flex items-center gap-1">
                <div className="w-1.5 h-1.5 rounded-full bg-[var(--primary)]"></div>
                <span className="text-[9px] text-black/50 dark:text-white/50 font-bold uppercase">REVENUE</span>
              </div>
              <div className="flex items-center gap-1">
                <div className="w-1.5 h-1.5 rounded-full bg-zinc-500"></div>
                <span className="text-[9px] text-black/50 dark:text-white/50 font-bold uppercase">CUSTOMERS</span>
              </div>
            </div>
          </div>
          <div className="h-36 flex items-end gap-4 px-2 border-b border-zinc-150 dark:border-zinc-800 pb-1">
            {weeks.map((w) => (
              <div key={w.from} className="flex-1 flex items-end justify-center gap-1.5 h-full" title={`Week of ${weekLabel(w.from)}: ₹${w.revenue.toLocaleString('en-IN')}, ${w.newCustomers} new customer${w.newCustomers === 1 ? '' : 's'}`}>
                {[[w.revenue, maxRevenue, `₹${w.revenue.toLocaleString('en-IN')}`, 'bg-[var(--primary)]'], [w.newCustomers, maxCustomers, w.newCustomers, 'bg-zinc-500']].map(([value, max, label, color], i) => (
                  <div key={i} className="flex-1 max-w-[36px] h-full flex flex-col items-center justify-end">
                    <span className="text-[9px] font-bold text-zinc-600 dark:text-zinc-300 mb-0.5 whitespace-nowrap">{label}</span>
                    <div className={`w-full rounded-t ${value > 0 ? color : 'bg-zinc-200 dark:bg-zinc-800'}`} style={{ height: `${max > 0 ? Math.max(3, Math.round((value / max) * 82)) : 3}%` }}></div>
                  </div>
                ))}
              </div>
            ))}
          </div>
          <div className="flex justify-between mt-3 text-[9px] text-black/50 dark:text-white/50 font-bold uppercase tracking-widest px-2 gap-4">
            {weeks.map((w) => <span key={w.from} className="flex-1 text-center">{weekLabel(w.from)}</span>)}
          </div>
        </div>
      </div>

      {/* Usage History (Real Ledger List) */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl overflow-hidden shadow-sm">
        <div className="p-3 border-b border-zinc-200 dark:border-zinc-800 flex justify-between items-center bg-zinc-50/50 dark:bg-zinc-900/50">
          <div>
            <h4 className="text-xs font-bold text-black dark:text-white">Recent Usage History</h4>
            <p className="text-[10px] text-zinc-400 mt-0.5">Latest 10 orders with a coupon, {rangeText.toLowerCase()}</p>
          </div>
          <span className="text-[10px] font-bold text-zinc-400 font-mono">
            {analytics.recentUsageHistory?.length || 0} Records
          </span>
        </div>
        
        {analytics.recentUsageHistory && analytics.recentUsageHistory.length > 0 ? (
          <div className="divide-y divide-zinc-200 dark:divide-zinc-800">
            {analytics.recentUsageHistory.map((item, idx) => (
              <div key={idx} className="px-3 py-2 flex justify-between items-center hover:bg-zinc-50 dark:hover:bg-zinc-850/30 transition-colors group">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-full bg-zinc-100 dark:bg-zinc-850 flex items-center justify-center border border-zinc-200 dark:border-zinc-700 shrink-0">
                    <User size={14} className="text-zinc-500" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-black dark:text-white">{item.customerName || 'Customer'}</p>
                    <p className="text-[10px] text-zinc-500 mt-0.5">
                      Order <span className="font-mono">{item.orderId}</span> • Store: {item.storeName || '—'}
                    </p>
                  </div>
                </div>
                <div className="text-right">
                  <div className="inline-block px-1.5 py-0.5 rounded bg-[var(--primary)]/10 border border-[var(--primary)]/20 text-[var(--primary)] text-[9px] font-bold mb-0.5">
                    {item.couponCode}
                  </div>
                  <p className="text-xs font-bold text-red-600 dark:text-red-400 font-mono">-₹{item.discountAmount || 0}</p>
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="py-12 px-4 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400 mb-2.5">
              <Inbox size={22} />
            </div>
            <h5 className="text-xs font-bold text-zinc-800 dark:text-zinc-200">No coupon redemptions recorded yet</h5>
            <p className="text-[10.5px] text-zinc-500 max-w-sm mt-1 leading-relaxed">
              When customers redeem coupons during checkout, their verified orders, discount amounts, and outlet metrics will populate here automatically.
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
