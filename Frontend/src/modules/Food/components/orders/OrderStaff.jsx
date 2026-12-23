import React from "react";
import { Users } from "lucide-react";

/**
 * The staff who worked an order, by name (the store manager puts them on the order before confirming it).
 * Shown on the order details of the store manager, franchise admin and super admin so staff work can be reviewed.
 * `list` is [{ _id, name }]; an order that is not staffed yet says so.
 */
export default function OrderStaff({ list = [], className = "" }) {
  const names = (list || []).filter((s) => s?.name);
  return (
    <div className={`p-4 rounded-xl border border-zinc-150 dark:border-zinc-800 space-y-2 ${className}`}>
      <h4 className="font-extrabold text-xs text-zinc-900 dark:text-zinc-100 uppercase tracking-wider flex items-center gap-1.5 m-0">
        <Users size={13} /> Staff on this order
      </h4>
      {names.length ? (
        <div className="flex flex-wrap gap-1.5">
          {names.map((s) => (
            <span key={s._id || s.name} className="px-2.5 py-1 rounded-full bg-emerald-50 dark:bg-emerald-950/20 border border-emerald-200 dark:border-emerald-900/40 text-emerald-700 dark:text-emerald-400 text-[11px] font-bold">
              {s.name}
            </span>
          ))}
        </div>
      ) : (
        <p className="text-[11px] text-zinc-400 font-semibold m-0">No staff recorded for this order.</p>
      )}
    </div>
  );
}
