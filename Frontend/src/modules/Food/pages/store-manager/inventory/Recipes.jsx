import React, { useState } from "react";
import { BookOpen, Pencil, Plus, Search, Trash2 } from "lucide-react";
import { useDeleteRecipe, useRecipes } from "./hooks/useRecipes";
import { RecipeFormModal } from "./components/RecipeFormModal";

// What each item on the menu uses. When an order is confirmed, the ingredients of its items come off the stock.
export default function Recipes() {
  const { data: recipes = [], isLoading, error, refetch } = useRecipes();
  const remove = useDeleteRecipe();
  const [form, setForm] = useState(null); // {} = add, a recipe = edit
  const [search, setSearch] = useState("");

  const needle = search.trim().toLowerCase();
  const shown = recipes.filter((r) => !needle || `${r.name} ${r.size}`.toLowerCase().includes(needle));
  const onDelete = (r) => {
    if (window.confirm(`Delete the recipe for ${r.name}${r.size ? ` (${r.size})` : ""}? Orders for it will no longer change the stock.`)) remove.mutate(r._id);
  };

  return (
    <div className="p-4 space-y-4 bg-neutral-105 dark:bg-zinc-950 min-h-screen">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 bg-white dark:bg-zinc-900 p-4 rounded-2xl border border-zinc-150 dark:border-zinc-800 shadow-sm">
        <div>
          <h1 className="text-base font-black tracking-tight text-slate-900 dark:text-white flex items-center gap-1.5">
            <BookOpen className="text-[var(--primary)] w-5 h-5" />
            Recipes
          </h1>
          <p className="text-zinc-500 dark:text-zinc-400 text-[11px] mt-0.5">
            What each item uses. When you confirm an order, its ingredients come off your stock. Items without a recipe change nothing.
          </p>
        </div>
        <button onClick={() => setForm({})} className="h-8 px-3 self-start bg-[var(--primary)] hover:bg-[var(--primary)]/90 text-white rounded-lg text-xs font-bold flex items-center gap-1 shadow-sm cursor-pointer">
          <Plus size={13} className="stroke-[2.5]" />
          Add Recipe
        </button>
      </div>

      <div className="bg-white dark:bg-zinc-900 rounded-2xl border border-zinc-150 dark:border-zinc-800 shadow-sm">
        <div className="p-3 border-b border-zinc-100 dark:border-zinc-800">
          <div className="relative max-w-xs">
            <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-zinc-400" />
            <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search recipes" aria-label="Search recipes"
              className="w-full h-8 pl-8 pr-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-transparent text-xs font-semibold outline-none focus:border-[var(--primary)]" />
          </div>
        </div>

        {isLoading ? (
          <p className="p-8 text-center text-xs font-bold text-zinc-400">Loading recipes...</p>
        ) : error ? (
          <p className="p-8 text-center text-xs font-bold text-rose-600">
            {error.message} <button onClick={() => refetch()} className="underline cursor-pointer">Try again</button>
          </p>
        ) : shown.length === 0 ? (
          <p className="p-8 text-center text-xs font-bold text-zinc-400">{recipes.length ? "No recipe matches your search." : "No recipes yet. Add one for each item whose stock you want counted."}</p>
        ) : (
          <ul className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {shown.map((r) => (
              <li key={r._id} className="p-4 flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-black text-slate-900 dark:text-white">
                    {r.name} <span className="font-bold text-zinc-400">{r.size || "All sizes"}</span>
                  </p>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1">
                    {r.ingredients.map((i) => `${i.name} ${i.quantity} ${i.unit}`.trim()).join(", ") || "No ingredients"}
                  </p>
                </div>
                <div className="flex gap-1.5 shrink-0">
                  <button onClick={() => setForm(r)} title="Edit" aria-label={`Edit ${r.name}`} className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-600 dark:text-zinc-300 cursor-pointer"><Pencil size={13} /></button>
                  <button onClick={() => onDelete(r)} disabled={remove.isPending} title="Delete" aria-label={`Delete ${r.name}`} className="w-8 h-8 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-rose-600 cursor-pointer disabled:opacity-50"><Trash2 size={13} /></button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>

      <RecipeFormModal recipe={form} onClose={() => setForm(null)} />
    </div>
  );
}
