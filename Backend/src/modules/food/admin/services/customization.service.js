// What a customer may add to one product. The one place this is decided: the public menu sends the ids and the
// order pricing checks against the same lists.
//   - the category's "customizable" switch turns everything off (only the size is left to pick)
//   - the category's customizeTypes limits which add-on types are offered (empty = every type)
//   - add-ons the super admin assigned to the product replace the full list of their own type
const lower = (v) => String(v || '').trim().toLowerCase();
const isCrust = (a) => lower(a.type).includes('crust');
const idOf = (x) => String(x?._id || x);

export function customizationFor(product, category, addons) {
  if (category?.customizable === false) return { customizable: false, crusts: [], extras: [] };
  const types = new Set((category?.customizeTypes || []).map(lower));
  const allowed = addons.filter((a) => a.status !== 'Inactive' && (!types.size || types.has(lower(a.type))));

  const assigned = new Set((product.toppings || []).map(idOf));
  const others = allowed.filter((a) => !isCrust(a));
  const limited = new Set(others.filter((a) => assigned.has(idOf(a))).map((a) => lower(a.type)));
  const extras = others.filter((a) => !limited.has(lower(a.type)) || assigned.has(idOf(a)));

  let crusts = [];
  if (product.showCrust !== false) {
    const all = allowed.filter(isCrust);
    const own = new Set((product.crusts || []).map(idOf));
    const picked = own.size ? all.filter((a) => own.has(idOf(a))) : all.filter((a) => assigned.has(idOf(a)));
    crusts = picked.length ? picked : all;
  }
  return { customizable: true, crusts, extras };
}
