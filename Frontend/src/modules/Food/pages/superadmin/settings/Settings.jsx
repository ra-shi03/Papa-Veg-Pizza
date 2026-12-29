import React, { useEffect, useState } from 'react';
import { RefreshCw, Save, Download, Clock, MapPin, FileText, Globe, Trash2, Laptop, ShoppingBag, Coins, Receipt, RotateCcw, ChevronDown } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@food/components/ui/popover';
import { toast } from 'sonner';
import { adminAPI } from '@/services/api';
import { resetCurrencyCache } from '@food/utils/useCurrency';
import { refreshPanelLocale } from '@food/utils/panelLocale';
import PrintInvoiceModal from '../orderManagement/components/PrintInvoiceModal';

// Same defaults as the server (businessSettings model, `platform`)
const DEFAULTS = {
  currency: 'INR', currencySymbol: '₹', language: 'English (IN)', timezone: 'Asia/Kolkata', dateFormat: 'DD/MM/YYYY', numberFormat: 'IN',
  minimumOrderAmount: 0, maxDeliveryRadiusKm: 0, refundWindowHours: 0,
  invoicePrefix: 'PVP-', invoiceNumberFormat: 'YEAR-SEQ', invoiceFooter: 'Thank you for choosing Papa Veg Pizza! Visit again.', invoiceTerms: '',
};

const select = (key, label, options, hint = '') => ({ key, label, type: 'select', options, hint });
const number = (key, label, suffix, hint) => ({ key, label, type: 'number', suffix, hint });
const text = (key, label, extra = {}) => ({ key, label, type: 'text', ...extra });

const TABS = [
  {
    id: 'localization', label: 'Localization', icon: Globe, title: 'Localization',
    about: 'How the super admin, franchise and store panels show money, dates and text. The customer and rider apps are not changed.',
    fields: [
      select('currency', 'Currency', [['INR', 'INR - Indian Rupee']], 'Orders and payments are in Indian Rupees only.'),
      select('currencySymbol', 'Currency Symbol', [['₹', '₹'], ['Rs.', 'Rs.'], ['INR', 'INR']]),
      select('language', 'Language', [['English (IN)', 'English (IN)'], ['Hindi', 'Hindi (India)'], ['English (US)', 'English (US)']], 'Hindi changes the menus, buttons, headings and statuses. Names and typed text stay as written.'),
      select('timezone', 'Timezone', [['Asia/Kolkata', 'Asia/Kolkata (IST)'], ['UTC', 'UTC (Universal Coordinated Time)']], 'For the times on screen. Reports and business days always follow India time.'),
      select('dateFormat', 'Date Format', [['DD/MM/YYYY', 'DD/MM/YYYY'], ['YYYY-MM-DD', 'YYYY-MM-DD']]),
      select('numberFormat', 'Number Format', [['IN', 'Indian (1,00,000)'], ['US', 'US (100,000)']]),
    ],
  },
  {
    id: 'orders', label: 'Order Settings', icon: Clock, title: 'Order & Delivery',
    about: 'Rules applied to every new order. Enter 0 for no limit.',
    fields: [
      number('minimumOrderAmount', 'Minimum Order Amount', '₹', 'Orders with a smaller item total are refused.'),
      number('maxDeliveryRadiusKm', 'Maximum Delivery Radius', 'km', 'Home deliveries farther than this from the store are refused.'),
      number('refundWindowHours', 'Refund Request Window', 'hours', 'How long a customer can ask for a refund.'),
    ],
    note: 'Order methods (and which stores offer each) are set in User App > Home Page > Order Methods.',
  },
  {
    id: 'invoices', label: 'Invoice Settings', icon: FileText, title: 'Invoices',
    about: 'Printed on the invoices in the admin panels. Business name, GSTIN and FSSAI come from Business Setup.',
    fields: [
      text('invoicePrefix', 'Invoice Prefix', { hint: 'Example: PVP-IND-', max: 20 }),
      select('invoiceNumberFormat', 'Invoice Number Format', [['YEAR-SEQ', 'Prefix + Year + Order number'], ['SIMPLE-SEQ', 'Prefix + Order number']], ''),
      text('invoiceFooter', 'Footer Message', { wide: true, max: 200 }),
      { key: 'invoiceTerms', label: 'Terms & Conditions', type: 'textarea', wide: true, max: 1000 },
    ],
  },
  { id: 'train', label: 'Train Delivery', icon: MapPin, title: 'Train Delivery', about: 'Which store serves each station. With no store here, train delivery is refused.' },
];

const NUMBER_KEYS = TABS.flatMap((t) => t.fields || []).filter((f) => f.type === 'number').map((f) => f.key);

const OPTIONS = Object.fromEntries(TABS.flatMap((t) => t.fields || []).filter((f) => f.options).map((f) => [f.key, f.options.map(([value]) => value)]));

// A choice that is no longer offered (an older version had other currencies) reads as the default
const fromServer = (saved = {}) => Object.fromEntries(Object.entries(DEFAULTS).map(([key, fallback]) => [key, saved[key] === undefined || (OPTIONS[key] && !OPTIONS[key].includes(saved[key])) ? fallback : saved[key]]));

const fromTrainDelivery = (saved = {}) => ({
  defaultAllStores: !!saved.defaultAllStores,
  // Records saved before several stores could be chosen only have defaultStoreId
  defaultStoreIds: (saved.defaultStoreIds?.length ? saved.defaultStoreIds : [saved.defaultStoreId].filter(Boolean)).map(String),
  stations: (saved.stations || []).map((s) => ({ name: s.name || '', code: s.code || '', storeId: s.storeId ? String(s.storeId) : '' })),
});

const errorText = (err, fallback) => err?.response?.data?.error || err?.response?.data?.message || fallback;

const inputClass = 'w-full border border-zinc-300 rounded-lg bg-white text-sm text-zinc-900';
const labelClass = 'block text-sm font-semibold text-slate-700 mb-1.5';
const secondaryButton = 'inline-flex items-center gap-1.5 px-4 py-2 border border-zinc-300 bg-white text-zinc-700 text-sm font-medium rounded-lg hover:bg-zinc-50 disabled:opacity-50';
const primaryButton = 'inline-flex items-center gap-1.5 px-4 py-2 bg-[var(--primary)] text-white text-sm font-medium rounded-lg hover:opacity-90 disabled:opacity-50';

const SAMPLE_ORDER = {
  orderNumber: 'FOD-000123', createdAt: new Date().toISOString(), store: { name: 'Sample Store' }, franchise: { name: 'Sample Franchise' },
  customer: { name: 'Sample Customer', phone: '9800000000', address: 'Sample address' },
  items: [{ _id: '1', productName: 'Margherita', variant: 'Regular', quantity: 2, unitPrice: 200, subtotal: 400 }],
  subtotal: 400, taxAmount: 20, discountAmount: 0, deliveryFee: 40, grandTotal: 460, paymentStatus: 'Paid', paymentMethod: 'online',
};

export default function Settings() {
  const [activeTab, setActiveTab] = useState('localization');
  const [values, setValues] = useState(() => fromServer());
  const [saved, setSaved] = useState(() => fromServer());
  const [meta, setMeta] = useState({});
  const [status, setStatus] = useState('loading'); // loading | ready | error
  const [saving, setSaving] = useState(false);
  const [trainDelivery, setTrainDelivery] = useState(() => fromTrainDelivery());
  const [stores, setStores] = useState([]);
  const [previewOpen, setPreviewOpen] = useState(false);

  const load = async () => {
    setStatus('loading');
    try {
      const res = await adminAPI.getBusinessSettings();
      const data = res?.data?.data || {};
      const next = fromServer(data.platform);
      setValues(next);
      setSaved(next);
      setMeta({ updatedAt: data.updatedAt, updatedBy: data.updatedByName });
      setTrainDelivery(fromTrainDelivery(data.trainDelivery));
      setStatus('ready');
    } catch (err) {
      // Nothing can be saved until the real values are on screen, or the defaults would overwrite them
      setStatus('error');
      toast.error(errorText(err, 'Could not load the settings.'));
    }
  };

  useEffect(() => {
    load();
    adminAPI.getStores().then((res) => setStores(res?.data?.data?.stores || [])).catch(() => {});
  }, []);

  const tab = TABS.find((t) => t.id === activeTab);
  const set = (key, value) => setValues((prev) => ({ ...prev, [key]: value }));
  const changed = Object.keys(DEFAULTS).filter((key) => String(values[key]) !== String(saved[key]));
  const changedHere = (tab.fields || []).map((f) => f.key).filter((key) => changed.includes(key));

  const save = async (keys, message) => {
    const platform = Object.fromEntries(keys.map((key) => [key, NUMBER_KEYS.includes(key) ? Number(values[key] || 0) : values[key]]));
    setSaving(true);
    try {
      const res = await adminAPI.updateBusinessSettings({ platform });
      const data = res?.data?.data || {};
      const next = fromServer(data.platform);
      const merged = Object.fromEntries(keys.map((key) => [key, next[key]]));
      setValues((prev) => ({ ...prev, ...merged }));
      setSaved((prev) => ({ ...prev, ...merged }));
      setMeta({ updatedAt: data.updatedAt, updatedBy: data.updatedByName });
      resetCurrencyCache(); // reports pick up the new currency
      refreshPanelLocale(data.platform);
      toast.success(message);
    } catch (err) {
      toast.error(errorText(err, 'Could not save the settings.'));
    } finally {
      setSaving(false);
    }
  };

  const reset = () => setValues((prev) => ({ ...prev, ...Object.fromEntries(changedHere.map((key) => [key, saved[key]])) }));

  const updateStation = (idx, change) => setTrainDelivery((prev) => ({
    ...prev,
    stations: prev.stations.map((station, i) => (i === idx ? { ...station, ...change } : station)),
  }));

  const toggleDefaultStore = (id) => setTrainDelivery((prev) => ({
    ...prev,
    defaultAllStores: false,
    defaultStoreIds: prev.defaultStoreIds.includes(id) ? prev.defaultStoreIds.filter((x) => x !== id) : [...prev.defaultStoreIds, id],
  }));

  const defaultStoresText = trainDelivery.defaultAllStores
    ? 'All stores'
    : trainDelivery.defaultStoreIds.map((id) => stores.find((s) => s._id === id)?.storeName || 'Unavailable store').join(', ') || 'None';

  const saveTrainDelivery = async () => {
    setSaving(true);
    try {
      const res = await adminAPI.updateBusinessSettings({ trainDelivery });
      const data = res?.data?.data || {};
      setTrainDelivery(fromTrainDelivery(data.trainDelivery));
      setMeta({ updatedAt: data.updatedAt, updatedBy: data.updatedByName });
      toast.success('Train delivery saved.');
      // A store that is closed right now is saved, with a warning for each
      (data.warnings || []).forEach((warning) => toast.warning(warning));
    } catch (err) {
      toast.error(errorText(err, 'Could not save train delivery.'));
    } finally {
      setSaving(false);
    }
  };

  const exportJson = () => {
    const link = document.createElement('a');
    link.href = `data:text/json;charset=utf-8,${encodeURIComponent(JSON.stringify({ ...saved, trainDelivery }, null, 2))}`;
    link.download = `system_settings_${Date.now()}.json`;
    link.click();
  };

  const limit = (value, unit) => (Number(value) ? `${value}${unit}` : 'No limit');
  const summary = [
    { label: 'Minimum Order', value: Number(saved.minimumOrderAmount) ? `₹${saved.minimumOrderAmount}` : 'No limit', icon: ShoppingBag, tone: 'bg-amber-50 text-amber-600' },
    { label: 'Delivery Radius', value: limit(saved.maxDeliveryRadiusKm, ' km'), icon: MapPin, tone: 'bg-blue-50 text-blue-600' },
    { label: 'Refund Window', value: limit(saved.refundWindowHours, ' hours'), icon: RotateCcw, tone: 'bg-rose-50 text-rose-600' },
    { label: 'Currency', value: `${saved.currencySymbol} ${saved.currency}`, icon: Coins, tone: 'bg-emerald-50 text-emerald-600' },
    { label: 'Invoice Prefix', value: saved.invoicePrefix || '—', icon: Receipt, tone: 'bg-slate-100 text-slate-600' },
  ];

  const renderField = (field) => {
    const id = `setting-${field.key}`;
    const value = values[field.key];
    return (
      <div key={field.key} className={field.wide ? 'md:col-span-2 xl:col-span-3' : ''}>
        <label htmlFor={id} className={labelClass}>{field.label}</label>
        {field.type === 'select' && (
          <select id={id} value={value} onChange={(e) => set(field.key, e.target.value)} className={inputClass}>
            {field.options.map(([option, label]) => <option key={option} value={option}>{label}</option>)}
          </select>
        )}
        {field.type === 'text' && <input id={id} type="text" maxLength={field.max} value={value} onChange={(e) => set(field.key, e.target.value)} className={inputClass} />}
        {field.type === 'textarea' && <textarea id={id} rows={3} maxLength={field.max} value={value} onChange={(e) => set(field.key, e.target.value)} className={`${inputClass} resize-y`} />}
        {field.type === 'number' && (
          <div className="relative">
            <input id={id} type="number" min="0" value={value} onChange={(e) => set(field.key, e.target.value)} className={`${inputClass} pr-16`} />
            <span className="pointer-events-none absolute inset-y-0 right-4 flex items-center text-xs font-semibold text-zinc-500">{field.suffix}</span>
          </div>
        )}
        {field.hint && <p className="text-xs text-zinc-500 mt-1">{field.hint}</p>}
      </div>
    );
  };

  return (
    <div className="p-3 md:p-4 pb-12 max-w-7xl mx-auto w-full min-h-screen space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-zinc-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-black">Settings</h1>
          <p className="text-xs text-zinc-600 mt-0.5">
            Platform-wide localization, order rules, invoices and train delivery.
            {meta.updatedAt && ` Last saved ${new Date(meta.updatedAt).toLocaleString('en-IN')}${meta.updatedBy ? ` by ${meta.updatedBy}` : ''}.`}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={load} title="Reload saved settings" className={secondaryButton}><RefreshCw size={14} /></button>
          <button type="button" onClick={exportJson} disabled={status !== 'ready'} className={secondaryButton}><Download size={14} /> Export JSON</button>
          <button type="button" onClick={() => save(changed, 'All settings saved.')} disabled={saving || !changed.length} className={primaryButton}>
            <Save size={14} /> {saving ? 'Saving...' : 'Save All Changes'}
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
        {summary.map(({ label, value, icon: Icon, tone }) => (
          <div key={label} className="flex items-center justify-between gap-3 bg-white border border-zinc-200 rounded-xl px-4 py-3 shadow-sm">
            <div className="min-w-0">
              <p className="text-xs font-semibold text-zinc-500">{label}</p>
              <p className="text-lg font-bold text-slate-900 mt-1 truncate">{value}</p>
            </div>
            <span className={`hidden sm:flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${tone}`}><Icon size={18} /></span>
          </div>
        ))}
      </div>

      <div className="bg-white border border-zinc-200 p-1 rounded-xl flex gap-1 overflow-x-auto shadow-sm">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap ${activeTab === id ? 'bg-[var(--primary)] text-white' : 'text-zinc-700 hover:bg-zinc-50'}`}
          >
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-5 md:p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-3 border-b border-zinc-200 pb-3">
          <div>
            <h2 className="text-base font-bold text-slate-900">{tab.title}</h2>
            <p className="text-xs text-zinc-500 mt-0.5">{tab.about}</p>
          </div>
          {activeTab === 'train' && (
            <button type="button" onClick={() => setTrainDelivery((prev) => ({ ...prev, stations: [...prev.stations, { name: '', code: '', storeId: '' }] }))} className={secondaryButton}>
              Add Station
            </button>
          )}
        </div>

        {status !== 'ready' ? (
          <div className="py-10 text-center text-sm text-zinc-500">
            {status === 'loading' ? 'Loading settings...' : <>Could not load the settings. <button type="button" onClick={load} className="text-[var(--primary)] font-semibold underline">Try again</button></>}
          </div>
        ) : activeTab === 'train' ? (
          <>
            <div className="max-w-md">
              <label htmlFor="train-default" className={labelClass}>Default Train Stores (stations not listed)</label>
              <Popover>
                <PopoverTrigger asChild>
                  <button id="train-default" type="button" className={`${inputClass} flex items-center justify-between gap-2 px-4 py-2.5 text-left`}>
                    <span className="truncate">{defaultStoresText}</span>
                    <ChevronDown size={16} className="shrink-0" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="start" className="w-[var(--radix-popover-trigger-width)] max-h-72 overflow-y-auto p-1.5 bg-white border border-zinc-200 rounded-lg shadow-lg">
                  <label className="flex items-center gap-2.5 px-3 py-2 rounded-md text-sm font-semibold text-zinc-900 hover:bg-zinc-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={trainDelivery.defaultAllStores}
                      onChange={(e) => setTrainDelivery((prev) => ({ ...prev, defaultAllStores: e.target.checked, defaultStoreIds: [] }))}
                      className="h-4 w-4 accent-[var(--primary)]"
                    />
                    All stores
                  </label>
                  {stores.map((store) => (
                    <label key={store._id} className="flex items-center gap-2.5 px-3 py-2 rounded-md text-sm text-zinc-800 hover:bg-zinc-50 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={trainDelivery.defaultAllStores || trainDelivery.defaultStoreIds.includes(store._id)}
                        disabled={trainDelivery.defaultAllStores}
                        onChange={() => toggleDefaultStore(store._id)}
                        className="h-4 w-4 accent-[var(--primary)]"
                      />
                      {store.storeName}
                    </label>
                  ))}
                </PopoverContent>
              </Popover>
              <p className="text-xs text-zinc-500 mt-1">An order goes to the first chosen store that offers train delivery and is open.</p>
            </div>

            {trainDelivery.stations.map((station, idx) => (
              <div key={idx} className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
                <div className="md:col-span-4">
                  <label className={labelClass}>Station Name</label>
                  <input type="text" value={station.name} onChange={(e) => updateStation(idx, { name: e.target.value })} className={inputClass} />
                </div>
                <div className="md:col-span-2">
                  <label className={labelClass}>Code</label>
                  <input type="text" value={station.code} onChange={(e) => updateStation(idx, { code: e.target.value.toUpperCase() })} className={inputClass} />
                </div>
                <div className="md:col-span-5">
                  <label className={labelClass}>Store</label>
                  <select value={station.storeId} onChange={(e) => updateStation(idx, { storeId: e.target.value })} className={inputClass}>
                    <option value="">Choose a store</option>
                    {stores.map((store) => <option key={store._id} value={store._id}>{store.storeName}</option>)}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={() => setTrainDelivery((prev) => ({ ...prev, stations: prev.stations.filter((_, i) => i !== idx) }))}
                  aria-label="Remove station"
                  className="md:col-span-1 py-3 flex items-center justify-center text-red-600 hover:bg-red-50 rounded-lg"
                >
                  <Trash2 size={15} />
                </button>
              </div>
            ))}

            <div className="pt-4 flex justify-end border-t border-zinc-200">
              <button type="button" onClick={saveTrainDelivery} disabled={saving} className={primaryButton}>Save Train Delivery</button>
            </div>
          </>
        ) : (
          <>
            <div className={`grid grid-cols-1 md:grid-cols-2 gap-x-5 gap-y-4 ${activeTab === 'localization' ? 'xl:grid-cols-3' : ''}`}>
              {tab.fields.map(renderField)}
            </div>
            {tab.note && <p className="text-xs text-zinc-500">{tab.note}</p>}
            <div className="pt-4 border-t border-zinc-200 flex flex-wrap justify-between gap-2">
              <div>
                {activeTab === 'invoices' && (
                  <button type="button" onClick={() => setPreviewOpen(true)} className={secondaryButton}><Laptop size={14} /> Preview Invoice</button>
                )}
              </div>
              <div className="flex gap-2">
                <button type="button" onClick={reset} disabled={!changedHere.length} className={secondaryButton}>Reset</button>
                <button type="button" onClick={() => save(changedHere, `${tab.label} saved.`)} disabled={saving || !changedHere.length} className={primaryButton}>
                  Save {tab.label}
                </button>
              </div>
            </div>
          </>
        )}
      </div>

      <PrintInvoiceModal
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        order={SAMPLE_ORDER}
        invoiceOverride={{ prefix: values.invoicePrefix, numberFormat: values.invoiceNumberFormat, footer: values.invoiceFooter, terms: values.invoiceTerms }}
      />
    </div>
  );
}
