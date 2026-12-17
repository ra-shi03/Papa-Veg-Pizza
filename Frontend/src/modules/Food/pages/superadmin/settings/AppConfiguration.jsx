import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { RefreshCw, Save, Users, ShoppingBag, CreditCard, Wallet, Ticket, Star, Bell, CalendarClock, Banknote, ShieldCheck, Wrench, UserPlus, Store, Bike } from 'lucide-react';
import { toast } from 'sonner';
import apiClient from '@/services/api/axios';
import { setCachedSettings } from '@food/utils/businessSettings';

// Every switch here is applied by the server. All feature switches live on this one page: customer and order features are
// saved to the app configuration (Backend/src/modules/food/settings), access switches and the cash limit to the business
// settings (PATCH /business-settings/toggles). Pickup, loyalty and referrals are not repeated: they live in Order Methods,
// Rewards Program and Referral Settings.
const FEATURE_TABS = {
  customer: {
    title: 'Customer Features', about: 'What customers can use in the app.',
    items: [
      { key: 'paymentOptionEnabled', label: 'Online Payment', icon: CreditCard, hint: 'Off: customers can only pay cash on delivery.' },
      { key: 'walletEnabled', label: 'Wallet', icon: Wallet, hint: 'Off: customers cannot pay with their wallet balance.' },
      { key: 'couponEnabled', label: 'Coupons', icon: Ticket, hint: 'Off: coupon codes are refused at checkout.' },
      { key: 'reviewsEnabled', label: 'Reviews & Ratings', icon: Star, hint: 'Off: customers cannot rate delivered orders.' },
      { key: 'pushNotificationsEnabled', label: 'Customer Push Notifications', icon: Bell, hint: 'Off: no push messages go to customers. Store and rider alerts are not affected.' },
    ],
  },
  order: {
    title: 'Order Features', about: 'How customers can place orders.',
    items: [
      { key: 'scheduledOrdersEnabled', label: 'Scheduled Orders', icon: CalendarClock, hint: 'Off: customers can only order for now.' },
      { key: 'codEnabled', label: 'Cash on Delivery', icon: Banknote, hint: 'Off: customers must pay online. Online payment and cash on delivery cannot both be off.' },
    ],
  },
};
// Access & limits: stored in the business settings, not the app configuration
const ACCESS_ITEMS = [
  { key: 'maintenanceMode', label: 'Maintenance Mode', icon: Wrench, hint: 'On: customers cannot place orders until you switch it off again.' },
  { key: 'customerRegistration', label: 'Customer Sign-up', icon: UserPlus, hint: 'Off: new customers cannot create an account (existing ones can still sign in).' },
  { key: 'storeRegistration', label: 'Store Registration', icon: Store, hint: 'Off: franchises cannot add new stores for approval.' },
  { key: 'deliveryRegistration', label: 'Delivery Partner Sign-up', icon: Bike, hint: 'Off: new riders cannot join.' },
];
const ACCESS_KEYS = [...ACCESS_ITEMS.map((i) => i.key), 'maxCodAmount'];
const FEATURE_KEYS = [...Object.values(FEATURE_TABS).flatMap((t) => t.items.map((i) => i.key)), ...ACCESS_KEYS];

const TABS = [
  { id: 'customer', label: 'Customer Features', icon: Users },
  { id: 'order', label: 'Order Features', icon: ShoppingBag },
  { id: 'access', label: 'Access & Limits', icon: ShieldCheck },
];

const inputClass = 'w-full border border-zinc-300 rounded-lg bg-white text-sm text-zinc-900';
const labelClass = 'block text-sm font-semibold text-slate-700 mb-1.5';
const secondaryButton = 'inline-flex items-center gap-1.5 px-4 py-2 border border-zinc-300 bg-white text-zinc-700 text-sm font-medium rounded-lg hover:bg-zinc-50 disabled:opacity-50';
const primaryButton = 'inline-flex items-center gap-1.5 px-4 py-2 bg-[var(--primary)] text-white text-sm font-medium rounded-lg hover:opacity-90 disabled:opacity-50';

const fmtDate = (value) => (value ? new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }) : '-');
const pick = (obj, keys) => Object.fromEntries(keys.map((k) => [k, obj[k]]));
const unwrap = (res) => res?.data?.data || res?.data;
const failure = (err, fallback) => err?.response?.data?.message || fallback;

function Switch({ checked, onChange, label }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={`relative h-6 w-11 shrink-0 rounded-full transition-colors ${checked ? 'bg-[var(--primary)]' : 'bg-zinc-300'}`}>
      <span className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow transition-transform ${checked ? 'translate-x-5' : ''}`} />
    </button>
  );
}

export default function AppConfiguration() {
  const [activeTab, setActiveTab] = useState('customer');
  const [saved, setSaved] = useState(null);     // what the server has
  const [draft, setDraft] = useState(null);     // what is on screen
  const [status, setStatus] = useState('loading');
  const [saving, setSaving] = useState(false);

  const load = useCallback(async (manual = false) => {
    setStatus((s) => (s === 'ready' ? s : 'loading'));
    try {
      const [appRes, bizRes] = await Promise.all([
        apiClient.get('/food/admin/app-config', { contextModule: 'admin' }),
        apiClient.get('/food/admin/business-settings', { contextModule: 'admin' }),
      ]);
      const biz = unwrap(bizRes) || {};
      const access = {
        maintenanceMode: Boolean(biz.maintenanceMode),
        customerRegistration: biz.customerRegistration !== false,
        storeRegistration: biz.storeRegistration !== false,
        deliveryRegistration: biz.deliveryRegistration !== false,
        maxCodAmount: Number(biz.maxCodAmount) || 0,
      };
      const data = { ...unwrap(appRes), ...access };
      setSaved(data); setDraft(data); setStatus('ready');
      if (manual) toast.success('Reloaded from the server.');
    } catch (err) {
      setStatus((s) => (s === 'ready' ? s : 'error'));
      toast.error(failure(err, 'Could not load the app configuration.'));
    }
  }, []);
  useEffect(() => { load(); }, [load]);

  const changedKeys = useMemo(() => (saved && draft ? FEATURE_KEYS.filter((k) => String(saved[k]) !== String(draft[k])) : []), [saved, draft]);
  const set = (key, value) => setDraft((prev) => ({ ...prev, [key]: value }));

  const save = async (keys, message) => {
    if (!keys.length) return;
    setSaving(true);
    try {
      const appKeys = keys.filter((k) => !ACCESS_KEYS.includes(k));
      const accessKeys = keys.filter((k) => ACCESS_KEYS.includes(k));
      let data = { ...saved };
      if (appKeys.length) data = { ...data, ...unwrap(await apiClient.put('/food/admin/app-config', pick(draft, appKeys), { contextModule: 'admin' })) };
      if (accessKeys.length) {
        const body = pick(draft, accessKeys);
        if ('maxCodAmount' in body) body.maxCodAmount = Number(body.maxCodAmount) || 0;
        const biz = unwrap(await apiClient.patch('/food/admin/business-settings/toggles', body, { contextModule: 'admin' }));
        data = { ...data, ...pick(biz, accessKeys) };
        setCachedSettings(biz); // the header maintenance switch and the cart read these
        window.dispatchEvent(new CustomEvent('businessSettingsUpdated'));
      }
      // keep unsaved edits in other tabs; take the server's values for what was just saved
      setSaved(data); setDraft((prev) => ({ ...data, ...pick(prev, changedKeys.filter((k) => !keys.includes(k))) }));
      toast.success(message);
    } catch (err) {
      toast.error(failure(err, 'Could not save.'));
    } finally {
      setSaving(false);
    }
  };

  const tabKeys = activeTab === 'access' ? ACCESS_KEYS : (FEATURE_TABS[activeTab]?.items || []).map((i) => i.key);
  const tabInfo = activeTab === 'access' ? { title: 'Access & Limits', about: 'Who can sign up, when ordering is paused, and the cash-on-delivery limit.', items: ACCESS_ITEMS } : FEATURE_TABS[activeTab];
  const tabChanged = changedKeys.filter((k) => tabKeys.includes(k));
  const ready = status === 'ready' && draft;

  const summary = ready ? [
    { label: 'Customer features on', value: `${FEATURE_TABS.customer.items.filter((i) => draft[i.key]).length} of ${FEATURE_TABS.customer.items.length}` },
    { label: 'Order features on', value: `${FEATURE_TABS.order.items.filter((i) => draft[i.key]).length} of ${FEATURE_TABS.order.items.length}` },
    { label: 'Maintenance mode', value: draft.maintenanceMode ? 'ON - ordering paused' : 'Off' },
  ] : [];

  return (
    <div className="p-3 md:p-4 pb-12 max-w-7xl mx-auto w-full min-h-screen space-y-4">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-zinc-200 pb-3">
        <div>
          <h1 className="text-xl font-bold text-black">App Configuration</h1>
          <p className="text-xs text-zinc-600 mt-0.5">
            Switch app features, sign-ups and limits on or off, all in one place.
            {saved?.updatedBy && <> Last saved by {saved.updatedBy}, {fmtDate(saved.updatedAt)}.</>}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => load(true)} title="Reload from the server" className={secondaryButton}><RefreshCw size={14} /></button>
          <button type="button" onClick={() => save(changedKeys, 'All changes saved.')} disabled={saving || !changedKeys.length} className={primaryButton}>
            <Save size={14} /> {saving ? 'Saving...' : `Save All${changedKeys.length ? ` (${changedKeys.length})` : ''}`}
          </button>
        </div>
      </div>

      {ready && (
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {summary.map(({ label, value }) => (
            <div key={label} className="bg-white border border-zinc-200 rounded-xl px-4 py-3 shadow-sm">
              <p className="text-xs font-semibold text-zinc-500">{label}</p>
              <p className="text-lg font-bold text-slate-900 mt-1 truncate">{value}</p>
            </div>
          ))}
        </div>
      )}

      <div className="bg-white border border-zinc-200 p-1 rounded-xl flex gap-1 overflow-x-auto shadow-sm">
        {TABS.map(({ id, label, icon: Icon }) => (
          <button key={id} type="button" onClick={() => setActiveTab(id)}
            className={`flex items-center gap-1.5 px-4 py-2 rounded-lg text-sm font-medium whitespace-nowrap ${activeTab === id ? 'bg-[var(--primary)] text-white' : 'text-zinc-700 hover:bg-zinc-50'}`}>
            <Icon size={15} /> {label}
          </button>
        ))}
      </div>

      <div className="bg-white border border-zinc-200 rounded-xl shadow-sm p-5 md:p-6 space-y-5">
        {!ready ? (
          <div className="py-10 text-center text-sm text-zinc-500">
            {status === 'loading' ? 'Loading...' : <>Could not load the configuration. <button type="button" onClick={() => load()} className="text-[var(--primary)] font-semibold underline">Try again</button></>}
          </div>
        ) : (
          <>
            <div className="border-b border-zinc-200 pb-3">
              <h2 className="text-base font-bold text-slate-900">{tabInfo.title}</h2>
              <p className="text-xs text-zinc-500 mt-0.5">{tabInfo.about}</p>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {tabInfo.items.map(({ key, label, icon: Icon, hint }) => (
                <div key={key} className="flex items-start justify-between gap-4 border border-zinc-200 rounded-xl p-4">
                  <div className="flex gap-3 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700"><Icon size={17} /></span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">{label}</p>
                      <p className="text-xs text-zinc-500 mt-0.5">{hint}</p>
                    </div>
                  </div>
                  <Switch checked={!!draft[key]} onChange={(v) => set(key, v)} label={label} />
                </div>
              ))}
              {activeTab === 'access' && (
                <div className="flex items-start justify-between gap-4 border border-zinc-200 rounded-xl p-4">
                  <div className="flex gap-3 min-w-0">
                    <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-zinc-100 text-zinc-700"><Banknote size={17} /></span>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900">Max Cash on Delivery Amount</p>
                      <p className="text-xs text-zinc-500 mt-0.5">{draft.codEnabled ? 'Orders above this amount must be paid online. 0 means no limit.' : 'Cash on Delivery is off (Order Features), so this limit is not used.'}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <span className="text-sm font-semibold text-slate-700">{'\u20B9'}</span>
                    <input type="number" min="0" value={draft.maxCodAmount} disabled={!draft.codEnabled} aria-label="Max cash on delivery amount"
                      onChange={(e) => set('maxCodAmount', e.target.value)} className={`${inputClass} w-24 px-3 py-1.5 disabled:opacity-50`} />
                  </div>
                </div>
              )}
            </div>
          </>
        )}

        {ready && (
          <div className="pt-4 border-t border-zinc-200 flex justify-end">
            <button type="button" onClick={() => save(tabChanged, `${tabInfo.title} saved.`)} disabled={saving || !tabChanged.length} className={primaryButton}>
              <Save size={14} /> Save {tabInfo.title}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
