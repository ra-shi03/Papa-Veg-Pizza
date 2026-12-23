import React, { useState, useMemo } from "react";
import { RefreshCw, ChefHat, UserCheck, CheckCircle2, Pizza, Clock, ShieldAlert, Search } from "lucide-react";
import { Tag, Button, Tooltip } from "antd";

import { useActiveOrders } from "../orders/hooks/useActiveOrders";
import AssignStaffModal from "../orders/components/AssignStaffModal";
import MarkReadyModal from "../orders/components/MarkReadyModal";
import SocketStatusBadge from "./components/SocketStatusBadge";

// Preparation Board: the orders in the kitchen and who is working them.
// There are no stations (pizza / baking / packaging) any more: the store manager puts staff on an order, then confirms
// it and it goes to the delivery partner. Two columns follow that: orders that still need staff, and orders with staff
// that are ready to confirm. The same screens, modals and server rules as Active Orders.

const minutesLeft = (expectedReadyAt) => {
  if (!expectedReadyAt) return null;
  return Math.round((new Date(expectedReadyAt) - Date.now()) / 60000);
};

function OrderCard({ order, onAssign, onConfirm }) {
  const staff = order.assignedStaffList || [];
  const left = minutesLeft(order.expectedReadyAt);
  const late = left !== null && left < 0;
  return (
    <div className={`bg-white dark:bg-zinc-900 border rounded-2xl p-3.5 shadow-sm space-y-3 ${late ? "border-red-300 dark:border-red-900/60" : "border-zinc-200 dark:border-zinc-800"} ${order.isPaused ? "opacity-60 border-dashed" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-xs font-black text-slate-900 dark:text-zinc-100 m-0">{order.orderNumber}</p>
          <p className="text-[10px] text-zinc-400 font-bold m-0 truncate">{order.customer?.name}</p>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          {order.priority === "urgent" && (
            <Tag color="volcano" className="font-extrabold border-0 rounded-full text-[9px] m-0 flex items-center gap-0.5"><ShieldAlert size={10} /> Urgent</Tag>
          )}
          {order.isPaused && <Tag color="warning" className="font-extrabold border-0 rounded-full text-[9px] m-0">Paused</Tag>}
          {left !== null && (
            <span className={`text-[10px] font-black px-2 py-0.5 rounded-full flex items-center gap-1 ${late ? "bg-red-50 text-red-600 border border-red-200" : "bg-slate-100 text-slate-700 dark:bg-zinc-800 dark:text-zinc-300"}`}>
              <Clock size={10} /> {late ? `${Math.abs(left)}m late` : `${left}m`}
            </span>
          )}
        </div>
      </div>

      {/* The pizzas to make */}
      <div className="bg-slate-50 dark:bg-zinc-950 p-2.5 rounded-xl border border-zinc-150 dark:border-zinc-800/40 text-[11px] space-y-1.5">
        {(order.items || []).map((item, idx) => (
          <div key={idx} className="flex justify-between gap-2 font-semibold text-slate-700 dark:text-zinc-300">
            <span className="min-w-0">
              <span className="font-bold">{item.name}</span>
              {(item.size || item.variant) && <span className="text-zinc-400"> · {[item.size, item.variant].filter(Boolean).join(" · ")}</span>}
            </span>
            <span className="text-primary font-black shrink-0">x{item.quantity}</span>
          </div>
        ))}
        {order.kitchenNote && <p className="border-t border-zinc-200 dark:border-zinc-800 pt-1 mt-1 text-[10px] text-amber-700 dark:text-amber-400 italic m-0">Note: {order.kitchenNote}</p>}
      </div>

      {/* Who is working it */}
      <div className="flex flex-wrap gap-1 items-center">
        {staff.length ? staff.map((s) => (
          <span key={s._id} className="px-2 py-0.5 rounded-full bg-green-50 border border-green-200 text-green-700 text-[10px] font-bold">{s.name}</span>
        )) : <span className="text-[10px] text-amber-600 font-bold">No staff assigned yet</span>}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-zinc-100 dark:border-zinc-800/40 pt-2">
        <Button size="small" onClick={() => onAssign(order)} icon={<UserCheck size={12} />}
          className="!border-primary/45 !text-primary bg-white dark:bg-zinc-900 rounded-full text-[11px] font-bold flex items-center gap-1 cursor-pointer">
          {staff.length ? "Change staff" : "Assign staff"}
        </Button>
        <Tooltip title={staff.length ? "Confirm order" : "Assign staff first"}>
          <Button size="small" disabled={!staff.length} onClick={() => onConfirm(order)} icon={<CheckCircle2 size={12} />}
            className="!bg-primary hover:!bg-primary-hover border-0 !text-white rounded-full text-[11px] font-bold flex items-center gap-1 cursor-pointer disabled:opacity-40">
            Confirm
          </Button>
        </Tooltip>
      </div>
    </div>
  );
}

function Column({ title, icon: Icon, tone, orders, isLoading, empty, onAssign, onConfirm }) {
  return (
    <div className="flex flex-col bg-slate-50/50 dark:bg-zinc-950/40 border border-slate-100 dark:border-zinc-850 rounded-3xl p-3 space-y-3 min-h-[420px]">
      <div className="flex items-center justify-between px-1">
        <div className="flex items-center gap-2">
          <Icon size={15} className="text-slate-500 dark:text-zinc-400" />
          <h3 className="text-[11px] font-black text-slate-800 dark:text-zinc-300 uppercase tracking-widest m-0">{title}</h3>
        </div>
        <span className={`text-[10px] font-black px-2 py-0.5 rounded-full ${tone}`}>{isLoading ? "..." : orders.length}</span>
      </div>
      <div className="flex-1 space-y-2.5 overflow-y-auto max-h-[640px] pr-1">
        {!isLoading && orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center text-center p-8 bg-white/40 dark:bg-zinc-900/30 border border-dashed border-slate-200 dark:border-zinc-800 rounded-2xl min-h-[150px]">
            <Pizza size={22} className="text-zinc-300 mb-1" />
            <p className="text-[10px] font-bold text-slate-400 m-0">{empty}</p>
          </div>
        ) : orders.map((o) => <OrderCard key={o._id} order={o} onAssign={onAssign} onConfirm={onConfirm} />)}
      </div>
    </div>
  );
}

export default function PreparationBoard() {
  const [search, setSearch] = useState("");
  const [priority, setPriority] = useState("All");
  const [delayedOnly, setDelayedOnly] = useState(false);
  const [lastRefreshed, setLastRefreshed] = useState(new Date());
  const [selected, setSelected] = useState(null);
  const [modal, setModal] = useState(null); // 'assign' | 'confirm'

  const filters = useMemo(() => ({ search, priority, delayedOnly: delayedOnly ? "true" : "false" }), [search, priority, delayedOnly]);
  const { data: orders = [], isLoading, refetch, socketConnected } = useActiveOrders(filters);

  const needStaff = orders.filter((o) => !(o.assignedStaffList || []).length);
  const staffed = orders.filter((o) => (o.assignedStaffList || []).length);
  const pizzas = orders.reduce((n, o) => n + (o.items || []).reduce((m, i) => m + (Number(i.quantity) || 0), 0), 0);

  const open = (kind) => (order) => { setSelected(order); setModal(kind); };
  const close = () => setModal(null);

  return (
    <div className="p-4 md:p-6 space-y-4 max-w-8xl mx-auto min-h-screen text-slate-800 dark:text-zinc-200">
      <div className="sticky top-0 z-20 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white/80 dark:bg-zinc-900/80 backdrop-blur-md p-4 rounded-3xl border border-slate-100 dark:border-zinc-850 shadow-sm">
        <div>
          <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-2 m-0">
            <span>Preparation Board</span>
            <ChefHat size={16} className="text-[var(--primary)] animate-pulse" />
          </h1>
          <p className="text-xs font-bold text-slate-400 mt-0.5 mb-0">Put staff on each order, then confirm it for the delivery partner.</p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          <SocketStatusBadge connected={socketConnected} />
          <span className="text-[9px] font-black text-slate-400 bg-slate-50 dark:bg-zinc-950 px-2.5 py-1 rounded-xl border border-slate-100 dark:border-zinc-850">
            UPDATED: {lastRefreshed.toLocaleTimeString("en-IN", { hour: "2-digit", minute: "2-digit", second: "2-digit", hour12: true })}
          </span>
          <button onClick={() => { refetch(); setLastRefreshed(new Date()); }} title="Refresh Board"
            className="h-8 w-8 bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400 border border-slate-150 dark:border-zinc-850 rounded-xl flex items-center justify-center cursor-pointer">
            <RefreshCw size={12} />
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
        {[["Orders in kitchen", orders.length], ["Need staff", needStaff.length], ["Ready to confirm", staffed.length], ["Pizzas / items", pizzas]].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-3">
            <p className="text-[10px] font-bold uppercase text-zinc-400 m-0">{label}</p>
            <p className="text-xl font-black text-slate-900 dark:text-zinc-100 m-0">{value}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-wrap items-end gap-2">
        <label className="flex flex-col gap-1 text-[10px] font-bold uppercase text-zinc-400">Search
          <span className="relative">
            <Search size={12} className="absolute left-2.5 top-3 text-zinc-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Order no, customer, phone"
              className="h-9 pl-7 pr-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs normal-case font-semibold text-black dark:text-zinc-100" />
          </span>
        </label>
        <label className="flex flex-col gap-1 text-[10px] font-bold uppercase text-zinc-400">Priority
          <select value={priority} onChange={(e) => setPriority(e.target.value)} className="h-9 px-2 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-xs font-semibold text-black dark:text-zinc-100">
            <option value="All">All</option><option value="urgent">Urgent</option><option value="normal">Normal</option>
          </select>
        </label>
        <label className="flex items-center gap-1.5 h-9 text-xs font-bold text-slate-600 dark:text-zinc-300 cursor-pointer">
          <input type="checkbox" checked={delayedOnly} onChange={(e) => setDelayedOnly(e.target.checked)} /> Late orders only
        </label>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <Column title="Needs staff" icon={UserCheck} tone="bg-amber-50 text-amber-700 border border-amber-200" orders={needStaff} isLoading={isLoading}
          empty="No orders waiting for staff." onAssign={open("assign")} onConfirm={open("confirm")} />
        <Column title="Staff assigned - confirm" icon={CheckCircle2} tone="bg-emerald-50 text-emerald-700 border border-emerald-200" orders={staffed} isLoading={isLoading}
          empty="No orders ready to confirm." onAssign={open("assign")} onConfirm={open("confirm")} />
      </div>

      <AssignStaffModal visible={modal === "assign"} onClose={close} order={selected} />
      <MarkReadyModal visible={modal === "confirm"} onClose={close} order={selected} />
    </div>
  );
}
