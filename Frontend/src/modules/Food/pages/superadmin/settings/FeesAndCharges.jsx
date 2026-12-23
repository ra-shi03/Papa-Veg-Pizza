import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Save } from 'lucide-react';
import { adminAPI } from '@food/api';

// Fees the customer is charged on every order, and the cancellation policy. The server applies exactly these values.
// Each field has a Shown/Hidden switch: Hidden means that charge is not applied and not shown in the cart or bill.
const FIELDS = [
  { key: 'handlingFee', label: 'Handling charge (₹)', hint: 'Flat amount added to every order. GST is charged on it.' },
  { key: 'platformFee', label: 'Platform fee (₹)', hint: 'Flat amount added to every order.' },
  { key: 'packagingFee', label: 'Packaging fee (₹)', hint: 'Flat amount added to every order.' },
  { key: 'deliveryFee', label: 'Delivery fee for the 1st km (₹)', hint: 'Default base fee. Each extra km adds the per km fee below. A zone fee below replaces it for that zone.' },
  { key: 'freeDeliveryThreshold', label: 'Free delivery above (₹)', hint: 'Order subtotal at or above this ships free. 0 turns it off.' },
  { key: 'gstRate', label: 'GST (%)', hint: 'Total tax rate; customers see it as a single "Taxes" line.' },
  { key: 'cancellationFee', label: 'Cancellation fee (₹)', hint: 'Kept from prepaid orders cancelled after the free window. Cash orders are never charged.' },
  { key: 'cancellationFreeMinutes', label: 'Free cancellation window (minutes)', hint: 'Cancelling within this time after ordering costs nothing.' },
];

const blank = Object.fromEntries(FIELDS.map((f) => [f.key, '']));

function Switch({ on, onClick, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} disabled={disabled} onClick={onClick} className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
      <span className={`relative inline-block h-5 w-9 rounded-full transition-colors ${on ? 'bg-emerald-500' : 'bg-zinc-300 dark:bg-zinc-700'}`}>
        <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${on ? 'translate-x-4' : ''}`} />
      </span>
      {on ? 'Enabled' : 'Disabled'}
    </button>
  );
}

export default function FeesAndCharges() {
  const [values, setValues] = useState(blank);
  // Per extra km rate (empty = 0) and one fee row per zone: { zoneId, zoneName, baseFee, perKmFee }
  const [perKmFee, setPerKmFee] = useState('');
  const [zoneFees, setZoneFees] = useState([]);
  const [zones, setZones] = useState([]);
  const [zoneDraft, setZoneDraft] = useState({ zoneId: '', baseFee: '', perKmFee: '' });
  // Riders this close to a store get its order offers (empty = the server default, 10 km)
  const [riderRadius, setRiderRadius] = useState('');
  // true = shown to the customer in the cart and bill (and charged); missing counts as on
  const [toggles, setToggles] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    adminAPI.getFeeSettings()
      .then((res) => {
        const doc = res?.data?.data?.feeSettings;
        if (doc) {
          setValues(Object.fromEntries(FIELDS.map((f) => [f.key, doc[f.key] ?? ''])));
          setPerKmFee(doc.perKmFee ?? '');
          setZoneFees(doc.zoneDeliveryFees || []);
          setToggles(doc.feeToggles || {});
          setRiderRadius(doc.riderSearchRadiusKm ?? '');
        }
      })
      .catch(() => toast.error('Could not load fee settings'))
      .finally(() => setLoading(false));
    adminAPI.getZones()
      .then((res) => setZones(Array.isArray(res?.data?.data) ? res.data.data : []))
      .catch(() => setZones([]));
  }, []);

  const zoneName = (id) => zones.find((z) => String(z._id || z.id) === String(id))?.name || zoneFees.find((z) => String(z.zoneId) === String(id))?.zoneName || 'Zone';
  const freeZones = zones.filter((z) => !zoneFees.some((f) => String(f.zoneId) === String(z._id || z.id)));
  const addZoneFee = () => {
    if (!zoneDraft.zoneId) return toast.error('Choose a zone');
    if (zoneDraft.baseFee === '' || zoneDraft.perKmFee === '' || Number(zoneDraft.baseFee) < 0 || Number(zoneDraft.perKmFee) < 0) return toast.error('Enter the delivery fee and the per extra km fee');
    setZoneFees((rows) => [...rows, { zoneId: zoneDraft.zoneId, zoneName: zoneName(zoneDraft.zoneId), baseFee: Number(zoneDraft.baseFee), perKmFee: Number(zoneDraft.perKmFee) }]);
    setZoneDraft({ zoneId: '', baseFee: '', perKmFee: '' });
  };

  const save = async () => {
    setSaving(true);
    try {
      const body = Object.fromEntries(FIELDS.map((f) => [f.key, values[f.key] === '' ? null : Number(values[f.key])]));
      body.feeToggles = Object.fromEntries([...FIELDS.map((f) => f.key), 'perKmFee', 'zoneDeliveryFees'].map((k) => [k, toggles[k] !== false]));
      body.perKmFee = perKmFee === '' ? null : Number(perKmFee);
      body.zoneDeliveryFees = zoneFees.map((z) => ({ zoneId: z.zoneId, baseFee: Number(z.baseFee), perKmFee: Number(z.perKmFee) }));
      body.riderSearchRadiusKm = riderRadius === '' ? null : Number(riderRadius);
      await adminAPI.createOrUpdateFeeSettings(body);
      toast.success('Fees saved. New orders use them immediately.');
    } catch (err) {
      toast.error(err?.response?.data?.message || 'Could not save fee settings');
    } finally {
      setSaving(false);
    }
  };

  const input = 'w-full h-10 px-3 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-sm text-black dark:text-zinc-100';

  return (
    <div className="p-3 md:p-4 pb-16 max-w-[900px] mx-auto bg-zinc-50 dark:bg-zinc-955 min-h-screen w-full space-y-4">
      <div>
        <h1 className="text-lg font-bold text-black dark:text-zinc-100">Fees &amp; Charges</h1>
        <p className="text-xs text-zinc-600 dark:text-zinc-400">What customers pay on top of the food, and the cancellation policy. Existing orders keep the cancellation policy they were placed under.</p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4">
        {FIELDS.map((f) => (
          <div key={f.key} className="block">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor={`fee-${f.key}`} className="text-xs font-semibold text-black dark:text-zinc-100">{f.label}</label>
              <button type="button" role="switch" aria-checked={toggles[f.key] !== false} disabled={loading}
                title={toggles[f.key] !== false ? 'Shown to customers in cart & bill' : 'Hidden from customers and not charged'}
                onClick={() => setToggles((t) => ({ ...t, [f.key]: t[f.key] === false }))}
                className="inline-flex items-center gap-1.5 text-[11px] text-zinc-600 dark:text-zinc-400">
                <span className={`relative inline-block h-5 w-9 rounded-full transition-colors ${toggles[f.key] !== false ? 'bg-emerald-500' : 'bg-zinc-300 dark:bg-zinc-700'}`}>
                  <span className={`absolute top-0.5 left-0.5 h-4 w-4 rounded-full bg-white shadow transition-transform ${toggles[f.key] !== false ? 'translate-x-4' : ''}`} />
                </span>
                {toggles[f.key] !== false ? 'Shown' : 'Hidden'}
              </button>
            </div>
            <input id={`fee-${f.key}`} type="number" min="0" step="any" disabled={loading} className={`${input} ${toggles[f.key] === false ? 'opacity-50' : ''}`} value={values[f.key]}
              onChange={(e) => setValues((v) => ({ ...v, [f.key]: e.target.value }))} />
            <span className="text-[11px] text-zinc-500">{f.hint}</span>
          </div>
        ))}
      </div>

      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <label htmlFor="fee-perKmFee" className="text-xs font-semibold text-black dark:text-zinc-100">Per extra km fee (₹)</label>
          <Switch on={toggles.perKmFee !== false} disabled={loading} onClick={() => setToggles((t) => ({ ...t, perKmFee: t.perKmFee === false }))} />
        </div>
        <input id="fee-perKmFee" type="number" min="0" step="any" disabled={loading} className={`${input} ${toggles.perKmFee === false ? 'opacity-50' : ''}`}
          value={perKmFee} onChange={(e) => setPerKmFee(e.target.value)} />
        <span className="block text-[11px] text-zinc-500">Charged for every km beyond the 1st km, between the store and the delivery address. Delivery fee = fee for the 1st km + (distance - 1) × this rate, rounded up to a whole rupee.</span>
      </div>

      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-semibold text-black dark:text-zinc-100">Zone-wise delivery fee</span>
          <Switch on={toggles.zoneDeliveryFees !== false} disabled={loading} onClick={() => setToggles((t) => ({ ...t, zoneDeliveryFees: t.zoneDeliveryFees === false }))} />
        </div>
        <span className="block text-[11px] text-zinc-500">A zone listed here uses its own fee for the 1st km and its own per extra km fee for orders from stores in that zone. Other zones use the defaults above.</span>
        <div className={toggles.zoneDeliveryFees === false ? 'opacity-50 space-y-3' : 'space-y-3'}>
          {zoneFees.map((z, i) => (
            <div key={z.zoneId} className="grid grid-cols-[1.2fr_1fr_1fr_auto] gap-2 items-center">
              <span className="text-sm font-medium text-black dark:text-zinc-100 truncate">{zoneName(z.zoneId)}</span>
              {['baseFee', 'perKmFee'].map((k) => (
                <input key={k} type="number" min="0" step="any" aria-label={k === 'baseFee' ? 'Fee for the 1st km' : 'Per extra km fee'} placeholder={k === 'baseFee' ? '1st km ₹' : 'Per extra km ₹'} className={input}
                  value={z[k]} onChange={(e) => setZoneFees((rows) => rows.map((row, idx) => (idx === i ? { ...row, [k]: e.target.value } : row)))} />
              ))}
              <button type="button" className="text-xs text-rose-600" onClick={() => setZoneFees((rows) => rows.filter((_, idx) => idx !== i))}>Remove</button>
            </div>
          ))}
          <div className="grid grid-cols-[1.2fr_1fr_1fr_auto] gap-2 items-center">
            <select className={input} aria-label="Zone" value={zoneDraft.zoneId} onChange={(e) => setZoneDraft((d) => ({ ...d, zoneId: e.target.value }))}>
              <option value="">-- Choose zone --</option>
              {freeZones.map((z) => <option key={z._id || z.id} value={z._id || z.id}>{z.name}</option>)}
            </select>
            <input type="number" min="0" step="any" placeholder="1st km ₹" aria-label="Fee for the 1st km" className={input} value={zoneDraft.baseFee} onChange={(e) => setZoneDraft((d) => ({ ...d, baseFee: e.target.value }))} />
            <input type="number" min="0" step="any" placeholder="Per extra km ₹" aria-label="Per extra km fee" className={input} value={zoneDraft.perKmFee} onChange={(e) => setZoneDraft((d) => ({ ...d, perKmFee: e.target.value }))} />
            <button type="button" className="text-xs font-semibold text-primary" onClick={addZoneFee}>+ Add zone</button>
          </div>
        </div>
      </div>

      <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 space-y-1">
        <label htmlFor="fee-riderSearchRadiusKm" className="text-xs font-semibold text-black dark:text-zinc-100">Rider search radius (km)</label>
        <input id="fee-riderSearchRadiusKm" type="number" min="1" max="200" step="any" placeholder="10" disabled={loading} className={input}
          value={riderRadius} onChange={(e) => setRiderRadius(e.target.value)} />
        <span className="block text-[11px] text-zinc-500">Delivery partners within this distance of a store get its new order offers and show in its rider lists (1 to 200 km). Empty uses 10 km.</span>
      </div>

      <button type="button" onClick={save} disabled={saving || loading}
        className="inline-flex items-center gap-2 h-10 px-5 rounded-lg bg-primary text-white text-sm font-semibold disabled:opacity-60">
        <Save size={16} /> {saving ? 'Saving…' : 'Save fees'}
      </button>
    </div>
  );
}
