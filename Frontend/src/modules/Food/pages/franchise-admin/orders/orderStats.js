// Figures for the order charts, worked out from a list of orders or refund requests.
const COLORS = ["#f97316", "#3b82f6", "#eab308", "#a855f7", "#ef4444", "#6b7280"];

/** How often each value appears, biggest first; past the fifth they are added up as "Other". */
export function breakdown(values) {
  const count = new Map();
  values.forEach((v) => count.set(v, (count.get(v) || 0) + 1));
  const sorted = [...count.entries()].sort((a, b) => b[1] - a[1]);
  const top = sorted.slice(0, 5);
  const rest = sorted.slice(5).reduce((s, [, n]) => s + n, 0);
  if (rest) top.push(["Other", rest]);
  return top.map(([name, value], i) => ({ name, value, fill: COLORS[i % COLORS.length] }));
}

/** One point per day for the last `days` days: [{ date: "12 Dec", [key]: total }]. */
export function dailySeries(rows, dateOf, key, amountOf = () => 1, days = 14) {
  return Array.from({ length: days }, (_, i) => {
    const day = new Date();
    day.setDate(day.getDate() - (days - 1 - i));
    const total = rows.filter((r) => new Date(dateOf(r)).toDateString() === day.toDateString()).reduce((s, r) => s + amountOf(r), 0);
    return { date: day.toLocaleDateString("en-IN", { day: "2-digit", month: "short" }), [key]: total };
  });
}

/** For each store, the percentage of its orders that match; highest first. */
export function shareByStore(orders, matches) {
  const by = new Map();
  orders.forEach((o) => {
    const row = by.get(o.store.storeId) || { name: o.store.name, all: 0, hit: 0 };
    row.all += 1;
    if (matches(o)) row.hit += 1;
    by.set(o.store.storeId, row);
  });
  return [...by.values()]
    .map((r) => ({ name: r.name, percentage: Math.round((r.hit / r.all) * 1000) / 10 }))
    .sort((a, b) => b.percentage - a.percentage)
    .slice(0, 8);
}
