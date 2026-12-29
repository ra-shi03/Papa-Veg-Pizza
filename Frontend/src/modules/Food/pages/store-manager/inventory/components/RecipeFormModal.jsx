import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@food/components/ui/dialog";
import { Label } from "@food/components/ui/label";
import { AlertCircle, BookOpen, Plus, X } from "lucide-react";
import { useRecipeIngredients, useRecipeProducts, useSaveRecipe } from "../hooks/useRecipes";

const field = "h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-semibold bg-white dark:bg-zinc-900 outline-none focus:border-[var(--primary)]";
const labelCls = "text-[10px] font-black text-slate-400 uppercase tracking-widest";
const BLANK = { ingredientId: "", quantity: "", unit: "" };

// The units a stock unit can be measured in: grams of something counted in KG, and so on
const unitsFor = (unit) => ({ kg: ["g", "KG"], litre: ["ml", "Litre"] }[String(unit || "").toLowerCase()] || (unit ? [unit] : []));

// Add a recipe ({}), or edit one. null = closed.
export function RecipeFormModal({ recipe, onClose }) {
  const [name, setName] = useState("");
  const [size, setSize] = useState("");
  const [lines, setLines] = useState([BLANK]);
  const [error, setError] = useState("");
  const { data: products = [] } = useRecipeProducts();
  const { data: ingredients = [] } = useRecipeIngredients();
  const save = useSaveRecipe();

  useEffect(() => {
    if (!recipe) return;
    setError("");
    setName(recipe.name || "");
    setSize(recipe.size || "");
    setLines(recipe.ingredients?.length ? recipe.ingredients.map((i) => ({ ...i, quantity: String(i.quantity) })) : [BLANK]);
  }, [recipe]);

  const sizes = products.find((p) => p.name.toLowerCase() === name.trim().toLowerCase())?.sizes || [];
  const sizeOptions = size && !sizes.includes(size) ? [...sizes, size] : sizes;
  const setLine = (index, change) => { setError(""); setLines((all) => all.map((l, i) => (i === index ? { ...l, ...change } : l))); };
  const pick = (index, id) => {
    const ing = ingredients.find((i) => i._id === id);
    setLine(index, { ingredientId: id, name: ing?.name || "", unit: unitsFor(ing?.unit)[0] || "" });
  };

  const submit = (e) => {
    e.preventDefault();
    if (!name.trim()) return setError("Choose the item");
    const used = lines.filter((l) => l.ingredientId || l.name || l.quantity);
    if (!used.length) return setError("Add at least one ingredient");
    if (used.some((l) => !(l.ingredientId || l.name) || !(Number(l.quantity) > 0))) return setError("Every line needs an ingredient and a quantity above zero");
    // the parts this form does not show (code, photo, steps) are kept as they are
    const { recipeCode, image, prepTime, difficulty, instructions } = recipe;
    save.mutate({
      ...(recipe._id ? { _id: recipe._id, recipeCode, image, prepTime, difficulty, instructions } : {}),
      name: name.trim(), size,
      ingredients: used.map((l) => ({ ingredientId: l.ingredientId, name: l.name, quantity: Number(l.quantity), unit: l.unit })),
    }, { onSuccess: onClose });
  };

  return (
    <Dialog open={!!recipe} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg lg:max-w-[calc(100vw-340px)] xl:max-w-lg lg:left-[calc(50%+140px)] p-4 md:p-5 rounded-2xl border border-zinc-150 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl max-h-[95vh] overflow-y-auto">
        <DialogHeader className="mb-3">
          <DialogTitle className="text-sm font-black text-zinc-900 dark:text-white tracking-tight flex items-center gap-1.5">
            <BookOpen className="text-[var(--primary)] w-4 h-4" />
            {recipe?._id ? "Edit Recipe" : "Add Recipe"}
          </DialogTitle>
          <DialogDescription className="text-zinc-500 dark:text-zinc-400 text-[10px]">
            Enter what ONE piece uses. For an add-on like extra cheese, type the add-on's name as the item.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="space-y-1">
              <Label className={labelCls} htmlFor="recipe-item">Item</Label>
              <input id="recipe-item" list="recipe-products" value={name} maxLength={120} placeholder="Choose or type an item"
                onChange={(e) => { setError(""); setName(e.target.value); setSize(""); }} className={`${field} w-full`} />
              <datalist id="recipe-products">{products.map((p) => <option key={p.name} value={p.name} />)}</datalist>
            </div>
            <div className="space-y-1">
              <Label className={labelCls} htmlFor="recipe-size">Size</Label>
              <select id="recipe-size" value={size} onChange={(e) => { setError(""); setSize(e.target.value); }} className={`${field} w-full`}>
                <option value="">All sizes</option>
                {sizeOptions.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
            </div>
          </div>

          <div className="space-y-2">
            <span className={labelCls}>Ingredients for one</span>
            {lines.map((l, i) => {
              const stock = ingredients.find((x) => x._id === l.ingredientId);
              const units = unitsFor(stock?.unit);
              return (
                <div key={i} className="flex gap-2">
                  <select value={l.ingredientId || ""} onChange={(e) => pick(i, e.target.value)} aria-label="Ingredient" className={`${field} flex-1 min-w-0`}>
                    <option value="">{l.name && !l.ingredientId ? `${l.name} (not in stock list)` : "Ingredient"}</option>
                    {ingredients.map((x) => <option key={x._id} value={x._id}>{x.name}</option>)}
                  </select>
                  <input type="number" min="0" step="any" value={l.quantity} onChange={(e) => setLine(i, { quantity: e.target.value })} placeholder="Qty" aria-label="Quantity" className={`${field} w-20`} />
                  <select value={l.unit} onChange={(e) => setLine(i, { unit: e.target.value })} aria-label="Unit" className={`${field} w-20`}>
                    {(units.includes(l.unit) ? units : [l.unit, ...units]).map((u) => <option key={u} value={u}>{u || "Unit"}</option>)}
                  </select>
                  <button type="button" onClick={() => setLines((all) => (all.length > 1 ? all.filter((_, n) => n !== i) : [BLANK]))} aria-label="Remove ingredient" className="w-8 h-8 shrink-0 rounded-lg border border-zinc-200 dark:border-zinc-800 flex items-center justify-center text-zinc-500 cursor-pointer"><X size={13} /></button>
                </div>
              );
            })}
            <button type="button" onClick={() => setLines((all) => [...all, BLANK])} disabled={lines.length >= 40} className="text-xs font-bold text-[var(--primary)] flex items-center gap-1 cursor-pointer"><Plus size={12} />Add ingredient</button>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/30 text-rose-600 dark:text-rose-400 text-[11px] font-bold flex items-center gap-1.5">
              <AlertCircle size={13} className="flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-3 border-t border-zinc-150 dark:border-zinc-800 flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" disabled={save.isPending} className="px-4 py-1.5 text-xs font-bold text-white bg-[var(--primary)] hover:bg-[var(--primary)]/90 disabled:opacity-50 rounded-lg cursor-pointer">{save.isPending ? "Saving..." : "Save Recipe"}</button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
