// Public reads for the landing page. Plain fetch on purpose: these are open endpoints, and the shared axios client
// signs requests in and (in dev) can fall back to mock data, neither of which a public page should do.

const base =
  typeof import.meta !== "undefined" && import.meta.env?.VITE_API_BASE_URL
    ? String(import.meta.env.VITE_API_BASE_URL).replace(/\/$/, "")
    : "/api/v1";

async function get(path) {
  const res = await fetch(`${base}${path}`, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`${path} ${res.status}`);
  const json = await res.json();
  return json?.data;
}

export async function post(path, body) {
  const res = await fetch(`${base}${path}`, { method: "POST", headers: { "Content-Type": "application/json", Accept: "application/json" }, body: JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.success === false) throw new Error(json?.error || json?.message || "Request failed");
  return json?.data;
}

export { get };

const safe = (promise, fallback) => promise.catch(() => fallback);

/** Everything the page needs in one go. A failed part comes back empty so the rest of the page still shows. */
export async function loadLanding() {
  const [landing, business, products, combos, categories, faqs] = await Promise.all([
    get("/settings/landing-page/public"),
    safe(get("/food/admin/business-settings/public"), {}),
    safe(get("/food/products/public"), []),
    safe(get("/food/combos/public"), []),
    safe(get("/food/categories/public"), []),
    safe(get("/food/faqs/public"), []),
  ]);
  return {
    content: landing?.content || {},
    live: landing?.live || {},
    business: business || {},
    products: Array.isArray(products) ? products : [],
    combos: Array.isArray(combos) ? combos : [],
    categories: Array.isArray(categories) ? categories : [],
    faqs: Array.isArray(faqs) ? faqs : [],
  };
}

export const rupees = (n) => `\u20B9${Number(n || 0).toLocaleString("en-IN", { maximumFractionDigits: 0 })}`;

/** Lowest size price when a product has sizes (what "starting at" means), else its own price. */
export function startingPrice(p) {
  const sizes = Array.isArray(p?.sizes) ? p.sizes.map((s) => Number(s?.price)).filter((n) => n > 0) : [];
  return sizes.length ? Math.min(...sizes) : Number(p?.price) || 0;
}

export function strikePrice(p, current) {
  const sizes = Array.isArray(p?.sizes) ? p.sizes : [];
  const cheapest = sizes.find((s) => Number(s?.price) === current);
  const original = Number(cheapest?.originalPrice || p?.originalPrice || 0);
  return original > current ? original : 0;
}

/** Menu picks for the page: orderable items with a photo, one per category in turn so the grid is varied. */
export function pickProducts(products, categoryId, limit, pizzaFirst = false) {
  const usable = products.filter((p) => p?.image && p.inStock !== false && p.status !== "Inactive" && startingPrice(p) > 0);
  if (categoryId && categoryId !== "all") return usable.filter((p) => String(p.categoryId?._id || p.categoryId) === categoryId).slice(0, limit);
  const buckets = new Map();
  for (const p of usable) {
    const key = String(p.categoryId?._id || p.categoryId || "x");
    if (!buckets.has(key)) buckets.set(key, []);
    buckets.get(key).push(p);
  }
  for (const list of buckets.values()) list.sort((a, b) => (b.badge ? 1 : 0) - (a.badge ? 1 : 0));
  const lists = [...buckets.values()];
  const out = [];
  if (pizzaFirst) {
    const isPizza = (p) => /pizza/i.test(`${p.name} ${p.categoryId?.label || ""}`);
    return [...usable.filter(isPizza), ...usable.filter((p) => !isPizza(p))].slice(0, limit);
  }
  for (let i = 0; out.length < limit && lists.some((l) => l[i]); i += 1) {
    for (const l of lists) if (l[i] && out.length < limit) out.push(l[i]);
  }
  return out;
}

const NOT_PIZZA = /beverage|drink|dessert|burger|pasta|fries|salad|taco|quesadilla|parcel|sandwich|pizzadilla|bread|dip|meal for|combo|cake|brownie|tea|shake|coke/i;
/** The pizzas to feature: real pizza photos, one per product name, from the menu's own pizza categories. */
export function pickPizzas(products, limit) {
  const seen = new Set();
  const out = [];
  const usable = products.filter((p) => p?.image && !/unsplash\.com/i.test(p.image) && p.inStock !== false && p.status !== "Inactive" && startingPrice(p) > 0 && !NOT_PIZZA.test(`${p.name} ${p.categoryId?.label || ""}`));
  usable.sort((a, b) => (b.badge ? 1 : 0) - (a.badge ? 1 : 0));
  for (const p of usable) {
    if (seen.has(p.name) || seen.has(p.image)) continue;
    seen.add(p.name); seen.add(p.image); out.push(p);
    if (out.length >= limit) break;
  }
  return out;
}

export const hexOk = (v) => (/^#[0-9a-f]{6}$/i.test(String(v || "").trim()) ? String(v).trim() : "");

/** White text on a dark brand colour, near-black on a light one. */
export function inkOn(hex) {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.5 ? "#22160f" : "#ffffff";
}

// Cloudinary pictures: cut away empty (transparent) edges so the pizza touches the picture edges.
export const trimEdges = (url) => (typeof url === "string" && url.includes("res.cloudinary.com") && url.includes("/image/upload/") && !url.includes("/e_trim") ? url.replace("/image/upload/", "/image/upload/e_trim/") : url);
