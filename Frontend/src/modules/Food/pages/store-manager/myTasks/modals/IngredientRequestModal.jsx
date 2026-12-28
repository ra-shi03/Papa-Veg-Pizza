import React, { useEffect, useState } from "react";
import { ShoppingCart, X, Loader2 } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import apiClient from "@/services/api/axios";
import { INV } from "../../inventory/hooks/inventoryApi";

export default function IngredientRequestModal({
  isOpen = false,
  onClose = () => {},
  onConfirm = () => {},
  loading = false,
}) {
  const [ingredientName, setIngredientName] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [reason, setReason] = useState("");

  // The store's own stock list (Inventory > Ingredient Stock): the request is matched to it and uses its unit
  const { data: stock = [], isLoading: stockLoading, isError: stockError } = useQuery({
    queryKey: ["inventory", "request-picker"],
    enabled: isOpen,
    staleTime: 30000,
    queryFn: async () => {
      const res = await apiClient.get(INV, { params: { limit: 100, page: 1 } });
      return Array.isArray(res?.data?.data) ? res.data.data : [];
    },
  });
  const picked = stock.find((i) => i.ingredientName === ingredientName) || null;
  const unit = picked?.unit || "";
  useEffect(() => {
    if (isOpen && !ingredientName && stock.length) setIngredientName(stock[0].ingredientName);
  }, [isOpen, stock, ingredientName]);

  if (!isOpen) return null;

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!picked) return;
    onConfirm({
      ingredientName,
      quantity,
      unit,
      reason,
    });
  };


  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-zinc-955/45 dark:bg-zinc-955/65 backdrop-blur-xs animate-fade">
      <div className="bg-white dark:bg-zinc-900 border border-zinc-150 dark:border-zinc-800 rounded-3xl p-5 shadow-xl max-w-sm w-full space-y-4 animate-scale">
        
        {/* Header */}
        <div className="flex justify-between items-center border-b border-zinc-100 dark:border-zinc-800 pb-3">
          <div className="flex items-center gap-1.5 text-slate-900 dark:text-white">
            <ShoppingCart size={15} className="text-[var(--secondary)]" />
            <span className="text-xs font-black uppercase tracking-wider">Request Ingredients</span>
          </div>
          <button
            onClick={onClose}
            className="p-1 rounded-md text-slate-400 dark:text-zinc-550 hover:bg-zinc-50 dark:hover:bg-zinc-850"
          >
            <X size={14} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          
          {/* Ingredient dropdown */}
          <div className="space-y-1">
            <label className="text-[9px] font-black text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
              Select Ingredient
            </label>
            {stockLoading ? (
              <div className="w-full text-xs font-semibold px-3 py-2 border border-zinc-200 dark:border-zinc-800 rounded-lg text-zinc-400 flex items-center gap-1.5">
                <Loader2 size={12} className="animate-spin" /> Loading the store's stock list...
              </div>
            ) : stockError ? (
              <p className="text-[11px] font-semibold text-rose-500">Could not load the stock list. Close and try again.</p>
            ) : stock.length === 0 ? (
              <p className="text-[11px] font-semibold text-amber-600 dark:text-amber-400">No ingredients in this store's stock list yet. Add them in Inventory &gt; Ingredient Stock first.</p>
            ) : (
              <select
                value={ingredientName}
                onChange={(e) => setIngredientName(e.target.value)}
                disabled={loading}
                className="w-full text-xs font-semibold px-3 py-2 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-zinc-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] transition-all cursor-pointer"
              >
                {stock.map((ing) => (
                  <option key={ing._id} value={ing.ingredientName}>
                    {ing.ingredientName} ({ing.currentStock} {ing.unit} in stock{ing.status && ing.status !== "In Stock" ? `, ${ing.status}` : ""})
                  </option>
                ))}
              </select>
            )}
          </div>

          {/* Quantity & Unit */}
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-[9px] font-black text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                Quantity
              </label>
              <input
                type="number"
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                min={0.1}
                step={0.1}
                required
                disabled={loading}
                className="w-full text-xs font-semibold px-3 py-2 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-zinc-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] transition-all"
              />
            </div>

            <div className="space-y-1">
              <label className="text-[9px] font-black text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
                Unit
              </label>
              {/* the unit the store keeps this ingredient in (from its stock list) */}
              <div className="w-full text-xs font-semibold px-3 py-2 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-zinc-100/70 dark:bg-zinc-950 text-slate-600 dark:text-zinc-400">
                {unit || "—"}
              </div>
            </div>
          </div>

          {/* Reason */}
          <div className="space-y-1">
            <label className="text-[9px] font-black text-slate-500 dark:text-zinc-400 uppercase tracking-wider">
              Reason
            </label>
            <textarea
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Large dinner rush, container empty..."
              rows={2}
              required
              disabled={loading}
              className="w-full text-xs font-semibold px-3 py-2 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-zinc-50 dark:bg-zinc-950 text-slate-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] transition-all disabled:opacity-50"
            />
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-50 dark:border-zinc-800/60">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="text-[10px] font-bold px-4 py-2 rounded-lg border border-zinc-300 dark:border-zinc-700 text-slate-700 dark:text-zinc-300 hover:bg-zinc-50 dark:hover:bg-zinc-850 active:scale-[0.98] transition-all disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading || !picked}
              className="text-[10px] font-bold px-4 py-2 rounded-lg bg-[var(--primary)] text-white hover:bg-[var(--primary-hover)] active:scale-[0.98] transition-all shadow-sm flex items-center gap-1 disabled:opacity-50 cursor-pointer"
            >
              {loading && <Loader2 size={12} className="animate-spin" />}
              <span>Send Request</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
