import React, { useState, useEffect, useMemo } from 'react';
import { Edit, Eye, Trash2, CheckCircle2, AlertCircle, Ban } from 'lucide-react';
import { adminClient } from '../../../../../services/api/axios';

// ==========================================
// 1. DATA MODELS & DATASETS (MongoDB )
// ==========================================

export const regionOptions = [];
export const zoneOptions = [];
export const territoryOptions = [];
export const franchiseOptions = [];
export const storeOptions = [];
export const categoryOptions = [];
export const productOptions = [];
export const customerOptions = [];
// Helper to calculate usage statistics
export const getAggregateStats = couponsList => {
  const coupons = couponsList || [];
  const activeCount = coupons.filter(c => (c.status === 'active' || c.isActive) && new Date(c.endDate) > new Date()).length;
  const expiredCount = coupons.filter(c => c.status === 'expired' || new Date(c.endDate) <= new Date()).length;
  const disabledCount = coupons.filter(c => c.status === 'disabled' || c.isActive === false).length;
  const totalUsages = coupons.reduce((sum, c) => sum + (c.redemptions || 0), 0);
  const totalDiscountGiven = coupons.reduce((sum, c) => sum + (c.discountGiven || 0), 0);
  const totalRevenueGenerated = coupons.reduce((sum, c) => sum + (c.revenueGenerated || 0), 0);
  const averageDiscount = totalUsages > 0 ? Math.round(totalDiscountGiven / totalUsages) : 0;
  return {
    activeCoupons: activeCount,
    expiredCoupons: expiredCount,
    totalRedemptions: totalUsages,
    revenueGenerated: totalRevenueGenerated,
    averageDiscount: averageDiscount,
    disabledCoupons: disabledCount
  };
};
const SORT_VALUE = {
  code: (c) => String(c.code || '').toLowerCase(),
  title: (c) => String(c.title || '').toLowerCase(),
  couponType: (c) => String(c.couponType || ''),
  value: (c) => Number(c.value) || 0,
  usageCount: (c) => c.usageCount,
  revenueGenerated: (c) => c.revenueGenerated,
  endDate: (c) => new Date(c.endDate).getTime(),
  status: (c) => c.status,
  createdAt: (c) => new Date(c.createdAt || 0).getTime(),
};

/** What the screen's search box and filters ask for. The dates keep coupons that are valid at some time in that period. */
const matches = (c, f) => {
  const q = String(f.search || '').trim().toLowerCase();
  if (q && ![c.code, c.title, c.description].some((v) => String(v || '').toLowerCase().includes(q))) return false;
  if (f.type && f.type !== 'All' && c.couponType !== f.type) return false;
  if (f.status && f.status !== 'All' && c.status !== String(f.status).toLowerCase()) return false;
  if (f.startDate && new Date(c.endDate) < new Date(`${f.startDate}T00:00:00`)) return false;
  if (f.endDate && c.startDate && new Date(c.startDate) > new Date(`${f.endDate}T23:59:59`)) return false;
  return !f.userType || f.userType === 'Any' || (c.userType || 'all') === f.userType;
};

export const api = {
  /** `data` is the page to show, `all` every coupon (for the number cards). Errors are thrown, never hidden. */
  getCoupons: async (filters = {}, sorting = {}, { page = 1, limit = 10 } = {}) => {
    const res = await adminClient.get('/settings/coupons');
    const now = new Date();
    const all = (res.data?.data || []).map((c) => ({
      ...c,
      usageCount: c.usageCount || 0,
      revenueGenerated: c.revenueGenerated || 0,
      status: !c.isActive ? 'disabled' : new Date(c.endDate) < now ? 'expired' : 'active',
    }));
    const value = SORT_VALUE[sorting.field] || SORT_VALUE.createdAt;
    const dir = sorting.direction === 'asc' ? 1 : -1;
    const found = all.filter((c) => matches(c, filters)).sort((a, b) => (value(a) < value(b) ? -dir : value(a) > value(b) ? dir : 0));
    return {
      data: found.slice((page - 1) * limit, page * limit),
      all,
      totalCount: found.length,
      totalPages: Math.max(1, Math.ceil(found.length / limit)),
    };
  },
  /** `days`: 7, 30 or 90; empty = all time */
  getCouponAnalytics: async (days) => {
    const res = await adminClient.get('/settings/coupons/analytics', { params: days ? { days } : {} });
    return res.data?.data;
  },
  getCouponUsages: async (id, params) => {
    const res = await adminClient.get(`/settings/coupons/${id}/usages`, { params });
    return res.data?.data;
  },
  getCouponById: async id => {
    const res = await adminClient.get(`/settings/coupons/${id}`);
    return res.data.data;
  },
  createCoupon: async payload => {
    const res = await adminClient.post('/settings/coupons', payload);
    return res.data.data;
  },
  updateCoupon: async (id, payload) => {
    const res = await adminClient.put(`/settings/coupons/${id}`, payload);
    return res.data.data;
  },
  deleteCoupon: async id => {
    await adminClient.delete(`/settings/coupons/${id}`);
    return true;
  },
  toggleCouponStatus: async (id, isActive) => {
    const res = await adminClient.put(`/settings/coupons/${id}`, {
      isActive
    });
    return res.data.data;
  }
};

// Removed ledger logic

// ==========================================
// ==========================================
// 3. DEBOUNCE HOOK & COMPATIBILITY VIEWS
// ==========================================

export const useDebounce = (value, delay) => {
  const [debouncedValue, setDebouncedValue] = useState(value);
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedValue(value);
    }, delay);
    return () => clearTimeout(handler);
  }, [value, delay]);
  return debouncedValue;
};

// Card View List component for backward-compatibility & alternate view toggles
export const CouponList = ({
  filters,
  coupons = [],
  onEdit,
  onView,
  onClone,
  onDisable,
  onDelete
}) => {
  return <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
      {coupons.map(coupon => <div key={coupon._id} className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 flex flex-col gap-3.5 hover:shadow-md transition-shadow relative overflow-hidden group">
          {/* Status strip */}
          <div className={`absolute top-0 left-0 w-1.5 h-full ${coupon.status === 'active' ? 'bg-emerald-500' : coupon.status === 'disabled' ? 'bg-zinc-400' : 'bg-rose-500'}`}></div>
          
          <div className="flex items-start justify-between pl-1">
            <div>
              <div className="flex items-center gap-1.5">
                <span className="px-2 py-0.5 rounded text-[10px] font-extrabold tracking-wide border bg-zinc-550/10 text-zinc-850 dark:text-zinc-300 dark:bg-zinc-800 border-zinc-350 dark:border-zinc-700 uppercase">
                  {coupon.code}
                </span>
                <span className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase ${coupon.status === 'active' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-400' : coupon.status === 'disabled' ? 'bg-zinc-150 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-400' : 'bg-rose-100 text-rose-800 dark:bg-rose-900/30 dark:text-rose-455'}`}>
                  {coupon.status}
                </span>
              </div>
              <h3 className="text-xs font-black mt-2 text-black dark:text-white leading-tight">{coupon.title}</h3>
              <p className="text-[10px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">{coupon.description}</p>
            </div>
            
            <div className="flex items-center gap-0.5 shrink-0 opacity-80 group-hover:opacity-100">
              <button onClick={() => onView && onView(coupon)} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded text-zinc-500 hover:text-black dark:hover:text-white transition-colors cursor-pointer" title="View Details">
                <Eye size={13} />
              </button>
              <button onClick={() => onEdit && onEdit(coupon)} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-800 rounded text-zinc-500 hover:text-black dark:hover:text-white transition-colors cursor-pointer" title="Edit Coupon">
                <Edit size={13} />
              </button>
              <button onClick={() => onDelete && onDelete(coupon)} className="p-1 hover:bg-zinc-100 dark:hover:bg-zinc-855 rounded text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-950/20 transition-colors cursor-pointer" title="Delete Coupon">
                <Trash2 size={13} />
              </button>
            </div>
          </div>
          
          <div className="grid grid-cols-2 gap-3 border-t border-zinc-150 dark:border-zinc-800 pt-3 mt-1 pl-1">
            <div>
              <p className="text-[8.5px] text-zinc-450 dark:text-zinc-550 uppercase font-black tracking-widest">Redemptions</p>
              <div className="flex items-center gap-2 mt-1">
                <div className="flex-1 bg-zinc-100 dark:bg-zinc-800 rounded-full h-1 overflow-hidden">
                  <div className={`${coupon.status === 'active' ? 'bg-emerald-500' : 'bg-zinc-400'} h-full transition-all`} style={{
                width: `${Math.min(100, (coupon.usageCount || 0) / coupon.usageLimit * 100)}%`
              }}></div>
                </div>
                <span className="text-[9.5px] font-bold text-zinc-700 dark:text-zinc-400 font-mono">
                  {coupon.usageCount}/{coupon.usageLimit}
                </span>
              </div>
            </div>
            <div>
              <p className="text-[8.5px] text-zinc-450 dark:text-zinc-555 uppercase font-black tracking-widest">Type / Value</p>
              <p className="text-[10px] font-extrabold mt-1 text-zinc-800 dark:text-zinc-350">
                {coupon.couponType === 'Percentage' ? `${coupon.value}% Discount` : coupon.couponType === 'Flat Amount' ? `₹${coupon.value} Off` : coupon.couponType === 'Buy One Get One' ? 'BOGO Offer' : 'Free Product'}
              </p>
            </div>
          </div>

          <div className="flex justify-between items-center text-[9px] text-zinc-450 dark:text-zinc-500 pl-1">
            <span>By: {coupon.createdBy.split(' ')[0]}</span>
            <span className="font-mono">Expires: {new Date(coupon.endDate).toLocaleDateString('en-IN', {
            month: 'short',
            day: 'numeric'
          })}</span>
          </div>
        </div>)}
      
      {coupons.length === 0 && <div className="col-span-full py-12 text-center text-zinc-400 border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl text-xs font-semibold">
            <Ban size={28} className="mx-auto text-zinc-300 mb-2" />
            No coupons match your filters.
         </div>}
    </div>;
};
