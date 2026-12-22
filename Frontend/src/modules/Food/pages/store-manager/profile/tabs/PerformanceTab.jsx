import React, { useState, useEffect } from "react";
import { Award, TrendingUp, BarChart2, Star, Clock, AlertTriangle, Users, CheckCircle2, DollarSign, Activity } from "lucide-react";
import { ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, Cell } from "recharts";
import { profileApi } from "@food/api";
import PerformanceCard from "../components/PerformanceCard";

export default function PerformanceTab({ userRole = "store_manager" }) {
  const [loading, setLoading] = useState(true);
  const [perfData, setPerfData] = useState(null);

  useEffect(() => {
    const fetchPerformance = async () => {
      try {
        setLoading(true);
        const res = await profileApi.getPerformance();
        if (res.success) {
          setPerfData(res.data);
        }
      } catch (err) {
        console.error("Failed to load performance metrics", err);
      } finally {
        setLoading(false);
      }
    };
    fetchPerformance();
  }, []);

  // Every number here comes from the store's own orders, ratings and complaints of the last 30 days: nothing is made up.
  const pctOrNull = (v) => (v === null || v === undefined ? null : Number(v));
  const currentKPIs = [
    { label: "Order Completion (delivered vs cancelled)", value: pctOrNull(perfData?.completionRate) },
    { label: "Kitchen Ready On Time", value: pctOrNull(perfData?.onTimeRate) },
    { label: "Complaints Resolved", value: pctOrNull(perfData?.complaintResolutionRate) },
    { label: "Delivered Orders With Staff Recorded", value: pctOrNull(perfData?.staffAssignedRate) },
  ];
  const chartData = perfData?.weeklyOrders || [];
  const money = (n) => `₹${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;
  const rated = Number(perfData?.performanceRating) > 0;
  const ratingText = rated ? `${Number(perfData.performanceRating).toFixed(1)} / 5.0` : "No ratings yet";

  if (loading) {
    return (
      <div className="bg-white dark:bg-zinc-900 border border-zinc-150 dark:border-zinc-800 rounded-2xl p-5 space-y-4 animate-pulse">
        <div className="h-4 w-32 bg-zinc-200 dark:bg-zinc-800 rounded-md" />
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[1, 2, 3, 4].map((i) => (
            <div key={i} className="h-16 bg-zinc-100 dark:bg-zinc-850 rounded-xl" />
          ))}
        </div>
        <div className="h-[200px] bg-zinc-150 dark:bg-zinc-850 rounded-xl" />
      </div>
    );
  }

  const getCards = () => [
    {
      title: "Revenue Managed",
      value: money(perfData?.revenueManaged),
      subtext: `Delivered orders, last 30 days (${perfData?.deliveredOrders || 0})`,
      icon: DollarSign,
      color: "text-emerald-500 bg-emerald-50 dark:bg-emerald-950/20 border-emerald-100 dark:border-emerald-900/35",
    },
    {
      title: "Customer Satisfaction",
      value: rated ? `${Number(perfData.performanceRating).toFixed(1)} / 5` : "No ratings yet",
      subtext: `${perfData?.ratingCount || 0} customer rating${perfData?.ratingCount === 1 ? "" : "s"}, last 30 days`,
      icon: Users,
      color: "text-blue-500 bg-blue-50 dark:bg-blue-950/20 border-blue-100 dark:border-blue-900/35",
    },
    {
      title: "Kitchen On-Time Rate",
      value: perfData?.onTimeRate === null || perfData?.onTimeRate === undefined ? "No data yet" : `${perfData.onTimeRate}%`,
      subtext: "Orders ready by the promised time",
      icon: TrendingUp,
      color: "text-purple-500 bg-purple-50 dark:bg-purple-950/20 border-purple-100 dark:border-purple-900/35",
    },
    {
      title: "Average Prep Time",
      value: perfData?.avgPrepTime || "N/A",
      subtext: "Kitchen tasks you worked on",
      icon: Clock,
      color: "text-amber-500 bg-amber-50 dark:bg-amber-950/20 border-amber-100 dark:border-amber-900/35",
    },
  ];

  const cards = getCards();

  const getPerformanceBadge = (rating) => {
    const val = parseFloat(rating);
    if (!(val > 0)) return null;
    if (val >= 4.7) return { text: "Outstanding Performer", color: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/20 dark:text-rose-450 dark:border-rose-900/30" };
    if (val >= 4.5) return { text: "Highly Efficient Operator", color: "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/20 dark:text-amber-450 dark:border-amber-900/30" };
    return { text: "Standard Performer", color: "bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/20 dark:text-emerald-450 dark:border-emerald-900/30" };
  };

  const badge = getPerformanceBadge(perfData?.performanceRating);

  return (
    <div className="space-y-4">
      {/* PERFORMANCE METRICS CARDS */}
      <div className="bg-white dark:bg-zinc-900 border border-zinc-150 dark:border-zinc-800 rounded-2xl p-5 shadow-sm">
        <div className="flex items-center justify-between border-b border-zinc-100 dark:border-zinc-800 pb-3 mb-4">
          <div className="flex items-center gap-2">
            <Award size={16} className="text-[var(--primary)]" />
            <h2 className="text-sm font-black tracking-tight text-slate-900 dark:text-white uppercase">
              Operational Performance Overview
            </h2>
          </div>
          {badge && (
            <span className={`text-[9px] font-extrabold px-2 py-0.5 rounded-full border ${badge.color}`}>
              {badge.text}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {cards.map((card, index) => (
            <PerformanceCard
              key={index}
              title={card.title}
              value={card.value}
              subtext={card.subtext}
              icon={card.icon}
              colorClass={card.color}
            />
          ))}
        </div>
      </div>

      {/* CHARTS & DETAILS GRID */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        
        {/* PROGRESS BAR STATS */}
        <div className="lg:col-span-1 bg-white dark:bg-zinc-900 border border-zinc-150 dark:border-zinc-800 p-5 rounded-2xl shadow-sm flex flex-col justify-between">
          <div>
            <div className="flex items-center gap-1.5 border-b border-zinc-100 dark:border-zinc-800 pb-2 mb-4">
              <Activity size={14} className="text-[var(--secondary)]" />
              <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-tight">
                Skill Index Parameters
              </h3>
            </div>
            
            <div className="space-y-4">
              {currentKPIs.map((kpi, index) => (
                <div key={index} className="space-y-1">
                  <div className="flex justify-between items-center text-[10px] font-bold">
                    <span className="text-slate-500 dark:text-zinc-400">{kpi.label}</span>
                    <span className="text-[var(--primary)]">{kpi.value === null ? "No data yet" : `${kpi.value}%`}</span>
                  </div>
                  <div className="w-full h-1.5 bg-zinc-100 dark:bg-zinc-800 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-[var(--primary)] rounded-full transition-all duration-500"
                      style={{ width: `${kpi.value || 0}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="mt-6 pt-4 border-t border-zinc-50 dark:border-zinc-850 text-[9px] font-semibold text-slate-400 dark:text-zinc-500 leading-normal">
            *Worked out from this store's orders, kitchen times and complaints over the last 30 days.
          </div>
        </div>

        {/* WORKLOAD CHART PLACEHOLDER */}
        <div className="lg:col-span-2 bg-white dark:bg-zinc-900 border border-zinc-150 dark:border-zinc-800 p-5 rounded-2xl shadow-sm">
          <div className="flex items-center gap-1.5 border-b border-zinc-100 dark:border-zinc-800 pb-2 mb-4">
            <BarChart2 size={14} className="text-[var(--primary)]" />
            <h3 className="text-xs font-black text-slate-900 dark:text-white uppercase tracking-tight">
              Orders Per Week (last 5 weeks)
            </h3>
          </div>

          <div className="w-full h-[180px]">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData} margin={{ top: 10, right: 10, left: -25, bottom: 0 }}>
                <XAxis
                  dataKey="week"
                  tick={{ fontSize: 9, fontWeight: 700 }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fontSize: 9, fontWeight: 700 }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  contentStyle={{
                    fontSize: "10px",
                    fontWeight: 700,
                    borderRadius: "8px",
                    border: "1px solid #e4e4e7",
                    boxShadow: "0 2px 5px rgba(0,0,0,0.05)",
                  }}
                />
                <Bar dataKey="orders" name="Orders" radius={[4, 4, 0, 0]}>
                  {chartData.map((entry, index) => (
                    <Cell
                      key={`cell-${index}`}
                      fill={index === chartData.length - 1 ? "var(--primary)" : "var(--secondary)"}
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
