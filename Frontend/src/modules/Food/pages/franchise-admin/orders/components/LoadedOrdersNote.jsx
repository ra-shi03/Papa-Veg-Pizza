import React from "react";
import { Loader2 } from "lucide-react";
import { useLoadedOrders } from "../ordersQuery";

// Which orders the lists, charts and exports on this page cover, with a button for older ones
export default function LoadedOrdersNote() {
  const { from, all, loadingOlder, loadOlder } = useLoadedOrders();
  return (
    <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-zinc-500">
      <span>
        {!from ? "Loading orders..." : all ? "Showing every order." : `Showing orders since ${from.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}.`}
      </span>
      {from && !all && (
        <button
          type="button"
          onClick={loadOlder}
          disabled={loadingOlder}
          className="inline-flex items-center gap-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 px-2.5 py-1 font-bold text-zinc-700 dark:text-zinc-300 disabled:opacity-50 cursor-pointer"
        >
          {loadingOlder && <Loader2 size={12} className="animate-spin" />}
          Load older orders
        </button>
      )}
    </div>
  );
}
