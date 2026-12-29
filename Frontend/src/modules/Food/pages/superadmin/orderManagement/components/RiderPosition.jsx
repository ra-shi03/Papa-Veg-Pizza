import React from 'react';
import { ExternalLink, MapPin, Store, Truck, User } from 'lucide-react';

const has = (p) => Number.isFinite(Number(p?.lat)) && Number.isFinite(Number(p?.lng)) && p.lat != null && p.lng != null;
const mapUrl = (p) => `https://www.google.com/maps?q=${p.lat},${p.lng}`;

/** Straight line distance in km between two points. */
const km = (a, b) => {
  const rad = (d) => (Number(d) * Math.PI) / 180;
  const h = Math.sin(rad(b.lat - a.lat) / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(rad(b.lng - a.lng) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(h));
};

/** Where the store, the rider and the customer are, from the positions saved on the order. Nothing is drawn or guessed. */
export default function RiderPosition({ store, rider, customer, riderName }) {
  const rows = [
    { key: 'store', label: 'Store', icon: Store, point: store, none: 'No position saved for this store' },
    { key: 'rider', label: riderName ? `Rider (${riderName}), last known position` : 'Rider', icon: Truck, point: rider, none: riderName ? 'The rider has not shared a position yet' : 'No rider on this order yet' },
    { key: 'customer', label: 'Customer', icon: User, point: customer, none: 'No position saved for this address' },
  ];
  const route = has(store) && has(customer)
    ? `https://www.google.com/maps/dir/?api=1&origin=${store.lat},${store.lng}&destination=${customer.lat},${customer.lng}`
    : '';
  return (
    <div className="space-y-2 text-xs font-semibold">
      {rows.map(({ key, label, icon: Icon, point, none }) => (
        <div key={key} className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950">
          <div className="flex items-center gap-2 min-w-0">
            <Icon size={14} className="text-[var(--primary)] shrink-0" />
            <div className="min-w-0">
              <p className="text-[10px] text-zinc-500">{label}</p>
              <p className="text-zinc-800 dark:text-zinc-200 truncate">{has(point) ? `${Number(point.lat).toFixed(5)}, ${Number(point.lng).toFixed(5)}` : none}</p>
            </div>
          </div>
          {has(point) && (
            <a href={mapUrl(point)} target="_blank" rel="noopener noreferrer" className="text-[10px] font-bold text-[var(--primary)] hover:underline flex items-center gap-1 shrink-0">
              Map <ExternalLink size={11} />
            </a>
          )}
        </div>
      ))}
      <div className="flex items-center justify-between text-[10px] text-zinc-500 px-0.5">
        <span>{has(rider) && has(customer) ? `Rider is about ${km(rider, customer).toFixed(1)} km from the customer (straight line)` : ''}</span>
        {route && (
          <a href={route} target="_blank" rel="noopener noreferrer" className="font-bold text-[var(--primary)] hover:underline flex items-center gap-1 shrink-0">
            <MapPin size={11} /> Route: store to customer
          </a>
        )}
      </div>
    </div>
  );
}
