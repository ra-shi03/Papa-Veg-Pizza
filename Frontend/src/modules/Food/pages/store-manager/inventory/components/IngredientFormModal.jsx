import React, { useEffect, useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@food/components/ui/dialog";
import { Label } from "@food/components/ui/label";
import { Input } from "@food/components/ui/input";
import { AlertCircle, ClipboardList } from "lucide-react";
import { useSaveIngredient } from "../hooks/useSaveIngredient";

const CATEGORIES = ["Cheese", "Sauce", "Veggie & Toppings", "Flour & Dough", "Packaging & Addons", "Other"];
const UNITS = ["KG", "Litre", "Pcs", "Box (500 Pcs)"];
const EMPTY = { ingredientName: "", category: CATEGORIES[0], unit: UNITS[0], minimumStock: "", reorderLevel: "", costPerUnit: "", supplierName: "" };

const field = "h-8 px-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 text-xs font-semibold focus-visible:ring-1 focus-visible:ring-[var(--primary)]";
const labelCls = "text-[10px] font-black text-slate-400 uppercase tracking-widest";
const withCurrent = (list, value) => (value && !list.includes(value) ? [...list, value] : list);

// Add an ingredient ({}), or change the levels and details of one (its row). null = closed.
export function IngredientFormModal({ ingredient, onClose }) {
  const [form, setForm] = useState(EMPTY);
  const [error, setError] = useState("");
  const save = useSaveIngredient();
  const editing = !!ingredient?._id;

  useEffect(() => {
    if (!ingredient) return;
    setError("");
    setForm(Object.fromEntries(Object.keys(EMPTY).map((k) => [k, ingredient[k] ?? EMPTY[k]])));
  }, [ingredient]);

  const set = (key) => (e) => { setError(""); setForm((f) => ({ ...f, [key]: e.target.value })); };

  const submit = (e) => {
    e.preventDefault();
    if (!form.ingredientName.trim()) return setError("Enter the ingredient name");
    const numbers = {};
    for (const key of ["minimumStock", "reorderLevel", "costPerUnit"]) {
      numbers[key] = Number(form[key] || 0);
      if (!Number.isFinite(numbers[key]) || numbers[key] < 0) return setError("Numbers must be zero or more");
    }
    if (numbers.reorderLevel < numbers.minimumStock) return setError("The reorder level should not be below the minimum stock");
    const body = { category: form.category, unit: form.unit, supplierName: form.supplierName.trim(), ...numbers };
    save.mutate(editing ? { _id: ingredient._id, ...body } : { ingredientName: form.ingredientName.trim(), ...body }, { onSuccess: onClose });
  };

  const number = (key, text) => (
    <div className="space-y-1">
      <Label className={labelCls} htmlFor={key}>{text}</Label>
      <Input id={key} type="number" min="0" step="0.01" placeholder="0" value={form[key]} onChange={set(key)} className={field} />
    </div>
  );
  const select = (key, text, options) => (
    <div className="space-y-1">
      <Label className={labelCls} htmlFor={key}>{text}</Label>
      <select id={key} value={form[key]} onChange={set(key)} className={`${field} w-full bg-white dark:bg-zinc-900`}>
        {withCurrent(options, form[key]).map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </div>
  );

  return (
    <Dialog open={!!ingredient} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-lg lg:max-w-[calc(100vw-340px)] xl:max-w-lg lg:left-[calc(50%+140px)] p-4 md:p-5 rounded-2xl border border-zinc-150 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-xl max-h-[95vh] overflow-y-auto">
        <DialogHeader className="mb-3">
          <DialogTitle className="text-sm font-black text-zinc-900 dark:text-white tracking-tight flex items-center gap-1.5">
            <ClipboardList className="text-[var(--primary)] w-4 h-4" />
            {editing ? "Edit Ingredient" : "Add Ingredient"}
          </DialogTitle>
          <DialogDescription className="text-zinc-500 dark:text-zinc-400 text-[10px]">
            You get a low stock alert at the minimum stock. The stock count itself is changed with Update Stock.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="space-y-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
            <div className="md:col-span-2 space-y-1">
              <Label className={labelCls} htmlFor="ingredientName">Name</Label>
              <Input id="ingredientName" value={form.ingredientName} onChange={set("ingredientName")} disabled={editing} maxLength={120} placeholder="e.g. Red Paprika" className={field} />
            </div>
            {select("category", "Category", CATEGORIES)}
            {select("unit", "Unit", UNITS)}
            {number("minimumStock", `Minimum stock (${form.unit})`)}
            {number("reorderLevel", `Reorder level (${form.unit})`)}
            {number("costPerUnit", `Cost per ${form.unit} (₹)`)}
            <div className="space-y-1">
              <Label className={labelCls} htmlFor="supplierName">Supplier (optional)</Label>
              <Input id="supplierName" value={form.supplierName} onChange={set("supplierName")} maxLength={120} className={field} />
            </div>
          </div>

          {error && (
            <div className="p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/20 border border-rose-200 dark:border-rose-900/30 text-rose-600 dark:text-rose-400 text-[11px] font-bold flex items-center gap-1.5">
              <AlertCircle size={13} className="flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="pt-3 border-t border-zinc-150 dark:border-zinc-800 flex items-center justify-end gap-2">
            <button type="button" onClick={onClose} className="px-4 py-1.5 text-xs font-bold text-zinc-700 dark:text-zinc-300 border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800 rounded-lg cursor-pointer">Cancel</button>
            <button type="submit" disabled={save.isPending} className="px-4 py-1.5 text-xs font-bold text-white bg-[var(--primary)] hover:bg-[var(--primary)]/90 disabled:opacity-50 rounded-lg cursor-pointer">
              {save.isPending ? "Saving..." : editing ? "Save Changes" : "Add Ingredient"}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
