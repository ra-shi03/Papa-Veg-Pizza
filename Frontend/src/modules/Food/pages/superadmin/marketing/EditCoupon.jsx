import React, { useState, useEffect, useMemo } from 'react';
import { 
  X, Info, Tag, Percent, DollarSign, Gift, Layers, Check,
  ChevronLeft, ChevronRight, AlertCircle, Calendar, MapPin, 
  Users, CheckSquare, Search, ShoppingBag, Globe, RefreshCw
} from 'lucide-react';
import { 
  api 
} from './CouponsData';
import { toast } from 'sonner';

export default function EditCoupon({ isOpen, onClose, coupon, onSuccess }) {
  const [activeTab, setActiveTab] = useState(1);
  const [loading, setLoading] = useState(false);

  const [dbProducts, setDbProducts] = useState([]);
  const [dbCategories, setDbCategories] = useState([]);
  const [dbRegions, setDbRegions] = useState([]);
  const [dbZones, setDbZones] = useState([]);
  const [dbTerritories, setDbTerritories] = useState([]);
  const [dbFranchises, setDbFranchises] = useState([]);
  const [dbStores, setDbStores] = useState([]);

  useEffect(() => {
    const fetchDropdownData = async () => {
      try {
        const { adminClient } = await import('../../../../../services/api/axios');
        const results = await Promise.allSettled([
          adminClient.get('/food/admin/products'),
          adminClient.get('/food/admin/category-products'),
          adminClient.get('/food/admin/regions'),
          adminClient.get('/food/admin/zones'),
          adminClient.get('/food/admin/territories'),
          adminClient.get('/food/admin/franchises'),
          adminClient.get('/food/admin/stores')
        ]);
        
        
        const extractArr = (res, name) => {
          let arr = [];
          const d = res?.data?.data || res?.data;
          if (Array.isArray(d)) {
            arr = d;
          } else if (d && typeof d === 'object') {
            const found = Object.values(d).find(Array.isArray);
            if (found) arr = found;
          }
          if (arr.length === 0 && Array.isArray(res?.data)) arr = res.data;
          
          return arr.map((item, idx) => {
            if (typeof item === 'string') return { id: item, name: item };
            return {
              ...item,
              id: String(item._id || item.id || item.uid || item.categoryId || item.productId || `${name}-${idx}`),
              name: item.name || item.storeName || item.label || item.title || item.id || `${name}-${idx}`
            };
          });
        };

        const prodRes = results[0].status === 'fulfilled' ? results[0].value : null;
        const catRes = results[1].status === 'fulfilled' ? results[1].value : null;
        const regRes = results[2].status === 'fulfilled' ? results[2].value : null;
        const zoneRes = results[3].status === 'fulfilled' ? results[3].value : null;
        const terrRes = results[4].status === 'fulfilled' ? results[4].value : null;
        const franRes = results[5].status === 'fulfilled' ? results[5].value : null;
        const storeRes = results[6].status === 'fulfilled' ? results[6].value : null;

        setDbProducts(extractArr(prodRes, 'prod'));
        setDbCategories(extractArr(catRes, 'cat'));
        setDbRegions(extractArr(regRes, 'reg'));
        setDbZones(extractArr(zoneRes, 'zone'));
        setDbTerritories(extractArr(terrRes, 'ter'));
        setDbFranchises(extractArr(franRes, 'fran'));
        
        let storesList = extractArr(storeRes, 'store');
        if (storesList.length === 0) {
          try {
            const fallbackStores = await adminClient.get('/stores');
            storesList = extractArr(fallbackStores, 'store');
          } catch (_) {}
        }
        setDbStores(storesList);
      } catch (err) {
        console.error("Failed to load some dropdown data:", err);
      }
    };
    if (isOpen) {
      fetchDropdownData();
    }
  }, [isOpen]);

  const [showExitWarning, setShowExitWarning] = useState(false);

  // Form States - Conforms directly to MongoDB schema
  const [code, setCode] = useState('');
  const [title, setTitle] = useState('');
  const [showOnHome, setShowOnHome] = useState(false);
  const [description, setDescription] = useState('');
  const [couponType, setCouponType] = useState('Percentage'); 
  const [value, setValue] = useState(0);
  
  // Conditions Tab
  const [minimumOrderAmount, setMinimumOrderAmount] = useState(0);
  const [maximumDiscount, setMaximumDiscount] = useState(0);
  const [usageLimit, setUsageLimit] = useState(1000);
  const [usagePerCustomer, setUsagePerCustomer] = useState(1);

  // Applicability Tab
  const [applicableOn, setApplicableOn] = useState('All'); 
  const [productIds, setProductIds] = useState([]);
  const [categoryIds, setCategoryIds] = useState([]);

  // Region Assignment Tab (Dependent)
  const [regionIds, setRegionIds] = useState([]);
  const [zoneIds, setZoneIds] = useState([]);
  const [territoryIds, setTerritoryIds] = useState([]);
  const [franchiseIds, setFranchiseIds] = useState([]);
  const [storeIds, setStoreIds] = useState([]);

  // Customer Targeting Tab
  const [customerSegments, setCustomerSegments] = useState([]); 
  const [customerIds, setCustomerIds] = useState([]);

  // Validity Tab
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [status, setStatus] = useState('active');

  // Search queries
  const [productSearch, setProductSearch] = useState('');
  const [productCategoryFilter, setProductCategoryFilter] = useState('All');
  

  // ----------------------------------------------------
  // Populate existing coupon values
  // ----------------------------------------------------
  useEffect(() => {
    if (coupon && isOpen) {
      setCode(coupon.code || '');
      setTitle(coupon.title || '');
      setDescription(coupon.description || '');
      setCouponType(coupon.couponType || 'Percentage');
      setValue(coupon.value || 0);
      
      setMinimumOrderAmount(coupon.minimumOrderAmount || 0);
      setMaximumDiscount(coupon.maximumDiscount || 0);
      setUsageLimit(coupon.usageLimit || 1000);
      setUsagePerCustomer(coupon.usagePerCustomer || 1);

      setApplicableOn(coupon.applicableOn || 'All');
      setProductIds(coupon.productIds || []);
      setCategoryIds(coupon.categoryIds || []);

      setRegionIds(coupon.regionIds || []);
      setZoneIds(coupon.zoneIds || []);
      setTerritoryIds(coupon.territoryIds || []);
      setFranchiseIds(coupon.franchiseIds || []);
      setStoreIds(coupon.storeIds || []);

      setCustomerSegments(coupon.customerSegments || []);
      setCustomerIds(coupon.customerIds || []);

      // Format ISO dates to datetime-local values
      if (coupon.startDate) {
        const startD = new Date(coupon.startDate);
        startD.setMinutes(startD.getMinutes() - startD.getTimezoneOffset());
        setStartDate(startD.toISOString().slice(0, 16));
      }
      if (coupon.endDate) {
        const endD = new Date(coupon.endDate);
        endD.setMinutes(endD.getMinutes() - endD.getTimezoneOffset());
        setEndDate(endD.toISOString().slice(0, 16));
      }

      setStatus(coupon.status || 'active');
      setActiveTab(1);
      setShowExitWarning(false);
    }
  }, [coupon, isOpen]);

  // ----------------------------------------------------
  // Dynamic Option Filters for Dependent Region Hierarchy
  // Hierarchy Order: Regions -> Zones -> Franchises -> Territories -> Stores
  // ----------------------------------------------------
  const filteredZones = useMemo(() => {
    if (regionIds.length === 0) return [];
    return dbZones.filter(z => {
      const rId = z.regionId?._id || z.regionId || z.id;
      return regionIds.includes(rId);
    });
  }, [regionIds, dbZones]);

  const filteredFranchises = useMemo(() => {
    if (zoneIds.length === 0) return [];
    return dbFranchises.filter(f => {
      const zId = f.zoneId?._id || f.zoneId;
      if (zId && zoneIds.includes(zId)) return true;

      // Mock/relational link via territoryId
      if (f.territoryId) {
        const ter = dbTerritories.find(t => (t.id || t._id) === f.territoryId);
        if (ter && zoneIds.includes(ter.zoneId?._id || ter.zoneId)) return true;
      }

      // Link via stores belonging to selected zones
      const hasStoreInZone = dbStores.some(s => {
        const sFranId = s.franchiseId?._id || s.franchiseId;
        const sZoneId = s.zoneId?._id || s.zoneId;
        return (sFranId === f.id || sFranId === f._id) && zoneIds.includes(sZoneId);
      });
      if (hasStoreInZone) return true;

      return false;
    });
  }, [zoneIds, dbFranchises, dbTerritories, dbStores]);

  const filteredTerritories = useMemo(() => {
    if (franchiseIds.length === 0) return [];

    // Collect all zones that the selected franchises belong to
    const activeZoneIds = new Set();
    dbFranchises.forEach(f => {
      const fId = String(f._id || f.id || '');
      if (franchiseIds.some(id => String(id) === fId)) {
        const zId = String(f.zoneId?._id || f.zoneId?.id || f.zoneId || '');
        if (zId) activeZoneIds.add(zId);
      }
    });

    // Also include any zoneIds already selected in column 2
    zoneIds.forEach(zId => {
      if (zId) activeZoneIds.add(String(zId));
    });

    // Collect specific territory IDs mapped to selected franchises or their stores
    const franchiseTerritoryIds = new Set();
    dbFranchises.forEach(f => {
      const fId = String(f._id || f.id || '');
      if (franchiseIds.some(id => String(id) === fId)) {
        const tId = String(f.territoryId?._id || f.territoryId?.id || f.territoryId || '');
        if (tId) franchiseTerritoryIds.add(tId);
      }
    });

    dbStores.forEach(s => {
      const sFranId = String(s.franchiseId?._id || s.franchiseId?.id || s.franchiseId || '');
      const sTerrId = String(s.territoryId?._id || s.territoryId?.id || s.territoryId || '');
      if (franchiseIds.some(id => String(id) === sFranId) && sTerrId) {
        franchiseTerritoryIds.add(sTerrId);
      }
    });

    return dbTerritories.filter(t => {
      const tId = String(t.id || t._id || '');
      const tZoneId = String(t.zoneId?._id || t.zoneId?.id || t.zoneId || '');

      // Strictly must belong to one of the selected franchise / active zones
      if (!activeZoneIds.has(tZoneId)) return false;

      // If specific territories are mapped to these franchises/stores, prioritize them
      if (franchiseTerritoryIds.size > 0) {
        return franchiseTerritoryIds.has(tId);
      }
      return true;
    });
  }, [franchiseIds, zoneIds, dbTerritories, dbFranchises, dbStores]);

  const filteredStores = useMemo(() => {
    if (franchiseIds.length === 0) return [];
    return dbStores.filter(s => {
      const sFranId = String(s.franchiseId?._id || s.franchiseId?.id || s.franchiseId || '');
      const matchesFranchise = franchiseIds.some(id => String(id) === sFranId);
      if (!matchesFranchise) return false;

      if (territoryIds.length > 0) {
        const sTerrId = String(s.territoryId?._id || s.territoryId?.id || s.territoryId || '');
        return sTerrId ? territoryIds.some(id => String(id) === sTerrId) : true;
      }
      return true;
    });
  }, [franchiseIds, territoryIds, dbStores]);

  // Clean up child selections when parent selections change (safe guards prevent infinite update loops)
  useEffect(() => {
    setZoneIds(prev => {
      if (!prev || prev.length === 0) return prev;
      const valid = new Set(filteredZones.map(z => String(z.id || z._id)));
      const next = prev.filter(zId => valid.has(String(zId)));
      return next.length === prev.length ? prev : next;
    });
  }, [filteredZones]);

  useEffect(() => {
    setFranchiseIds(prev => {
      if (!prev || prev.length === 0) return prev;
      const valid = new Set(filteredFranchises.map(f => String(f.id || f._id)));
      const next = prev.filter(fId => valid.has(String(fId)));
      return next.length === prev.length ? prev : next;
    });
  }, [filteredFranchises]);

  useEffect(() => {
    setTerritoryIds(prev => {
      if (!prev || prev.length === 0) return prev;
      const valid = new Set(filteredTerritories.map(t => String(t.id || t._id)));
      const next = prev.filter(tId => valid.has(String(tId)));
      return next.length === prev.length ? prev : next;
    });
  }, [filteredTerritories]);

  useEffect(() => {
    setStoreIds(prev => {
      if (!prev || prev.length === 0) return prev;
      const valid = new Set(filteredStores.map(s => String(s.id || s._id)));
      const next = prev.filter(sId => valid.has(String(sId)));
      return next.length === prev.length ? prev : next;
    });
  }, [filteredStores]);

  // ----------------------------------------------------
  // Unsaved Changes Detection
  // ----------------------------------------------------
  const isDirty = useMemo(() => {
    if (!coupon) return false;
    
    // Compare basic fields
    if (code !== (coupon.code || '')) return true;
    if (title !== (coupon.title || '')) return true;
    if (description !== (coupon.description || '')) return true;
    if (couponType !== (coupon.couponType || 'Percentage')) return true;
    if (value !== (coupon.value || 0)) return true;
    
    if (minimumOrderAmount !== (coupon.minimumOrderAmount || 0)) return true;
    if (maximumDiscount !== (coupon.maximumDiscount || 0)) return true;
    if (usageLimit !== (coupon.usageLimit || 1000)) return true;
    if (usagePerCustomer !== (coupon.usagePerCustomer || 1)) return true;

    if (applicableOn !== (coupon.applicableOn || 'All')) return true;
    if (status !== (coupon.status || 'active')) return true;

    // Compare arrays
    const arrayEquals = (a, b) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());
    if (!arrayEquals(productIds, coupon.productIds || [])) return true;
    if (!arrayEquals(categoryIds, coupon.categoryIds || [])) return true;
    
    if (!arrayEquals(regionIds, coupon.regionIds || [])) return true;
    if (!arrayEquals(zoneIds, coupon.zoneIds || [])) return true;
    if (!arrayEquals(territoryIds, coupon.territoryIds || [])) return true;
    if (!arrayEquals(franchiseIds, coupon.franchiseIds || [])) return true;
    if (!arrayEquals(storeIds, coupon.storeIds || [])) return true;

    if (!arrayEquals(customerSegments, coupon.customerSegments || [])) return true;
    if (!arrayEquals(customerIds, coupon.customerIds || [])) return true;

    return false;
  }, [
    coupon, code, title, description, couponType, value,
    minimumOrderAmount, maximumDiscount, usageLimit, usagePerCustomer,
    applicableOn, status, productIds, categoryIds, regionIds, zoneIds,
    territoryIds, franchiseIds, storeIds, customerSegments,   ]);

  // ----------------------------------------------------
  // Item Searching & Filtering
  // ----------------------------------------------------
  const searchedProducts = useMemo(() => {
    let prods = dbProducts;
    if (productCategoryFilter !== 'All') {
      prods = prods.filter(p => p.categoryId === productCategoryFilter);
    }
    if (!productSearch) return prods;
    const q = productSearch.toLowerCase();
    return prods.filter(p => p.name.toLowerCase().includes(q) || p.sku?.toLowerCase().includes(q));
  }, [productSearch, productCategoryFilter, dbProducts]);

  

  if (!isOpen || !coupon) return null;

  const handleRegionSelectAll = () => {
    if (regionIds.length === dbRegions.length) {
      setRegionIds([]);
    } else {
      setRegionIds(dbRegions.map(r => r.id || r._id));
    }
  };

  const handleZoneSelectAll = () => {
    if (zoneIds.length === filteredZones.length) {
      setZoneIds([]);
    } else {
      setZoneIds(filteredZones.map(z => z.id || z._id));
    }
  };

  const handleFranchiseSelectAll = () => {
    if (franchiseIds.length === filteredFranchises.length) {
      setFranchiseIds([]);
    } else {
      setFranchiseIds(filteredFranchises.map(f => f.id || f._id));
    }
  };

  const handleTerritorySelectAll = () => {
    if (territoryIds.length === filteredTerritories.length) {
      setTerritoryIds([]);
    } else {
      setTerritoryIds(filteredTerritories.map(t => t.id || t._id));
    }
  };

  const handleStoreSelectAll = () => {
    if (storeIds.length === filteredStores.length) {
      setStoreIds([]);
    } else {
      setStoreIds(filteredStores.map(s => s.id || s._id));
    }
  };

  const validateStep = (step) => {
    if (step === 1) {
      if (!code.trim()) {
        toast.error('Coupon code is required.');
        return false;
      }
      if (!title.trim()) {
        toast.error('Coupon title is required.');
        return false;
      }
      if (couponType !== 'Buy One Get One' && value <= 0) {
        toast.error('Discount value must be greater than zero.');
        return false;
      }
    }
    if (step === 2) {
      if (minimumOrderAmount < 0) {
        toast.error('Minimum order amount cannot be negative.');
        return false;
      }
      if (usageLimit <= 0) {
        toast.error('Total usage limit must be at least 1.');
        return false;
      }
    }
    if (step === 3) {
      if (applicableOn === 'Product' && productIds.length === 0) {
        toast.error('Please select at least one product.');
        return false;
      }
      if (applicableOn === 'Category' && categoryIds.length === 0) {
        toast.error('Please select at least one category.');
        return false;
      }
    }
    if (step === 6) {
      if (!startDate) {
        toast.error('Start date is required.');
        return false;
      }
      if (!endDate) {
        toast.error('End date is required.');
        return false;
      }
      if (new Date(startDate) >= new Date(endDate)) {
        toast.error('End date must be after the start date.');
        return false;
      }
    }
    return true;
  };

  const nextStep = () => {
    if (validateStep(activeTab)) {
      setActiveTab(prev => Math.min(prev + 1, 6));
    }
  };

  const prevStep = () => {
    setActiveTab(prev => Math.max(prev - 1, 1));
  };

  const handleCloseAttempt = () => {
    if (isDirty) {
      setShowExitWarning(true);
    } else {
      onClose();
    }
  };

  const handleSaveChanges = async () => {
    if (!validateStep(6)) return;
    setLoading(true);
    try {
      const payload = {
        code: code.trim().toUpperCase(),
        showOnHome,
        title: title.trim(),
        description: description.trim(),
        couponType,
        value: couponType === 'Buy One Get One' ? 0 : Number(value),
        minimumOrderAmount: Number(minimumOrderAmount),
        maximumDiscount: Number(maximumDiscount || value),
        usageLimit: Number(usageLimit),
        usagePerCustomer: Number(usagePerCustomer),
        applicableOn,
        productIds: applicableOn === 'Product' ? productIds : [],
        categoryIds: applicableOn === 'Category' ? categoryIds : [],
        regionIds,
        zoneIds,
        territoryIds,
        franchiseIds,
        storeIds,
                        startDate: new Date(startDate).toISOString(),
        endDate: new Date(endDate).toISOString(),
        status
      };
      
      const updated = await api.updateCoupon(coupon._id, payload);
      toast.success(`Coupon ${updated.code} updated successfully!`);
      if (onSuccess) onSuccess(updated);
      onClose();
    } catch (err) {
      toast.error(err.message || 'Failed to update coupon');
    } finally {
      setLoading(false);
    }
  };

  const stepTabs = [
    { id: 1, title: 'Basic Information', desc: 'Code, title, and type' },
    { id: 2, title: 'Conditions', desc: 'Min order and limits' },
    { id: 3, title: 'Applicability', desc: 'Categories or products' },
    { id: 4, title: 'Region Assignment', desc: 'Dependent locations' },
    { id: 5, title: 'Validity', desc: 'Dates and final status' }
  ];

  return (
    <>
      <div className="fixed inset-0 bg-black/50 backdrop-blur-sm z-50 flex items-center justify-center lg:pl-[280px] p-4">
        {/* Broad 1380px Width Container for maximum readability */}
        <div className="bg-white dark:bg-zinc-955 w-full max-w-[1380px] h-[780px] max-h-[92vh] overflow-hidden rounded-2xl shadow-2xl flex flex-col border border-zinc-200 dark:border-zinc-800 animate-in fade-in zoom-in-95 duration-200">
          
          {/* Header */}
          <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex justify-between items-center bg-zinc-50 dark:bg-zinc-900 shrink-0">
            <div>
              <h2 className="text-base font-black text-black dark:text-white flex items-center gap-2">
                <Tag className="text-[var(--primary)]" size={18} />
                Edit Coupon: {coupon.code}
              </h2>
              <p className="text-[11px] font-semibold text-zinc-500 mt-0.5">Modify discount logic, target settings, and scheduling for active campaigns.</p>
            </div>
            <button onClick={handleCloseAttempt} className="p-1.5 hover:bg-zinc-200 dark:hover:bg-zinc-800 rounded-full transition-all cursor-pointer">
              <X size={18} className="text-zinc-550 dark:text-zinc-400" />
            </button>
          </div>

          {/* Modal Main Core Split */}
          <div className="flex flex-1 overflow-hidden min-h-0">
            
            {/* Left Navigation Stepper Sidebar */}
            <div className="w-64 bg-zinc-50 dark:bg-zinc-900 border-r border-zinc-200 dark:border-zinc-800 p-5 flex flex-col gap-1 overflow-y-auto shrink-0 select-none">
              <span className="text-[9px] font-bold text-zinc-450 dark:text-zinc-500 uppercase tracking-widest mb-4">Configuration Stages</span>
              {stepTabs.map((tab) => {
                const isActive = activeTab === tab.id;
                const isCompleted = activeTab > tab.id;
                return (
                  <button
                    key={tab.id}
                    onClick={() => validateStep(activeTab) && setActiveTab(tab.id)}
                    className={`w-full text-left p-3.5 rounded-xl border flex items-start gap-3 transition-all cursor-pointer ${
                      isActive 
                        ? 'bg-white dark:bg-zinc-950 border-zinc-200 dark:border-zinc-805 shadow-sm text-[var(--primary)] font-bold' 
                        : 'border-transparent text-zinc-700 dark:text-zinc-300 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-850'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full border flex items-center justify-center text-[10px] font-black shrink-0 mt-0.5 ${
                      isActive ? 'border-[var(--primary)] bg-[var(--primary)]/10 text-[var(--primary)]' :
                      isCompleted ? 'border-zinc-350 bg-zinc-100 dark:bg-zinc-800 text-zinc-550' :
                      'border-zinc-300 text-zinc-400'
                    }`}>
                      {isCompleted && !isActive ? <Check size={11} className="text-emerald-500" /> : tab.id}
                    </div>
                    <div className="min-w-0">
                      <p className={`text-xs font-bold leading-none ${isActive ? 'text-black dark:text-white' : ''}`}>{tab.title}</p>
                      <p className="text-[9.5px] text-zinc-500 mt-1 truncate">{tab.desc}</p>
                    </div>
                  </button>
                );
              })}

              {/* Sidebar bottom indicator */}
              <div className="mt-auto pt-6 border-t border-zinc-200 dark:border-zinc-800">
                <div className="bg-zinc-100/50 dark:bg-zinc-950/40 border-2 border-dashed border-zinc-200 dark:border-zinc-800 rounded-xl p-3 text-center flex flex-col items-center gap-1.5">
                  <span className="text-[8.5px] font-black text-zinc-400 uppercase tracking-widest">Live Preview</span>
                  <span className="px-2 py-0.5 rounded font-mono font-black text-xs bg-[var(--primary)]/10 text-[var(--primary)] uppercase tracking-wide">
                    {code.trim() ? code.toUpperCase() : 'CODE2026'}
                  </span>
                  <p className="text-[10px] font-black text-black dark:text-white truncate max-w-full">{title.trim() ? title : 'New Offer Title'}</p>
                  <p className="text-[9px] text-zinc-500 font-medium">
                    {couponType === 'Percentage' ? `${value}% Discount` :
                     couponType === 'Flat Amount' ? `₹${value} Off` :
                     couponType === 'Buy One Get One' ? 'BOGO Special' : 'Free Product Reward'}
                  </p>
                </div>
              </div>
            </div>

            {/* Right Step Contents Canvas */}
            <div className="flex-1 overflow-y-auto p-6 bg-white dark:bg-zinc-955 flex flex-col min-w-0">
              
              {/* Step 1: Basic Information */}
              {activeTab === 1 && (
                <div className="space-y-6 flex-1">
                  <div>
                    <h3 className="text-sm font-black text-black dark:text-white">Basic Coupon Configuration</h3>
                    <p className="text-[11px] text-zinc-555">Modify the coupon code keyword and its discount type.</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider flex items-center gap-1">
                        Coupon Code <span className="text-rose-500">*</span>
                      </label>
                      <input 
                        type="text" 
                        value={code}
                        onChange={(e) => setCode(e.target.value.replace(/[^A-Za-z0-9]/g, ''))}
                        className="w-full h-9 border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 px-3 rounded-lg focus:border-[var(--primary)] outline-none dark:text-zinc-100 text-xs font-bold uppercase tracking-wider" 
                        placeholder="e.g. MONSOON50" 
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider">
                        Coupon Title / Campaign Name <span className="text-rose-500">*</span>
                      </label>
                      <input 
                        type="text" 
                        value={title}
                        onChange={(e) => setTitle(e.target.value)}
                        className="w-full h-9 border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 px-3 rounded-lg focus:border-[var(--primary)] outline-none dark:text-zinc-100 text-xs font-semibold" 
                        placeholder="e.g. Flat ₹150 Off on Pizzas" 
                      />
                    </div>

                    <div className="space-y-1.5 md:col-span-2">
                      <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider">Description</label>
                      <textarea 
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        className="w-full border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 p-3 rounded-lg focus:border-[var(--primary)] outline-none dark:text-zinc-100 text-xs resize-none leading-relaxed" 
                        placeholder="Enter description..." 
                        rows={3}
                      />
                    </div>

                    <div className="md:col-span-2 space-y-3">
                      <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider">Coupon Type</label>
                      <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                        {[
                          { type: 'Percentage', icon: Percent, label: 'Percentage Off', desc: 'Deducts % from order' },
                          { type: 'Flat Amount', icon: DollarSign, label: 'Flat Discount', desc: 'Deducts flat INR cash' },
                          { type: 'Buy One Get One', icon: Gift, label: 'BOGO Special', desc: 'Buy 1 Get 1 free product' },
                          { type: 'Free Product', icon: ShoppingBag, label: 'Free Product', desc: 'Adds free gift item' }
                        ].map((item) => {
                          const Icon = item.icon;
                          const isSelected = couponType === item.type;
                          return (
                            <button
                              type="button"
                              key={item.type}
                              onClick={() => {
                                setCouponType(item.type);
                                if (item.type === 'Buy One Get One') setValue(0);
                              }}
                              className={`p-3.5 rounded-xl border-2 text-left flex flex-col gap-2.5 transition-all cursor-pointer ${
                                isSelected 
                                  ? 'border-[var(--primary)] bg-[var(--primary)]/5 dark:bg-[var(--primary)]/10 text-black dark:text-white' 
                                  : 'border-zinc-200 dark:border-zinc-800 hover:border-zinc-350 dark:hover:border-zinc-700 text-zinc-555'
                              }`}
                            >
                              <span className={`p-1.5 rounded-lg w-fit ${isSelected ? 'bg-[var(--primary)] text-white' : 'bg-zinc-100 dark:bg-zinc-900 text-zinc-500'}`}>
                                <Icon size={14} />
                              </span>
                              <div>
                                <p className="text-xs font-bold">{item.label}</p>
                                <p className="text-[9px] text-zinc-500 leading-tight mt-0.5">{item.desc}</p>
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {couponType !== 'Buy One Get One' && (
                      <div className="space-y-1.5 animate-slide-down">
                        <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider">
                          Discount Value ({couponType === 'Percentage' ? '%' : '₹'}) <span className="text-rose-500">*</span>
                        </label>
                        <div className="relative">
                          <input 
                            type="number" 
                            value={value || ''}
                            onChange={(e) => setValue(Number(e.target.value))}
                            className="w-full h-9 border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 px-3 rounded-lg focus:border-[var(--primary)] outline-none dark:text-zinc-100 text-xs font-bold" 
                            placeholder="0" 
                          />
                          <div className="absolute right-3 top-2.5 text-zinc-400 font-bold text-xs">
                            {couponType === 'Percentage' ? '%' : '₹'}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Step 2: Conditions */}
              {activeTab === 2 && (
                <div className="space-y-6 flex-1">
                  <div>
                    <h3 className="text-sm font-black text-black dark:text-white">Minimum Order Conditions & Usage Limits</h3>
                    <p className="text-[11px] text-zinc-555">Set min spend limits and redemptions limits.</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider">Minimum Order Amount (₹)</label>
                      <div className="relative">
                        <span className="absolute left-3 top-2.5 text-zinc-400 font-bold text-xs">₹</span>
                        <input 
                          type="number" 
                          value={minimumOrderAmount || ''}
                          onChange={(e) => setMinimumOrderAmount(Number(e.target.value))}
                          className="w-full h-9 pl-7 pr-3 border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 rounded-lg focus:border-[var(--primary)] outline-none dark:text-zinc-100 text-xs font-bold" 
                          placeholder="0 (no minimum)" 
                        />
                      </div>
                    </div>

                    {couponType === 'Percentage' && (
                      <div className="space-y-1.5 animate-slide-down">
                        <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider">Maximum Discount Allowed (₹)</label>
                        <div className="relative">
                          <span className="absolute left-3 top-2.5 text-zinc-400 font-bold text-xs">₹</span>
                          <input 
                            type="number" 
                            value={maximumDiscount || ''}
                            onChange={(e) => setMaximumDiscount(Number(e.target.value))}
                            className="w-full h-9 pl-7 pr-3 border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 rounded-lg focus:border-[var(--primary)] outline-none dark:text-zinc-100 text-xs font-bold" 
                            placeholder="No max cap" 
                          />
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider">Total Usage Limit (All Customers)</label>
                      <input 
                        type="number" 
                        value={usageLimit || ''}
                        onChange={(e) => setUsageLimit(Number(e.target.value))}
                        className="w-full h-9 border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 px-3 rounded-lg focus:border-[var(--primary)] outline-none dark:text-zinc-100 text-xs font-bold" 
                        placeholder="e.g. 1000" 
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider">Usage Per Customer</label>
                      <input 
                        type="number" 
                        value={usagePerCustomer || ''}
                        onChange={(e) => setUsagePerCustomer(Number(e.target.value))}
                        className="w-full h-9 border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 px-3 rounded-lg focus:border-[var(--primary)] outline-none dark:text-zinc-100 text-xs font-bold" 
                        placeholder="e.g. 1" 
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Step 3: Applicability */}
              {activeTab === 3 && (
                <div className="space-y-6 flex-1">
                  <div>
                    <h3 className="text-sm font-black text-black dark:text-white">Discount Applicability Rules</h3>
                    <p className="text-[11px] text-zinc-555">Choose categories or single products this coupon applies to.</p>
                  </div>

                  <div className="space-y-5">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider">Applicable On</label>
                      <div className="flex bg-zinc-100 dark:bg-zinc-900 p-1 border border-zinc-200 dark:border-zinc-800 rounded-lg max-w-md">
                        {['All', 'Category', 'Product'].map((scope) => (
                          <button
                            type="button"
                            key={scope}
                            onClick={() => setApplicableOn(scope)}
                            className={`flex-1 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                              applicableOn === scope 
                                ? 'bg-white dark:bg-zinc-800 text-[var(--primary)] shadow-sm' 
                                : 'text-zinc-550 hover:text-zinc-800 dark:hover:text-zinc-250'
                            }`}
                          >
                            {scope === 'All' ? 'Entire Cart' : scope}
                          </button>
                        ))}
                      </div>
                    </div>

                    {applicableOn === 'Category' && (
                      <div className="space-y-3 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 bg-zinc-50/50 dark:bg-zinc-900/20 animate-slide-down">
                        <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider block">Select Categories</label>
                        <div className="grid grid-cols-2 gap-2 mt-2">
                          {dbCategories.map((cat) => {
                            const isSelected = categoryIds.includes(cat.id);
                            return (
                              <button
                                type="button"
                                key={cat.id}
                                onClick={() => {
                                  setCategoryIds(prev => 
                                    prev.includes(cat.id) ? prev.filter(id => id !== cat.id) : [...prev, cat.id]
                                  );
                                }}
                                className={`p-3 rounded-lg border text-left flex items-center justify-between text-xs font-bold transition-all cursor-pointer ${
                                  isSelected 
                                    ? 'border-[var(--primary)] bg-[var(--primary)]/5 dark:bg-[var(--primary)]/10 text-black dark:text-white' 
                                    : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-850 text-zinc-700 dark:text-zinc-300'
                                }`}
                              >
                                <span>{cat.name}</span>
                                {isSelected ? <Check size={14} className="text-[var(--primary)]" /> : <span className="text-[9px] font-mono text-zinc-400">{cat.code}</span>}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {applicableOn === 'Product' && (
                    <div className="space-y-3 border border-zinc-200 dark:border-zinc-800 rounded-xl p-4 bg-zinc-50/50 dark:bg-zinc-900/20 animate-slide-down">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider shrink-0">Select Products</label>
                        <div className="flex items-center gap-2 flex-1 justify-end">
                          <select 
                            value={productCategoryFilter}
                            onChange={(e) => setProductCategoryFilter(e.target.value)}
                            className="h-7 px-2 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-md outline-none text-[10px] font-semibold max-w-[140px] truncate"
                          >
                            <option value="All">All Categories</option>
                            {dbCategories.map(c => <option key={c.id} value={c.id}>{c.name}</option>)}
                          </select>
                          <div className="relative max-w-[160px] w-full">
                            <Search size={12} className="absolute left-2.5 top-2 text-zinc-400" />
                            <input 
                              type="text" 
                              value={productSearch}
                              onChange={(e) => setProductSearch(e.target.value)}
                              className="w-full h-7 pl-7 pr-2.5 border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 rounded-md outline-none text-[10px] font-semibold"
                              placeholder="Search products by SKU or name..."
                            />
                          </div>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2 mt-2 max-h-[200px] overflow-y-auto pr-1">
                        {searchedProducts.map((prod) => {
                          const isSelected = productIds.includes(prod.id);
                          return (
                            <label
                              key={prod.id}
                              className={`p-2 rounded-lg border text-left flex items-center justify-between text-xs font-bold transition-all cursor-pointer select-none ${
                                isSelected 
                                  ? 'border-[var(--primary)] bg-[var(--primary)]/5 dark:bg-[var(--primary)]/10 text-black dark:text-white' 
                                  : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-850 text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                <input 
                                  type="checkbox" 
                                  checked={isSelected}
                                  onChange={() => {
                                    setProductIds(prev => 
                                      prev.includes(prod.id) ? prev.filter(id => id !== prod.id) : [...prev, prod.id]
                                    );
                                  }}
                                  className="w-3.5 h-3.5 text-[var(--primary)] focus:ring-[var(--primary)] rounded cursor-pointer shrink-0"
                                />
                                <div className="min-w-0">
                                  <p className="truncate leading-none">{prod.name}</p>
                                  <span className="text-[9px] text-zinc-400 font-mono mt-1 block">{prod.sku} • ₹{prod.price}</span>
                                </div>
                              </div>
                            </label>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  </div>
                </div>
              )}

              {/* Step 4: Region Assignment (Cascading Dependent) */}
              {activeTab === 4 && (
                <div className="space-y-6 flex-1 flex flex-col min-h-0">
                  <div className="shrink-0">
                    <h3 className="text-sm font-black text-black dark:text-white">Geographic Region Assignment</h3>
                    <p className="text-[11px] text-zinc-555">Configure franchised regions. Parents filter children dynamically.</p>
                  </div>

                  {/* Dependent Hierarchical Select columns - Broad & Horizontally Scrollable */}
                  <div className="flex gap-3.5 border border-zinc-200 dark:border-zinc-800 rounded-2xl p-3.5 bg-zinc-50/60 dark:bg-zinc-900/30 flex-1 overflow-x-auto min-h-[420px] pb-3 shadow-inner">
                    
                    {/* 1. Regions List */}
                    <div className="flex flex-col flex-1 min-w-[220px] border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-950 overflow-hidden h-full shadow-sm">
                      <div className="bg-zinc-100/70 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 flex items-center justify-between shrink-0 select-none">
                        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
                          Regions {regionIds.length > 0 && <span className="text-[var(--primary)] font-bold">({regionIds.length}/{dbRegions.length})</span>}
                        </span>
                        <button type="button" onClick={handleRegionSelectAll} className="text-[9px] text-[var(--primary)] font-black uppercase hover:underline cursor-pointer">
                          {regionIds.length === dbRegions.length && dbRegions.length > 0 ? 'Clear' : 'All'}
                        </button>
                      </div>
                      <div className="flex-1 overflow-y-auto p-2 space-y-1">
                        {dbRegions.map(reg => {
                          const regId = reg.id || reg._id;
                          const isChecked = regionIds.includes(regId);
                          return (
                            <label key={regId} className={`flex items-start gap-2.5 p-2 rounded-lg text-xs font-bold cursor-pointer select-none transition-colors ${
                              isChecked ? 'bg-[var(--primary)]/10 text-[var(--primary)]' : 'hover:bg-zinc-50 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                            }`}>
                              <input 
                                type="checkbox" 
                                checked={isChecked}
                                onChange={() => {
                                  setRegionIds(prev => 
                                    prev.includes(regId) ? prev.filter(id => id !== regId) : [...prev, regId]
                                  );
                                }}
                                className="w-3.5 h-3.5 mt-0.5 text-[var(--primary)] focus:ring-[var(--primary)] rounded cursor-pointer shrink-0"
                              />
                              <span className="leading-snug break-words" title={reg.name}>{reg.name}</span>
                            </label>
                          );
                        })}
                      </div>
                    </div>

                    {/* 2. Zones List */}
                    <div className="flex flex-col flex-1 min-w-[220px] border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-955 overflow-hidden h-full shadow-sm transition-opacity duration-200" style={{ opacity: regionIds.length === 0 ? 0.45 : 1 }}>
                      <div className="bg-zinc-100/70 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 flex items-center justify-between shrink-0 select-none">
                        <span className="text-[10px] font-black uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
                          Zones {zoneIds.length > 0 && <span className="text-[var(--primary)] font-bold">({zoneIds.length}/{filteredZones.length})</span>}
                        </span>
                        {filteredZones.length > 0 && (
                          <button type="button" onClick={handleZoneSelectAll} className="text-[9px] text-[var(--primary)] font-black uppercase hover:underline cursor-pointer">
                            {zoneIds.length === filteredZones.length ? 'Clear' : 'All'}
                          </button>
                        )}
                      </div>
                      <div className="flex-1 overflow-y-auto p-2 space-y-1">
                        {regionIds.length === 0 ? (
                          <p className="text-[10px] text-zinc-400 font-semibold text-center mt-8">Select a Region</p>
                        ) : filteredZones.length === 0 ? (
                          <p className="text-[10px] text-zinc-400 font-semibold text-center mt-8">No Zones Found</p>
                        ) : (
                          filteredZones.map(zone => {
                            const zId = zone.id || zone._id;
                            const isChecked = zoneIds.includes(zId);
                            return (
                              <label key={zId} className={`flex items-start gap-2.5 p-2 rounded-lg text-xs font-bold cursor-pointer select-none transition-colors ${
                                isChecked ? 'bg-[var(--primary)]/10 text-[var(--primary)]' : 'hover:bg-zinc-50 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-300'
                              }`}>
                                <input 
                                type="checkbox" 
                                checked={isChecked}
                                onChange={() => {
                                  setZoneIds(prev => 
                                    prev.includes(zId) ? prev.filter(id => id !== zId) : [...prev, zId]
                                  );
                                }}
                                className="w-3.5 h-3.5 mt-0.5 text-[var(--primary)] focus:ring-[var(--primary)] rounded cursor-pointer shrink-0"
                              />
                              <span className="leading-snug break-words" title={zone.name}>{zone.name}</span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* 3. Franchises List */}
                  <div className="flex flex-col flex-1 min-w-[220px] border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-955 overflow-hidden h-full shadow-sm transition-opacity duration-200" style={{ opacity: zoneIds.length === 0 ? 0.45 : 1 }}>
                    <div className="bg-zinc-100/70 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 flex items-center justify-between shrink-0 select-none">
                      <span className="text-[10px] font-black uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
                        Franchises {franchiseIds.length > 0 && <span className="text-[var(--primary)] font-bold">({franchiseIds.length}/{filteredFranchises.length})</span>}
                      </span>
                      {filteredFranchises.length > 0 && (
                        <button type="button" onClick={handleFranchiseSelectAll} className="text-[9px] text-[var(--primary)] font-black uppercase hover:underline cursor-pointer">
                          {franchiseIds.length === filteredFranchises.length ? 'Clear' : 'All'}
                        </button>
                      )}
                    </div>
                    <div className="flex-1 overflow-y-auto p-2 space-y-1">
                      {zoneIds.length === 0 ? (
                        <p className="text-[10px] text-zinc-400 font-semibold text-center mt-8">Select a Zone</p>
                      ) : filteredFranchises.length === 0 ? (
                        <p className="text-[10px] text-zinc-400 font-semibold text-center mt-8">No Franchises Found</p>
                      ) : (
                        filteredFranchises.map(fran => {
                          const fId = fran.id || fran._id;
                          const isChecked = franchiseIds.includes(fId);
                          return (
                            <label key={fId} className={`flex items-start gap-2.5 p-2 rounded-lg text-xs font-bold cursor-pointer select-none transition-colors ${
                              isChecked ? 'bg-[var(--primary)]/10 text-[var(--primary)]' : 'hover:bg-zinc-50 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-350'
                            }`}>
                              <input 
                                type="checkbox" 
                                checked={isChecked}
                                onChange={() => {
                                  setFranchiseIds(prev => 
                                    prev.includes(fId) ? prev.filter(id => id !== fId) : [...prev, fId]
                                  );
                                }}
                                className="w-3.5 h-3.5 mt-0.5 text-[var(--primary)] focus:ring-[var(--primary)] rounded cursor-pointer shrink-0"
                              />
                              <span className="leading-snug break-words" title={fran.name}>{fran.name}</span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* 4. Territories List */}
                  <div className="flex flex-col flex-1 min-w-[220px] border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-955 overflow-hidden h-full shadow-sm transition-opacity duration-200" style={{ opacity: franchiseIds.length === 0 ? 0.45 : 1 }}>
                    <div className="bg-zinc-100/70 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 flex items-center justify-between shrink-0 select-none">
                      <span className="text-[10px] font-black uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
                        Territories {territoryIds.length > 0 && <span className="text-[var(--primary)] font-bold">({territoryIds.length}/{filteredTerritories.length})</span>}
                      </span>
                      {filteredTerritories.length > 0 && (
                        <button type="button" onClick={handleTerritorySelectAll} className="text-[9px] text-[var(--primary)] font-black uppercase hover:underline cursor-pointer">
                          {territoryIds.length === filteredTerritories.length ? 'Clear' : 'All'}
                        </button>
                      )}
                    </div>
                    <div className="flex-1 overflow-y-auto p-2 space-y-1">
                      {franchiseIds.length === 0 ? (
                        <p className="text-[10px] text-zinc-400 font-semibold text-center mt-8">Select a Franchise</p>
                      ) : filteredTerritories.length === 0 ? (
                        <p className="text-[10px] text-zinc-400 font-semibold text-center mt-8">No Territories Found</p>
                      ) : (
                        filteredTerritories.map(ter => {
                          const tId = ter.id || ter._id;
                          const isChecked = territoryIds.includes(tId);
                          return (
                            <label key={tId} className={`flex items-start gap-2.5 p-2 rounded-lg text-xs font-bold cursor-pointer select-none transition-colors ${
                              isChecked ? 'bg-[var(--primary)]/10 text-[var(--primary)]' : 'hover:bg-zinc-50 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-350'
                            }`}>
                              <input 
                                type="checkbox" 
                                checked={isChecked}
                                onChange={() => {
                                  setTerritoryIds(prev => 
                                    prev.includes(tId) ? prev.filter(id => id !== tId) : [...prev, tId]
                                  );
                                }}
                                className="w-3.5 h-3.5 mt-0.5 text-[var(--primary)] focus:ring-[var(--primary)] rounded cursor-pointer shrink-0"
                              />
                              <span className="leading-snug break-words" title={ter.name}>{ter.name}</span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>

                  {/* 5. Stores List */}
                  <div className="flex flex-col flex-1 min-w-[220px] border border-zinc-200 dark:border-zinc-800 rounded-xl bg-white dark:bg-zinc-955 overflow-hidden h-full shadow-sm transition-opacity duration-200" style={{ opacity: franchiseIds.length === 0 ? 0.45 : 1 }}>
                    <div className="bg-zinc-100/70 dark:bg-zinc-900 border-b border-zinc-200 dark:border-zinc-800 px-3.5 py-2.5 flex items-center justify-between shrink-0 select-none">
                      <span className="text-[10px] font-black uppercase tracking-wider text-zinc-800 dark:text-zinc-200">
                        Stores {storeIds.length > 0 && <span className="text-[var(--primary)] font-bold">({storeIds.length}/{filteredStores.length})</span>}
                      </span>
                      {filteredStores.length > 0 && (
                        <button type="button" onClick={handleStoreSelectAll} className="text-[9px] text-[var(--primary)] font-black uppercase hover:underline cursor-pointer">
                          {storeIds.length === filteredStores.length ? 'Clear' : 'All'}
                        </button>
                      )}
                    </div>
                    <div className="flex-1 overflow-y-auto p-2 space-y-1">
                      {franchiseIds.length === 0 ? (
                        <p className="text-[10px] text-zinc-400 font-semibold text-center mt-8">Select a Franchise</p>
                      ) : filteredStores.length === 0 ? (
                        <p className="text-[10px] text-zinc-400 font-semibold text-center mt-8">No Stores Found</p>
                      ) : (
                        filteredStores.map(store => {
                          const sId = store.id || store._id;
                          const isChecked = storeIds.includes(sId);
                          return (
                            <label key={sId} className={`flex items-start gap-2.5 p-2 rounded-lg text-xs font-bold cursor-pointer select-none transition-colors ${
                              isChecked ? 'bg-[var(--primary)]/10 text-[var(--primary)]' : 'hover:bg-zinc-50 dark:hover:bg-zinc-900 text-zinc-700 dark:text-zinc-350'
                            }`}>
                              <input 
                                type="checkbox" 
                                checked={isChecked}
                                onChange={() => {
                                  setStoreIds(prev => 
                                    prev.includes(sId) ? prev.filter(id => id !== sId) : [...prev, sId]
                                  );
                                }}
                                className="w-3.5 h-3.5 mt-0.5 text-[var(--primary)] focus:ring-[var(--primary)] rounded cursor-pointer shrink-0"
                              />
                              <span className="leading-snug break-words" title={store.name}>{store.name}</span>
                            </label>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>
                </div>
              )}

              {/* Step 5: Validity & Status */}
              {activeTab === 5 && (
                <div className="space-y-6 flex-1">
                  <div>
                    <h3 className="text-sm font-black text-black dark:text-white">Campaign Validity Schedule</h3>
                    <p className="text-[11px] text-zinc-555">Adjust start/end times and update operational status.</p>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider flex items-center gap-1.5">
                        <Calendar size={14} className="text-zinc-400" />
                        Start Date &amp; Time <span className="text-rose-500">*</span>
                      </label>
                      <input 
                        type="datetime-local" 
                        value={startDate}
                        onChange={(e) => setStartDate(e.target.value)}
                        className="w-full h-9 border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 px-3 rounded-lg focus:border-[var(--primary)] outline-none dark:text-zinc-100 text-xs font-semibold" 
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-zinc-450 uppercase tracking-wider flex items-center gap-1.5">
                        <Calendar size={14} className="text-zinc-400" />
                        End Date &amp; Time <span className="text-rose-500">*</span>
                      </label>
                      <input 
                        type="datetime-local" 
                        value={endDate}
                        onChange={(e) => setEndDate(e.target.value)}
                        className="w-full h-9 border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-900 px-3 rounded-lg focus:border-[var(--primary)] outline-none dark:text-zinc-100 text-xs font-semibold" 
                      />
                    </div>

                    </div>
                </div>
              )}

              {/* Step Content Footer Buttons */}
              <div className="pt-6 border-t border-zinc-200 dark:border-zinc-800 mt-auto flex justify-between items-center bg-white dark:bg-zinc-955 shrink-0">
                <button
                  type="button"
                  onClick={prevStep}
                  disabled={activeTab === 1}
                  className="h-9 px-4 border border-zinc-250 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300 text-xs font-bold rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-900 disabled:opacity-40 transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <ChevronLeft size={14} />
                  Back
                </button>

                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={handleCloseAttempt}
                    className="h-9 px-4 text-xs font-bold text-zinc-500 hover:text-black dark:hover:text-white transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  {activeTab < 5 ? (
                    <button
                      type="button"
                      onClick={nextStep}
                      className="h-9 px-5 bg-[var(--primary)] text-white text-xs font-bold rounded-lg shadow-md hover:bg-[var(--primary)]/90 flex items-center gap-1 transition-colors cursor-pointer"
                    >
                      Next Tab
                      <ChevronRight size={14} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={handleSaveChanges}
                      disabled={loading}
                      className="h-9 px-6 bg-[var(--primary)] text-white text-xs font-bold rounded-lg shadow-md hover:bg-[var(--primary)]/90 disabled:opacity-60 transition-colors flex items-center gap-2 cursor-pointer"
                    >
                      {loading ? (
                        <>
                          <RefreshCw size={14} className="animate-spin" />
                          Saving...
                        </>
                      ) : (
                        'Save Changes'
                      )}
                    </button>
                  )}
                </div>
              </div>

            </div>

          </div>

        </div>
      </div>

      {/* Discard Warning Sub-Modal */}
      {showExitWarning && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-[100] flex items-center justify-center lg:pl-[280px] p-4">
          <div className="bg-white dark:bg-zinc-950 w-full max-w-sm rounded-xl p-5 border border-zinc-250 dark:border-zinc-800 shadow-2xl animate-in fade-in zoom-in-95 duration-155">
            <div className="flex items-center gap-3 text-amber-500 mb-3">
              <AlertCircle size={22} className="shrink-0" />
              <h4 className="text-sm font-black text-zinc-900 dark:text-white">Unsaved Changes</h4>
            </div>
            <p className="text-[11px] text-zinc-555 leading-relaxed">
              You have made modifications to this coupon configuration. Discarding will permanently lose all unsaved edits.
            </p>
            <div className="flex justify-end gap-2 mt-5">
              <button
                type="button"
                onClick={() => setShowExitWarning(false)}
                className="h-8.5 px-3 border border-zinc-250 dark:border-zinc-805 bg-white dark:bg-zinc-900 text-zinc-700 dark:text-zinc-300 text-xs font-bold rounded hover:bg-zinc-50 dark:hover:bg-zinc-850 cursor-pointer"
              >
                Keep Editing
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowExitWarning(false);
                  onClose();
                }}
                className="h-8.5 px-4 bg-rose-500 text-white text-xs font-bold rounded hover:bg-rose-600 transition-colors cursor-pointer"
              >
                Discard Edits
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
