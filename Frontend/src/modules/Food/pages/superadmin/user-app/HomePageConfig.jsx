import React, { useState, useEffect, useRef } from 'react';
import { Save, Upload, Trash2, Image as ImageIcon, Video, Loader2, Plus, Edit, ChevronDown, ChevronUp, Bike, Sparkles, ChevronRight, Compass, ArrowUp, ArrowDown, Search, Check, X } from 'lucide-react';
import { toast } from 'sonner';
import { adminClient } from '../../../../../services/api/axios';
import apiClient from '../../../../../services/api/axios';
import { uploadAPI } from '../../../../../services/api';
import { AnimatedDeliveryScooter } from '../../user/home/components/dynamic/DeliveryCardAboveNav';
import SearchConfig from './SearchConfig';
import { BANNER_SPEC, NAV_ICON_SPEC, POPUP_SPEC, acceptImage, DropZone, FitBadge, SpecBanner, BannerPreview, PopupPreview } from './appImageKit';

const DEFAULT_BOTTOM_NAV = [
  { id: 'menu', label: 'Menu', icon: 'local_pizza', iconType: 'material', iconUrl: '', badge: '', link: '/user/menu', enabled: true, sortOrder: 1 },
  { id: 'bulk-order', label: 'Bulk Order', icon: 'inventory_2', iconType: 'material', iconUrl: '', badge: '', link: '/user/bulk-order', enabled: true, sortOrder: 2 },
  { id: 'big-big', label: 'Big Big', icon: 'local_pizza', iconType: 'material', iconUrl: '', badge: 'NEW', link: '/user/menu?category=wow-4-in-1-pizza', enabled: true, sortOrder: 3 },
  { id: 'combos', label: 'Combos', icon: 'lunch_dining', iconType: 'material', iconUrl: '', badge: '', link: '/user/offers', enabled: true, sortOrder: 4 },
  { id: 'rewards', label: 'Rewards', icon: 'stars', iconType: 'material', iconUrl: '', badge: '', link: '/user/rewards', enabled: true, sortOrder: 5 }
];

function BannerCategorySelect({
  value,
  categoryName,
  categories = [],
  isOpen,
  onToggle,
  onClose,
  onChange
}) {
  const [search, setSearch] = useState('');
  const dropdownRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        onClose();
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [isOpen]);

  const selectedCat = categories.find(c => 
    String(c.slug || '') === String(value) ||
    String(c.id || '') === String(value) ||
    String(c._id || '') === String(value) ||
    String(c.label || c.name || '').toLowerCase() === String(value || '').toLowerCase()
  );

  const displayName = categoryName || (selectedCat ? (selectedCat.label || selectedCat.name || selectedCat.title) : (value || 'None (Opens General Menu)'));
  const hasValue = Boolean(value);

  const query = search.trim().toLowerCase();
  const filteredCategories = categories.filter(c => {
    if (!query) return true;
    const label = String(c.label || c.name || c.title || '').toLowerCase();
    const slug = String(c.slug || '').toLowerCase();
    return label.includes(query) || slug.includes(query);
  });

  return (
    <div className="relative w-full" ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={onToggle}
        className={`w-full flex items-center justify-between gap-1.5 text-xs py-1.5 px-2 bg-white dark:bg-zinc-800 border ${
          isOpen 
            ? 'border-primary ring-1 ring-primary' 
            : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600'
        } rounded-md text-zinc-900 dark:text-zinc-100 font-medium transition-colors cursor-pointer shadow-2xs`}
      >
        <span className={`truncate text-left flex-1 ${!hasValue ? 'text-zinc-400 dark:text-zinc-500 font-normal' : 'text-zinc-800 dark:text-zinc-100'}`}>
          {displayName}
        </span>
        <div className="flex items-center gap-1 shrink-0">
          {hasValue && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
                onClose();
              }}
              title="Remove category link"
              className="p-0.5 rounded hover:bg-zinc-100 dark:hover:bg-zinc-700 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors"
            >
              <X className="w-3 h-3" />
            </span>
          )}
          <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${isOpen ? 'rotate-180 text-primary' : ''}`} />
        </div>
      </button>

      {/* Dropdown Menu with Search */}
      {isOpen && (
        <div className="absolute z-50 left-0 right-0 top-full mt-1 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-lg shadow-xl overflow-hidden flex flex-col text-xs">
          {/* Search Box Header */}
          <div className="p-2 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50/80 dark:bg-zinc-850/80 flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              placeholder="Search category..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  onClose();
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (filteredCategories.length > 0) {
                    const first = filteredCategories[0];
                    const val = first.id || first.slug || first._id || first.name;
                    onChange(val);
                    onClose();
                  }
                }
              }}
              className="w-full bg-transparent text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="p-0.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 rounded"
              >
                <X className="w-3 h-3" />
              </button>
            )}
          </div>

          {/* Options List */}
          <div className="max-h-52 overflow-y-auto divide-y divide-zinc-50 dark:divide-zinc-800/40">
            {/* "None" option */}
            {(!query || 'none general menu all'.includes(query)) && (
              <button
                type="button"
                onClick={() => {
                  onChange('');
                  onClose();
                }}
                className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                  !hasValue 
                    ? 'bg-primary/10 text-primary font-semibold dark:bg-primary/20' 
                    : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <span className="truncate italic">None (Opens General Menu)</span>
                {!hasValue && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
              </button>
            )}

            {filteredCategories.map((cat) => {
              const val = cat.id || cat.slug || cat._id || cat.name;
              const label = cat.name || cat.label || cat.title || val;
              const isSelected = String(value) === String(val) || 
                                 String(value) === String(cat.slug) || 
                                 String(value) === String(cat.id) || 
                                 String(value) === String(cat._id) ||
                                 String(displayName).toLowerCase() === String(label).toLowerCase();

              return (
                <button
                  key={cat._id || cat.id || val}
                  type="button"
                  onClick={() => {
                    onChange(val);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between px-2.5 py-1.5 text-left transition-colors cursor-pointer ${
                    isSelected 
                      ? 'bg-primary/10 text-primary font-semibold dark:bg-primary/20' 
                      : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <span className="truncate">{label}</span>
                  {isSelected && <Check className="w-3.5 h-3.5 text-primary shrink-0" />}
                </button>
              );
            })}

            {filteredCategories.length === 0 && (
              <div className="px-3 py-4 text-center text-zinc-400 text-xs">
                No categories found matching "{search}"
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function NavCategorySelect({
  value,
  categories = [],
  isOpen,
  onToggle,
  onClose,
  onChange
}) {
  const [search, setSearch] = useState('');
  const dropdownRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => {
    function handleClickOutside(event) {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target)) {
        onClose();
      }
    }
    if (isOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  useEffect(() => {
    if (isOpen) {
      setSearch('');
      const t = setTimeout(() => inputRef.current?.focus(), 50);
      return () => clearTimeout(t);
    }
  }, [isOpen]);

  // Extract category slug or ID from route link (e.g. "/user/menu?category=wow-4-in-1-pizza")
  const currentCatVal = React.useMemo(() => {
    if (!value || typeof value !== 'string') return '';
    if (value.includes('category=')) {
      return decodeURIComponent(value.split('category=')[1]?.split('&')[0] || '');
    }
    if (value.includes('cat=')) {
      return decodeURIComponent(value.split('cat=')[1]?.split('&')[0] || '');
    }
    return '';
  }, [value]);

  const selectedCat = React.useMemo(() => {
    if (!currentCatVal) return null;
    const cleanVal = currentCatVal.trim().toLowerCase();
    return categories.find(c => {
      const cSlug = String(c.slug || c.id || '').toLowerCase();
      const cLabel = String(c.label || c.name || '').toLowerCase();
      return cSlug === cleanVal || cLabel === cleanVal || String(c._id) === cleanVal;
    });
  }, [categories, currentCatVal]);

  const displayName = selectedCat ? (selectedCat.label || selectedCat.name) : (currentCatVal ? currentCatVal : '');
  const hasValue = Boolean(displayName);

  const query = search.trim().toLowerCase();
  const filteredCategories = categories.filter(c => {
    if (!query) return true;
    const label = String(c.label || c.name || c.title || '').toLowerCase();
    const slug = String(c.slug || '').toLowerCase();
    return label.includes(query) || slug.includes(query);
  });

  return (
    <div className="relative flex-1" ref={dropdownRef}>
      {/* Trigger Button */}
      <button
        type="button"
        onClick={onToggle}
        className={`w-full flex items-center justify-between gap-2 text-xs py-2 px-3 bg-white dark:bg-zinc-900 border ${
          isOpen 
            ? 'border-primary ring-1 ring-primary shadow-xs' 
            : 'border-zinc-200 dark:border-zinc-700 hover:border-zinc-300 dark:hover:border-zinc-600'
        } rounded-lg text-zinc-900 dark:text-zinc-100 font-medium transition-all cursor-pointer`}
      >
        <span className={`truncate text-left flex-1 ${!hasValue ? 'text-zinc-400 dark:text-zinc-500 font-normal' : 'text-zinc-800 dark:text-zinc-100 font-semibold'}`}>
          {hasValue ? `🍕 ${displayName}` : '-- Choose Category (e.g. Wow! 4 in 1 pizza) --'}
        </span>
        <div className="flex items-center gap-1.5 shrink-0">
          {hasValue && (
            <span
              role="button"
              tabIndex={0}
              onClick={(e) => {
                e.stopPropagation();
                onChange('');
                onClose();
              }}
              title="Clear category link"
              className="p-1 rounded hover:bg-zinc-100 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </span>
          )}
          <ChevronDown className={`w-3.5 h-3.5 text-zinc-400 transition-transform duration-200 ${isOpen ? 'rotate-180 text-primary' : ''}`} />
        </div>
      </button>

      {/* Dropdown Menu with Search */}
      {isOpen && (
        <div className="absolute z-50 left-0 right-0 top-full mt-1.5 bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 rounded-xl shadow-2xl overflow-hidden flex flex-col text-xs animate-in fade-in-50 duration-100 min-w-[260px]">
          {/* Search Box Header */}
          <div className="p-2.5 border-b border-zinc-100 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-850 flex items-center gap-2">
            <Search className="w-4 h-4 text-zinc-400 shrink-0" />
            <input
              ref={inputRef}
              type="text"
              placeholder="Search category (e.g. Wow 4 in 1, Pizza)..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  onClose();
                } else if (e.key === 'Enter') {
                  e.preventDefault();
                  if (filteredCategories.length > 0) {
                    const first = filteredCategories[0];
                    const cSlug = first.slug || first.id || String(first.label || first.name || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
                    onChange(`/user/menu?category=${cSlug}`);
                    onClose();
                  }
                }
              }}
              className="w-full bg-transparent text-xs text-zinc-900 dark:text-zinc-100 placeholder-zinc-400 focus:outline-none"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                className="p-0.5 text-zinc-400 hover:text-zinc-600 dark:hover:text-zinc-200 rounded cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Options List */}
          <div className="max-h-60 overflow-y-auto divide-y divide-zinc-50 dark:divide-zinc-800/40">
            {/* "None" option */}
            {(!query || 'none clear remove general menu all'.includes(query)) && (
              <button
                type="button"
                onClick={() => {
                  onChange('/user/menu');
                  onClose();
                }}
                className={`w-full flex items-center justify-between px-3 py-2 text-left transition-colors cursor-pointer ${
                  !hasValue 
                    ? 'bg-primary/10 text-primary font-semibold dark:bg-primary/20' 
                    : 'text-zinc-500 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                }`}
              >
                <span className="truncate italic">None / General Menu (/user/menu)</span>
                {!hasValue && <Check className="w-4 h-4 text-primary shrink-0" />}
              </button>
            )}

            {filteredCategories.map((cat) => {
              const cSlug = cat.slug || cat.id || String(cat.label || cat.name || '').toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
              const cRoute = `/user/menu?category=${cSlug}`;
              const label = cat.label || cat.name || cat.title || cSlug;
              const isSelected = selectedCat && (selectedCat.id === cat.id || selectedCat._id === cat._id || selectedCat.slug === cat.slug);

              return (
                <button
                  key={cat._id || cat.id || cSlug}
                  type="button"
                  onClick={() => {
                    onChange(cRoute);
                    onClose();
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2.5 text-left transition-colors cursor-pointer ${
                    isSelected 
                      ? 'bg-rose-50 text-rose-700 font-bold dark:bg-rose-950/40 dark:text-rose-300' 
                      : 'text-zinc-800 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-zinc-800'
                  }`}
                >
                  <div className="flex items-center gap-2 truncate flex-1 min-w-0">
                    <span className="truncate">{label}</span>
                    {cat.badge && (
                      <span className="bg-[#E53935] text-white text-[8px] font-bold px-1.5 py-0.5 rounded-full uppercase leading-none shrink-0">
                        {cat.badge}
                      </span>
                    )}
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 ml-2" />}
                </button>
              );
            })}

            {filteredCategories.length === 0 && (
              <div className="px-3 py-5 text-center text-zinc-400 text-xs">
                No categories found matching "{search}"
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default function HomePageConfig() {
  const [deliveryMinutes, setDeliveryMinutes] = useState(30);
  const [promoText, setPromoText] = useState('LOWEST PRICES ONLY ON APP | FREE DELIVERY ABOVE ₹99');
  const [cravingHeading, setCravingHeading] = useState('What are you craving for?');
  const [banners, setBanners] = useState([]);
  const [previewBanner, setPreviewBanner] = useState(0);
  const [categories, setCategories] = useState([]);
  const [openBannerDropdownId, setOpenBannerDropdownId] = useState(null);
  const [openNavCategoryDropdownIndex, setOpenNavCategoryDropdownIndex] = useState(null);
  const [isSavingBanners, setIsSavingBanners] = useState(false);
  const [isTrainConfigOpen, setIsTrainConfigOpen] = useState(false);
  const [adPopup, setAdPopup] = useState({
    enabled: false,
    imageUrl: '',
    link: '',
    frequencyRule: 'once_per_session',
    startDate: '',
    endDate: ''
  });

  const [menuFilters, setMenuFilters] = useState({
    vegOnly: { enabled: true, label: 'Veg Only', defaultActive: true },
    sortBy: { enabled: true, label: 'Sort by', defaultOption: 'default' }
  });

  const [deliveryCard, setDeliveryCard] = useState({
    enabled: true,
    title: 'Lowest Prices on Papa Veg Pizza App & Free Delivery',
    subtitle: 'Add items worth ₹99 to get FREE delivery!',
    iconType: 'animation',
    iconUrl: '',
    animationType: 'scooter',
    link: '/user/menu'
  });
  const [isUploadingDeliveryIcon, setIsUploadingDeliveryIcon] = useState(false);
  const deliveryIconInputRef = useRef(null);

  const [bottomNav, setBottomNav] = useState(DEFAULT_BOTTOM_NAV);
  const [isSavingBottomNav, setIsSavingBottomNav] = useState(false);
  const [uploadingNavIconIdx, setUploadingNavIconIdx] = useState(null);
  const navIconFileInputRef = useRef(null);
  const [activeUploadIndex, setActiveUploadIndex] = useState(null);
  
  const [activeTab, setActiveTab] = useState('general');
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [isUploadingAdImage, setIsUploadingDealImage] = useState(false);
  // Order methods: switched on or off, and where each is offered (all stores, chosen franchises, chosen stores).
  // Saved on the server through /settings/order-methods; the customer app reads them per store.
  const [orderMethods, setOrderMethods] = useState([]);
  const [nearbyRadius, setNearbyRadius] = useState('10');
  const [newMethodName, setNewMethodName] = useState('');
  const [methodToDelete, setMethodToDelete] = useState(null);
  const [isDeletingMethod, setIsDeletingMethod] = useState(false);
  const [methodsState, setMethodsState] = useState('loading'); // loading | ready | error
  const [isSavingMethods, setIsSavingMethods] = useState(false);
  const [methodsDirty, setMethodsDirty] = useState(false);
  const [franchiseOptions, setFranchiseOptions] = useState([]);
  const [storeOptions, setStoreOptions] = useState([]);
  
  const [trainConfig, setTrainConfig] = useState({
    bannerTitle: 'Pizza On Your Seat',
    bannerSubtitle: 'We will deliver your favourite Pizza right on your train seat while you travel.',
    formTitle: 'Enter PNR to get started',
    terms: [
      'Ordering is only allowed for stations which are catered by us and are ahead by 2 hours or more.',
      'Delivery is available only between 12:00 and 23:00 hours. The order would get cancelled if train reaches selected station outside of these operational hours.',
      'Cancellation is only permitted within 2 hours of actual arrival at station.'
    ]
  });

  const fileInputRef = useRef(null);


  useEffect(() => {
    fetchConfig();
    fetchCategories();
  }, []);

  const fetchCategories = async () => {
    try {
      try {
        const storedCats = localStorage.getItem('pvp_categories');
        if (storedCats) {
          const parsed = JSON.parse(storedCats);
          if (Array.isArray(parsed) && parsed.length > 0) {
            const mappedStored = parsed
              .filter(c => c && c.status !== 'Inactive' && c.type !== 'Product')
              .map(c => {
                const label = c.label || c.name || '';
                const slug = c.slug || label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
                return {
                  ...c,
                  id: c.id || c._id || slug,
                  _id: c._id || c.id,
                  slug,
                  label,
                  name: label
                };
              });
            if (mappedStored.length > 0) setCategories(mappedStored);
          }
        }
      } catch (_) {}

      let res;
      try {
        res = await adminClient.get('/food/admin/category-products?sort=sort_asc');
      } catch {
        try {
          res = await apiClient.get('/food/admin/category-products?sort=sort_asc');
        } catch {
          try {
            res = await adminClient.get('/food/admin/categories');
          } catch {
            res = await apiClient.get('/food/admin/categories');
          }
        }
      }

      const list = res?.data?.data?.categories || res?.data?.data || res?.data?.categories || [];
      if (Array.isArray(list) && list.length > 0) {
        const active = list
          .filter(c => c && c.status !== 'Inactive' && c.type !== 'Product')
          .map(c => {
            const label = c.label || c.name || '';
            const slug = c.slug || label.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-');
            const id = c.id || c._id || slug;
            return {
              ...c,
              id,
              _id: c._id || c.id,
              slug,
              name: label,
              label,
              badge: c.badge || '',
              icon: c.icon || '',
              status: c.status || 'Active',
              sort: c.sort ?? 0
            };
          });

        if (active.length > 0) {
          setCategories(active);
          try {
            localStorage.setItem('pvp_categories', JSON.stringify(active));
          } catch (_) {}
        }
      }
    } catch (err) {
      console.warn('Could not load categories for banner linking', err);
    }
  };

  const fetchConfig = async () => {
    setIsLoading(true);
    try {
      let response;
      try {
        response = await adminClient.get('/settings/home-page');
      } catch {
        response = await apiClient.get('/settings/home-page');
      }

      const data = response?.data?.data;
      if (data) {
        if (typeof data.deliveryTimeMinutes === 'number') {
          setDeliveryMinutes(data.deliveryTimeMinutes);
        }
        if (data.promoText) {
          setPromoText(data.promoText);
        }
        if (data.cravingHeading) {
          setCravingHeading(data.cravingHeading);
        }
        if (Array.isArray(data.banners)) {
          setBanners(data.banners);
        }
        if (data.trainConfig) {
          setTrainConfig({
            bannerTitle: data.trainConfig.bannerTitle || 'Pizza On Your Seat',
            bannerSubtitle: data.trainConfig.bannerSubtitle || 'We will deliver your favourite Pizza right on your train seat while you travel.',
            formTitle: data.trainConfig.formTitle || 'Enter PNR to get started',
            terms: Array.isArray(data.trainConfig.terms) && data.trainConfig.terms.length > 0 
                    ? data.trainConfig.terms 
                    : [
                        'Ordering is only allowed for stations which are catered by us and are ahead by 2 hours or more.',
                        'Delivery is available only between 12:00 and 23:00 hours. The order would get cancelled if train reaches selected station outside of these operational hours.',
                        'Cancellation is only permitted within 2 hours of actual arrival at station.'
                      ],
            faqs: Array.isArray(data.trainConfig.faqs) ? data.trainConfig.faqs : []
          });
        }
        if (data.adPopup) {
          setAdPopup({
            enabled: data.adPopup.enabled || false,
            imageUrl: data.adPopup.imageUrl || '',
            link: data.adPopup.link || '',
            frequencyRule: data.adPopup.frequencyRule || 'once_per_session',
            startDate: data.adPopup.startDate ? new Date(data.adPopup.startDate).toISOString().slice(0, 16) : '',
            endDate: data.adPopup.endDate ? new Date(data.adPopup.endDate).toISOString().slice(0, 16) : ''
          });
        }

        if (data.menuFilters) {
          const mf = {
            vegOnly: {
              enabled: data.menuFilters.vegOnly?.enabled ?? true,
              label: data.menuFilters.vegOnly?.label || 'Veg Only',
              defaultActive: data.menuFilters.vegOnly?.defaultActive ?? true
            },
            sortBy: {
              enabled: data.menuFilters.sortBy?.enabled ?? true,
              label: data.menuFilters.sortBy?.label || 'Sort by',
              defaultOption: data.menuFilters.sortBy?.defaultOption || 'default'
            }
          };
          setMenuFilters(mf);
          localStorage.setItem('pvp_menu_filters', JSON.stringify(mf));
        } else {
          const storedFilters = localStorage.getItem('pvp_menu_filters');
          if (storedFilters) {
            try {
              setMenuFilters(JSON.parse(storedFilters));
            } catch (_) {}
          }
        }

        if (data.deliveryCard) {
          setDeliveryCard({
            enabled: data.deliveryCard.enabled !== false,
            title: data.deliveryCard.title || 'Lowest Prices on Papa Veg Pizza App & Free Delivery',
            subtitle: data.deliveryCard.subtitle || 'Add items worth ₹99 to get FREE delivery!',
            iconType: data.deliveryCard.iconType || 'animation',
            iconUrl: data.deliveryCard.iconUrl || '',
            animationType: data.deliveryCard.animationType || 'scooter',
            link: data.deliveryCard.link || '/user/menu'
          });
        }

        if (Array.isArray(data.bottomNav) && data.bottomNav.length > 0) {
          setBottomNav(data.bottomNav);
          localStorage.setItem('pvp_bottom_nav', JSON.stringify(data.bottomNav));
        } else {
          const storedNav = localStorage.getItem('pvp_bottom_nav');
          if (storedNav) {
            try {
              setBottomNav(JSON.parse(storedNav));
            } catch (_) {}
          }
        }
      }
    } catch (err) {
      console.error('Failed to load home page configuration:', err);
      toast.error('Failed to fetch settings');
    } finally {
      setIsLoading(false);
    }
  };

  const handleSaveDeliveryTime = async () => {
    const minutes = Number(deliveryMinutes);
    if (isNaN(minutes) || minutes < 1 || minutes > 180) {
      toast.error('Please enter a valid delivery time between 1 and 180 minutes.');
      return;
    }

    setIsSaving(true);
    const payload = {
      deliveryTimeMinutes: minutes,
      deliveryTimeLabel: 'mins',
      promoText: promoText,
      cravingHeading: cravingHeading,
      deliveryCard: deliveryCard
    };

    try {
      let res;
      try {
        res = await adminClient.post('/settings/home-page', payload);
      } catch (postErr) {
        res = await adminClient.put('/settings/home-page', payload);
      }

      const updated = res?.data?.data || payload;
      
      try {
        localStorage.setItem('pvp_home_config', JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('homePageConfigUpdated', { detail: updated }));
      } catch (_) {}

      toast.success(`Settings updated successfully!`);
    } catch (err) {
      console.error('Save failed:', err);
      toast.error('Failed to save delivery time');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveDeliveryCard = async () => {
    setIsSaving(true);
    const payload = {
      deliveryCard
    };

    try {
      let res;
      try {
        res = await adminClient.post('/settings/home-page', payload);
      } catch (postErr) {
        res = await adminClient.put('/settings/home-page', payload);
      }

      const updated = res?.data?.data || payload;
      
      try {
        localStorage.setItem('pvp_home_config', JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('homePageConfigUpdated', { detail: updated }));
      } catch (_) {}

      toast.success('Delivery Card settings updated successfully!');
    } catch (err) {
      console.error('Save failed:', err);
      toast.error('Failed to save delivery card settings');
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeliveryIconUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingDeliveryIcon(true);
    try {
      const res = await uploadAPI.uploadMedia(file);
      const url = res?.data?.data?.url || res?.data?.url;
      if (url) {
        setDeliveryCard(prev => ({ ...prev, iconUrl: url }));
        toast.success('Delivery icon uploaded successfully!');
      } else {
        toast.error('Failed to get uploaded icon URL');
      }
    } catch (err) {
      console.error('Delivery icon upload error:', err);
      toast.error('Failed to upload delivery icon');
    } finally {
      setIsUploadingDeliveryIcon(false);
      if (deliveryIconInputRef.current) deliveryIconInputRef.current.value = '';
    }
  };

  const handleBannerUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      toast.error('Only image and video files are supported.');
      return;
    }
    if (file.type.startsWith('image/') && !acceptImage(file)) {
      e.target.value = '';
      return;
    }

    setIsUploading(true);
    const formData = new FormData();
    formData.append('file', file);

    try {
      const res = await adminClient.post('/settings/home-page/banner', formData, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const updatedConfig = res?.data?.data;
      const newBanners = updatedConfig?.banners || [];
      setBanners(newBanners);
      
      try {
        localStorage.setItem('pvp_home_config', JSON.stringify(updatedConfig));
        window.dispatchEvent(new CustomEvent('homePageConfigUpdated', { detail: updatedConfig }));
      } catch (_) {}

      toast.success('Banner uploaded successfully!');
    } catch (err) {
      console.error('Banner upload failed:', err);
      toast.error(err?.response?.data?.message || 'Failed to upload banner');
    } finally {
      setIsUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleBannerDelete = async (publicId) => {
    if (!confirm('Are you sure you want to delete this banner?')) return;
    
    try {
      const res = await adminClient.delete(`/settings/home-page/banner/${encodeURIComponent(publicId)}`);
      const updatedConfig = res?.data?.data;
      const newBanners = updatedConfig?.banners || [];
      setBanners(newBanners);

      try {
        localStorage.setItem('pvp_home_config', JSON.stringify(updatedConfig));
        window.dispatchEvent(new CustomEvent('homePageConfigUpdated', { detail: updatedConfig }));
      } catch (_) {}

      toast.success('Banner deleted successfully!');
    } catch (err) {
      console.error('Banner deletion failed:', err);
      toast.error('Failed to delete banner');
    }
  };

  const handleBannerCategoryChange = async (publicId, targetCategoryId) => {
    const selectedCat = categories.find(c => 
      String(c.slug || '') === String(targetCategoryId) ||
      String(c.id || '') === String(targetCategoryId) ||
      String(c._id || '') === String(targetCategoryId) ||
      String(c.label || c.name || '').toLowerCase() === String(targetCategoryId || '').toLowerCase()
    );
    const catName = selectedCat ? (selectedCat.label || selectedCat.name || selectedCat.title || '') : '';
    const catIdOrSlug = selectedCat ? (selectedCat.slug || selectedCat.id || selectedCat._id || targetCategoryId) : '';

    const updatedBanners = banners.map(b => {
      if (b.publicId === publicId) {
        return {
          ...b,
          category: catIdOrSlug,
          categoryName: catName,
          link: catIdOrSlug ? `/user/menu?category=${encodeURIComponent(catIdOrSlug)}` : ''
        };
      }
      return b;
    });

    setBanners(updatedBanners);

    try {
      try {
        await adminClient.patch(`/settings/home-page/banner/${encodeURIComponent(publicId)}`, {
          category: catIdOrSlug,
          categoryName: catName,
          link: catIdOrSlug ? `/user/menu?category=${encodeURIComponent(catIdOrSlug)}` : ''
        });
      } catch {
        await adminClient.put('/settings/home-page', { banners: updatedBanners });
      }

      const currentConfig = JSON.parse(localStorage.getItem('pvp_home_config') || '{}');
      const updatedConfig = { ...currentConfig, banners: updatedBanners };
      localStorage.setItem('pvp_home_config', JSON.stringify(updatedConfig));
      window.dispatchEvent(new CustomEvent('homePageConfigUpdated', { detail: updatedConfig }));

      toast.success(catName ? `Banner linked to "${catName}" category!` : 'Category link removed');
    } catch (err) {
      console.error('Failed to update banner category:', err);
      toast.error('Failed to save category link');
    }
  };

  const handleSaveAllBanners = async () => {
    setIsSavingBanners(true);
    try {
      let res;
      try {
        res = await adminClient.put('/settings/home-page', { banners });
      } catch {
        res = await adminClient.post('/settings/home-page', { banners });
      }

      const updated = res?.data?.data?.banners || banners;
      setBanners(updated);

      try {
        const currentConfig = JSON.parse(localStorage.getItem('pvp_home_config') || '{}');
        const updatedConfig = { ...currentConfig, banners: updated };
        localStorage.setItem('pvp_home_config', JSON.stringify(updatedConfig));
        window.dispatchEvent(new CustomEvent('homePageConfigUpdated', { detail: updatedConfig }));
      } catch (_) {}

      toast.success('All banner settings saved successfully!');
    } catch (err) {
      console.error('Failed to save banners:', err);
      toast.error('Failed to save banners');
    } finally {
      setIsSavingBanners(false);
    }
  };

  // Order methods: load the rules (and the franchises and stores to choose from) from the server
  useEffect(() => {
    let cancelled = false;
    const listOf = (res) => {
      const d = res?.data?.data ?? res?.data;
      const arr = Array.isArray(d) ? d : (d && typeof d === 'object' ? (Object.values(d).find(Array.isArray) || []) : []);
      return arr.map((x) => ({ id: String(x._id || x.id), name: x.name || x.franchiseName || x.storeName || x.label || String(x._id || x.id) })).filter((x) => x.id);
    };
    (async () => {
      try {
        const res = await adminClient.get('/settings/order-methods');
        if (!cancelled) {
          setOrderMethods(res?.data?.data?.methods || []);
          setNearbyRadius(String(res?.data?.data?.nearbyStoreRadiusKm ?? 10));
          setMethodsState('ready');
        }
      } catch {
        if (!cancelled) setMethodsState('error');
      }
      const [fr, st] = await Promise.allSettled([adminClient.get('/food/admin/franchises'), adminClient.get('/food/admin/stores')]);
      if (cancelled) return;
      if (fr.status === 'fulfilled') setFranchiseOptions(listOf(fr.value));
      if (st.status === 'fulfilled') setStoreOptions(listOf(st.value));
      else {
        try { const r = await adminClient.get('/stores'); if (!cancelled) setStoreOptions(listOf(r)); } catch (_) {}
      }
    })();
    return () => { cancelled = true; };
  }, []);

  const updateMethod = (id, patch) => {
    setOrderMethods((list) => list.map((m) => (m.id === id ? { ...m, ...patch } : m)));
    setMethodsDirty(true);
  };

  const toggleInList = (id, field, value) => {
    setOrderMethods((list) => list.map((m) => {
      if (m.id !== id) return m;
      const has = (m[field] || []).includes(value);
      return { ...m, [field]: has ? m[field].filter((v) => v !== value) : [...(m[field] || []), value] };
    }));
    setMethodsDirty(true);
  };

  const addMethod = () => {
    const label = newMethodName.trim();
    if (!label) return;
    const flat = (v) => String(v).toLowerCase().replace(/[^a-z0-9]/g, '');
    if (orderMethods.some((m) => flat(m.label) === flat(label) || flat(m.id) === flat(label))) { toast.error('A method with this name already exists'); return; }
    setOrderMethods((list) => [...list, { id: '', label, icon: 'storefront', enabled: true, scope: 'all', franchiseIds: [], storeIds: [], custom: true, isNew: true, key: `new-${Date.now()}` }]);
    setNewMethodName('');
    setMethodsDirty(true);
  };

  const removeMethod = (m) => {
    if (m.isNew) { setOrderMethods((list) => list.filter((x) => x !== m)); return; } // never saved: nothing on the server
    setMethodToDelete(m);
  };

  const confirmDeleteMethod = async () => {
    const m = methodToDelete;
    if (!m) return;
    setIsDeletingMethod(true);
    try {
      await adminClient.delete(`/settings/order-methods/${m.id}`);
      setOrderMethods((list) => list.filter((x) => x.id !== m.id)); // other unsaved edits stay
      toast.success('Order method deleted');
      setMethodToDelete(null);
    } catch (err) {
      if (err?.response?.status === 404) { // already deleted elsewhere: the card was stale
        setOrderMethods((list) => list.filter((x) => x.id !== m.id));
        setMethodToDelete(null);
        toast.info('This order method was already deleted');
      } else {
        toast.error(err?.response?.data?.message || err?.response?.data?.error || 'Could not delete the order method');
      }
    } finally {
      setIsDeletingMethod(false);
    }
  };

  const handleSaveOrderMethods = async () => {
    setIsSavingMethods(true);
    try {
      const res = await adminClient.put('/settings/order-methods', { methods: orderMethods.map(({ isNew, key, ...m }) => m), nearbyStoreRadiusKm: Number(nearbyRadius) });
      setOrderMethods(res?.data?.data?.methods || orderMethods);
      setNearbyRadius(String(res?.data?.data?.nearbyStoreRadiusKm ?? nearbyRadius));
      setMethodsDirty(false);
      toast.success('Order methods saved');
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || 'Could not save the order methods');
    } finally {
      setIsSavingMethods(false);
    }
  };

  const handleSaveTrainConfig = async () => {
    try {
      const payload = { trainConfig };
      let res;
      try {
        res = await adminClient.post('/settings/home-page', payload);
      } catch {
        res = await adminClient.put('/settings/home-page', payload);
      }
      const updated = res?.data?.data || payload;
      try {
        localStorage.setItem('pvp_home_config', JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('homePageConfigUpdated', { detail: updated }));
      } catch (_) {}
      toast.success('Train delivery content updated successfully!');
    } catch(err) {
      toast.error('Failed to update train delivery content');
    }
  };

  const handleSaveAdPopup = async () => {
    setIsSaving(true);
    try {
      const payload = { adPopup };
      let res;
      try {
        res = await adminClient.post('/settings/home-page', payload);
      } catch {
        res = await adminClient.put('/settings/home-page', payload);
      }
      const updated = res?.data?.data || payload;
      try {
        localStorage.setItem('pvp_home_config', JSON.stringify(updated));
        window.dispatchEvent(new CustomEvent('homePageConfigUpdated', { detail: updated }));
      } catch (_) {}
      toast.success('Ad Popup settings saved!');
    } catch(err) {
      toast.error('Failed to save Ad Popup settings');
    } finally {
      setIsSaving(false);
    }
  };

  const handleAdPopupImageUpload = async (file) => {
    if (!acceptImage(file)) return;
    setIsUploadingDealImage(true);
    try {
      const res = await uploadAPI.uploadMedia(file);
      const url = res?.data?.data?.url || res?.data?.url;
      if (url) {
        setAdPopup(prev => ({ ...prev, imageUrl: url }));
        toast.success('Image uploaded successfully!');
      } else {
        toast.error('Failed to get uploaded image URL');
      }
    } catch (err) {
      toast.error('Failed to upload image');
    } finally {
      setIsUploadingDealImage(false);
    }
  };

  const handleSaveMenuFilters = async () => {
    setIsSaving(true);
    try {
      const payload = { menuFilters };
      let res;
      try {
        res = await adminClient.post('/settings/home-page', payload);
      } catch {
        res = await adminClient.put('/settings/home-page', payload);
      }
      const updated = res?.data?.data || payload;
      try {
        localStorage.setItem('pvp_menu_filters', JSON.stringify(menuFilters));
        window.dispatchEvent(new CustomEvent('pvp_menu_filters_changed', { detail: menuFilters }));
      } catch (_) {}
      toast.success('Menu filters updated successfully!');
    } catch (err) {
      console.error('Failed to save menu filters:', err);
      toast.error('Failed to save menu filters');
    } finally {
      setIsSaving(false);
    }
  };

  const handleNavIconUpload = async (file, index) => {
    if (!acceptImage(file)) return;
    setUploadingNavIconIdx(index);
    try {
      const res = await uploadAPI.uploadMedia(file);
      const url = res?.data?.data?.url || res?.data?.url;
      if (url) {
        setBottomNav(prev => {
          const updated = [...prev];
          updated[index] = { ...updated[index], iconUrl: url, iconType: 'image' };
          return updated;
        });
        toast.success('Nav icon image uploaded successfully!');
      } else {
        toast.error('Failed to get uploaded icon URL');
      }
    } catch (err) {
      console.error('Nav icon upload error:', err);
      toast.error('Failed to upload nav icon');
    } finally {
      setUploadingNavIconIdx(null);
      if (navIconFileInputRef.current) navIconFileInputRef.current.value = '';
    }
  };

  const handleMoveNav = (index, direction) => {
    const targetIdx = direction === 'up' ? index - 1 : index + 1;
    if (targetIdx < 0 || targetIdx >= bottomNav.length) return;
    const reordered = [...bottomNav];
    const [moved] = reordered.splice(index, 1);
    reordered.splice(targetIdx, 0, moved);
    // update sort orders
    const normalized = reordered.map((item, idx) => ({ ...item, sortOrder: idx + 1 }));
    setBottomNav(normalized);
  };

  const handleAddNavItem = () => {
    if (bottomNav.length >= 8) {
      toast.error('Maximum 8 navigation buttons allowed.');
      return;
    }
    const newId = `nav-${Date.now()}`;
    const newItem = {
      id: newId,
      label: 'New Link',
      icon: 'local_pizza',
      iconType: 'material',
      iconUrl: '',
      badge: '',
      link: '/user/menu',
      enabled: true,
      sortOrder: bottomNav.length + 1
    };
    setBottomNav(prev => [...prev, newItem]);
    toast.success('Added new navigation button. Remember to save!');
  };

  const handleDeleteNavItem = (index) => {
    if (bottomNav.length <= 2) {
      toast.error('At least 2 navigation buttons required.');
      return;
    }
    setBottomNav(prev => {
      const updated = prev.filter((_, i) => i !== index).map((item, i) => ({ ...item, sortOrder: i + 1 }));
      return updated;
    });
    toast.success('Removed navigation button.');
  };

  const handleSaveBottomNav = async () => {
    setIsSavingBottomNav(true);
    try {
      const payload = { bottomNav };
      let res;
      try {
        res = await adminClient.post('/settings/home-page', payload);
      } catch {
        res = await adminClient.put('/settings/home-page', payload);
      }
      localStorage.setItem('pvp_bottom_nav', JSON.stringify(bottomNav));
      try {
        const homeCfg = localStorage.getItem('pvp_home_config');
        const parsedHome = homeCfg ? JSON.parse(homeCfg) : {};
        parsedHome.bottomNav = bottomNav;
        localStorage.setItem('pvp_home_config', JSON.stringify(parsedHome));
        window.dispatchEvent(new Event('pvp_home_config_changed'));
        window.dispatchEvent(new CustomEvent('homePageConfigUpdated', { detail: { bottomNav } }));
      } catch (_) {}
      toast.success('Navbar menu buttons saved successfully!');
    } catch (err) {
      console.error('Failed to save navbar menu buttons:', err);
      toast.error('Failed to save navbar buttons');
    } finally {
      setIsSavingBottomNav(false);
    }
  };

  return (
    <div className="p-4 max-w-4xl mx-auto">

      {/* Tabs Navigation */}
      <div className="flex space-x-6 border-b border-zinc-200 dark:border-zinc-800 mb-6 overflow-x-auto hide-scrollbar">
        <button
          onClick={() => setActiveTab('general')}
          className={`pb-3 text-sm font-semibold transition-colors whitespace-nowrap ${activeTab === 'general' ? 'border-b-2 border-primary text-primary' : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-300'}`}
        >
          General Settings
        </button>

        <button
          onClick={() => setActiveTab('bottomNav')}
          className={`pb-3 text-sm font-semibold transition-colors whitespace-nowrap flex items-center gap-1.5 ${activeTab === 'bottomNav' ? 'border-b-2 border-primary text-primary' : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-300'}`}
        >
          <Compass className="w-4 h-4" />
          <span>Navbar Menu</span>
        </button>

        <button
          onClick={() => setActiveTab('adpopup')}
          className={`pb-3 text-sm font-semibold transition-colors whitespace-nowrap ${activeTab === 'adpopup' ? 'border-b-2 border-primary text-primary' : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-300'}`}
        >
          Ad Popup
        </button>
        <button
          onClick={() => setActiveTab('orderMethods')}
          className={`pb-3 text-sm font-semibold transition-colors whitespace-nowrap ${activeTab === 'orderMethods' ? 'border-b-2 border-primary text-primary' : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-300'}`}
        >
          Order Methods
        </button>
        <button
          onClick={() => setActiveTab('menuFilters')}
          className={`pb-3 text-sm font-semibold transition-colors whitespace-nowrap ${activeTab === 'menuFilters' ? 'border-b-2 border-primary text-primary' : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-300'}`}
        >
          Menu Filters
        </button>
        <button
          onClick={() => setActiveTab('searchConfig')}
          className={`pb-3 text-sm font-semibold transition-colors whitespace-nowrap ${activeTab === 'searchConfig' ? 'border-b-2 border-primary text-primary' : 'text-zinc-500 hover:text-zinc-700 dark:text-zinc-400 dark:hover:text-zinc-300'}`}
        >
          Search Overlay Config
        </button>
      </div>

      {activeTab === 'general' && (
        <div className="space-y-6">
      {/* Delivery Time Section */}
      <section className="space-y-3">
        <div>
          <h1 className="text-lg font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Home Page Configuration
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Set the estimated delivery time (in minutes) for the user app home page.
          </p>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300 w-32">Delivery Time:</span>
            <input
              type="number"
              min="1"
              max="180"
              value={deliveryMinutes}
              onChange={(e) => setDeliveryMinutes(e.target.value === '' ? '' : Number(e.target.value))}
              className="w-24 px-3 py-1.5 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              placeholder="Mins"
              disabled={isLoading}
            />
          </div>

          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300 w-32">Promo Text:</span>
            <input
              type="text"
              value={promoText}
              onChange={(e) => setPromoText(e.target.value.replace(/\$/g, '₹').replace(/\b[rR][sS]\b\.?\s?/g, '₹').replace(/\b[rR]upees?\b\s?/gi, '₹'))}
              className="flex-1 px-3 py-1.5 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              placeholder="e.g. LOWEST PRICES ONLY ON APP | FREE DELIVERY ABOVE ₹99"
              disabled={isLoading}
            />
          </div>

          <div className="flex items-center gap-3">
            <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300 w-32">Craving Heading:</span>
            <input
              type="text"
              value={cravingHeading}
              onChange={(e) => setCravingHeading(e.target.value)}
              className="flex-1 px-3 py-1.5 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary"
              placeholder="e.g. What are you craving for?"
              disabled={isLoading}
            />
          </div>

          <div className="pt-2">
            <button
              onClick={handleSaveDeliveryTime}
              disabled={isSaving || isLoading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary text-white rounded-md hover:bg-primary/90 disabled:opacity-50 text-sm font-medium"
            >
              <Save className="w-3.5 h-3.5" />
              {isSaving ? 'Saving...' : 'Save Settings'}
            </button>
          </div>
        </div>
      </section>

      {/* ── Dynamic Banners Section (Directly Below Delivery Time) ── */}
      <section className="space-y-4 pt-5 border-t border-zinc-200 dark:border-zinc-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <ImageIcon className="w-4 h-4 text-primary" />
                Dynamic Banners
              </h2>
              <span className="text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider bg-red-100 dark:bg-red-950/70 text-red-700 dark:text-red-400">
                {banners.length} {banners.length === 1 ? 'Banner' : 'Banners'}
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Upload images/videos for the main carousel and link each banner to a specific category tab.
            </p>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <input
              type="file"
              ref={fileInputRef}
              onChange={handleBannerUpload}
              accept="image/*,video/*,.mp4,.mov,.avi,.mkv"
              className="hidden"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isUploading}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-zinc-900 dark:bg-zinc-100 text-white dark:text-zinc-900 font-medium rounded-md hover:opacity-90 disabled:opacity-50 transition-opacity text-sm shadow-xs cursor-pointer"
            >
              {isUploading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Upload className="w-3.5 h-3.5" />
              )}
              {isUploading ? 'Uploading...' : 'Upload'}
            </button>
            <button
              type="button"
              onClick={handleSaveAllBanners}
              disabled={isSavingBanners || isLoading || banners.length === 0}
              className="flex items-center gap-1.5 px-3 py-1.5 bg-primary text-white font-medium rounded-md hover:bg-primary/90 disabled:opacity-50 transition-opacity text-sm shadow-xs cursor-pointer"
            >
              {isSavingBanners ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Save className="w-3.5 h-3.5" />
              )}
              {isSavingBanners ? 'Saving...' : 'Save Banners'}
            </button>
          </div>
        </div>

        <SpecBanner spec={BANNER_SPEC} />

        <div className="grid grid-cols-1 xl:grid-cols-[minmax(0,1fr)_260px] gap-5 items-start">
        {/* Banners Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 content-start min-w-0">
          {banners.map((banner, index) => {
            const bannerKey = banner.publicId || String(index);
            const isDropdownOpen = openBannerDropdownId === bannerKey;
            return (
              <div
                key={bannerKey}
                onClick={() => setPreviewBanner(index)}
                className={`rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-sm flex flex-col transition-all hover:shadow-md relative ${isDropdownOpen ? 'z-30' : 'z-10'}`}
              >
                {/* Media Preview Area with Aspect Ratio & Delete Button */}
                <div className="relative aspect-[3/2] w-full bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center overflow-hidden group rounded-t-xl">
                  {banner.resourceType === 'video' ? (
                    <video
                      src={banner.url}
                      className="w-full h-full object-cover"
                      controls
                      muted
                    />
                  ) : (
                    <img
                      src={banner.url}
                      alt="Banner Preview"
                      className="w-full h-full object-cover"
                    />
                  )}

                  {/* Badge: Image / Video */}
                  <div className="absolute top-2 left-2 px-2 py-0.5 rounded-md bg-black/70 text-white text-[10px] font-semibold backdrop-blur-xs flex items-center gap-1">
                    {banner.resourceType === 'video' ? (
                      <><Video className="w-3 h-3" /> Video</>
                    ) : (
                      <><ImageIcon className="w-3 h-3" /> Image</>
                    )}
                  </div>

                  {/* Delete button */}
                  <button
                    type="button"
                    onClick={() => handleBannerDelete(banner.publicId)}
                    title="Delete Banner"
                    className="absolute top-2 right-2 p-1.5 bg-red-600 hover:bg-red-700 text-white rounded-md opacity-90 hover:opacity-100 transition-all shadow-sm cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                {banner.resourceType !== 'video' && (
                  <FitBadge src={banner.url} spec={BANNER_SPEC} className="mx-3 mt-3" />
                )}

                {/* Category Linking Footer */}
                <div className="p-3 bg-zinc-50/70 dark:bg-zinc-900/90 border-t border-zinc-100 dark:border-zinc-800 flex-1 flex flex-col justify-between gap-2.5 rounded-b-xl">
                  <div>
                    <div className="flex items-center justify-between gap-1 mb-1.5">
                      <label className="text-[11px] font-bold text-zinc-700 dark:text-zinc-200 flex items-center gap-1">
                        <Compass className="w-3.5 h-3.5 text-primary" />
                        Link Category:
                      </label>
                      {banner.category ? (
                        <span className="text-[10px] font-bold text-emerald-700 dark:text-emerald-400 bg-emerald-100/80 dark:bg-emerald-950/80 px-1.5 py-0.5 rounded truncate max-w-[120px]">
                          ✓ {banner.categoryName || 'Linked'}
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-zinc-400">
                          All Menu
                        </span>
                      )}
                    </div>

                    <BannerCategorySelect
                      value={banner.category || ''}
                      categoryName={banner.categoryName || ''}
                      categories={categories}
                      isOpen={isDropdownOpen}
                      onToggle={() => setOpenBannerDropdownId(isDropdownOpen ? null : bannerKey)}
                      onClose={() => setOpenBannerDropdownId(null)}
                      onChange={(targetCatId) => handleBannerCategoryChange(banner.publicId, targetCatId)}
                    />
                  </div>

                  <div className="text-[10px] text-zinc-500 dark:text-zinc-400 leading-tight bg-white dark:bg-zinc-800/60 p-2 rounded border border-zinc-100 dark:border-zinc-800">
                    {banner.category ? (
                      <span className="text-emerald-700 dark:text-emerald-400 font-medium">
                        🎯 Tapping opens Menu at <strong>{banner.categoryName || banner.category}</strong> tab.
                      </span>
                    ) : (
                      <span>Tapping this banner opens the default Menu page.</span>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
          
          {banners.length === 0 && !isLoading && (
            <div className="col-span-full py-10 text-center rounded-xl border border-dashed border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-850">
              <ImageIcon className="w-8 h-8 text-zinc-400 mx-auto mb-2" />
              <p className="text-zinc-700 dark:text-zinc-300 font-semibold text-sm">No banners uploaded yet</p>
              <p className="text-zinc-400 text-xs mt-0.5">Click "Upload" above to add carousel banners with category links.</p>
            </div>
          )}
        </div>

        <aside className="xl:sticky xl:top-6 space-y-3">
          <h3 className="text-center text-sm font-semibold text-zinc-900 dark:text-zinc-100">Preview in app</h3>
          <BannerPreview banner={banners[previewBanner] || banners[0]} />
          <p className="text-center text-[11px] text-zinc-400">Click a banner to preview it.</p>
        </aside>
        </div>
      </section>

      {/* ── Delivery Card Above Navbar (Dynamic Promotion Strip) ── */}
      <section className="space-y-4 pt-5 border-t border-zinc-200 dark:border-zinc-800">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                <Bike className="w-4 h-4 text-primary" />
                Delivery Card Above Navbar
              </h2>
              <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${deliveryCard.enabled ? 'bg-emerald-100 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-400' : 'bg-zinc-100 dark:bg-zinc-800 text-zinc-500'}`}>
                {deliveryCard.enabled ? 'Active on App' : 'Disabled'}
              </span>
            </div>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Configure the floating delivery promotion card that appears directly above the bottom navigation bar.
            </p>
          </div>

          <label className="relative inline-flex items-center cursor-pointer select-none self-start sm:self-auto">
            <input
              type="checkbox"
              checked={deliveryCard.enabled}
              onChange={(e) => setDeliveryCard(prev => ({ ...prev, enabled: e.target.checked }))}
              className="sr-only peer"
            />
            <div className="w-11 h-6 bg-zinc-200 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-zinc-600 peer-checked:bg-primary"></div>
            <span className="ml-2 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
              {deliveryCard.enabled ? 'Enabled' : 'Disabled'}
            </span>
          </label>
        </div>

        {deliveryCard.enabled && (
          <div className="space-y-4 bg-zinc-50 dark:bg-zinc-900/60 p-4 rounded-xl border border-zinc-200/80 dark:border-zinc-800">
            {/* Title & Subtitle Inputs */}
            <div className="grid grid-cols-1 gap-3">
              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Card Title:
                </label>
                <input
                  type="text"
                  value={deliveryCard.title}
                  onChange={(e) => setDeliveryCard(prev => ({ ...prev, title: e.target.value }))}
                  className="w-full px-3 py-1.5 border border-zinc-200 dark:border-zinc-700 rounded-md text-sm bg-white dark:bg-zinc-900 focus:outline-none focus:ring-1 focus:ring-primary"
                  placeholder="e.g. Lowest Prices on Papa Veg Pizza App & Free Delivery"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                  Card Subtitle (supports bolding with **text**):
                </label>
                <input
                  type="text"
                  value={deliveryCard.subtitle}
                  onChange={(e) => setDeliveryCard(prev => ({
                    ...prev,
                    subtitle: e.target.value
                      .replace(/\$/g, '₹')
                      .replace(/\b[rR][sS]\b\.?\s?/g, '₹')
                      .replace(/\b[rR]upees?\b\s?/gi, '₹')
                  }))}
                  className="w-full px-3 py-1.5 border border-zinc-200 dark:border-zinc-700 rounded-md text-sm bg-white dark:bg-zinc-900 focus:outline-none focus:ring-1 focus:ring-primary"
                  placeholder="e.g. Add items worth ₹99 to get FREE delivery!"
                />
              </div>
            </div>

            {/* Icon Type Selection (Image vs Animation) */}
            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-2">
                Delivery Icon Mode:
              </label>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setDeliveryCard(prev => ({ ...prev, iconType: 'animation' }))}
                  className={`flex-1 py-2 px-3 rounded-lg border text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    deliveryCard.iconType === 'animation'
                      ? 'border-primary bg-primary/10 text-primary shadow-xs'
                      : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50'
                  }`}
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  Animation
                </button>

                <button
                  type="button"
                  onClick={() => setDeliveryCard(prev => ({ ...prev, iconType: 'image' }))}
                  className={`flex-1 py-2 px-3 rounded-lg border text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                    deliveryCard.iconType === 'image'
                      ? 'border-primary bg-primary/10 text-primary shadow-xs'
                      : 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-600 dark:text-zinc-300 hover:bg-zinc-50'
                  }`}
                >
                  <ImageIcon className="w-3.5 h-3.5" />
                  Image
                </button>
              </div>

              {/* Icon Mode Details */}
              {deliveryCard.iconType === 'animation' ? (
                <div className="mt-3 p-3 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Animation Source:
                    </span>
                    <span className="text-[11px] font-semibold text-primary">
                      {deliveryCard.iconUrl ? 'Custom Animation / GIF' : 'Built-in App Animated Scooter'}
                    </span>
                  </div>

                  <div className="flex gap-2 items-center">
                    <input
                      type="text"
                      value={deliveryCard.iconUrl || ''}
                      onChange={(e) => setDeliveryCard(prev => ({ ...prev, iconUrl: e.target.value }))}
                      placeholder="Leave empty for built-in animated scooter, or paste GIF / SVG / Lottie URL"
                      className="flex-1 px-3 py-1.5 border border-zinc-200 dark:border-zinc-700 rounded-md text-xs bg-zinc-50 dark:bg-zinc-800/50"
                    />
                    <input
                      type="file"
                      ref={deliveryIconInputRef}
                      onChange={handleDeliveryIconUpload}
                      accept="image/gif,image/webp,image/svg+xml,image/png"
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => deliveryIconInputRef.current?.click()}
                      disabled={isUploadingDeliveryIcon}
                      className="px-3 py-1.5 bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 rounded-md text-xs font-semibold hover:opacity-90 disabled:opacity-50 flex items-center gap-1"
                    >
                      {isUploadingDeliveryIcon ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                      Upload
                    </button>
                    {deliveryCard.iconUrl && (
                      <button
                        type="button"
                        onClick={() => setDeliveryCard(prev => ({ ...prev, iconUrl: '' }))}
                        className="px-2 py-1.5 text-xs text-red-500 hover:bg-red-50 dark:hover:bg-red-950/30 rounded-md"
                        title="Reset to built-in animated scooter"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400">
                    💡 The built-in animation features an animated Papa Veg delivery scooter with rotating radiant glow rays and spinning wheels in the app's brand theme.
                  </p>
                </div>
              ) : (
                <div className="mt-3 p-3 bg-white dark:bg-zinc-900 rounded-lg border border-zinc-200 dark:border-zinc-800 space-y-2.5">
                  <span className="block text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    Upload or Paste Image Icon URL:
                  </span>
                  <div className="flex gap-2 items-center">
                    <input
                      type="text"
                      value={deliveryCard.iconUrl || ''}
                      onChange={(e) => setDeliveryCard(prev => ({ ...prev, iconUrl: e.target.value }))}
                      placeholder="https://... or upload delivery icon"
                      className="flex-1 px-3 py-1.5 border border-zinc-200 dark:border-zinc-700 rounded-md text-xs bg-zinc-50 dark:bg-zinc-800/50"
                    />
                    <input
                      type="file"
                      ref={deliveryIconInputRef}
                      onChange={handleDeliveryIconUpload}
                      accept="image/*"
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => deliveryIconInputRef.current?.click()}
                      disabled={isUploadingDeliveryIcon}
                      className="px-3 py-1.5 bg-zinc-800 text-white dark:bg-zinc-200 dark:text-zinc-900 rounded-md text-xs font-semibold hover:opacity-90 disabled:opacity-50 flex items-center gap-1"
                    >
                      {isUploadingDeliveryIcon ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                      Upload
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Live Interactive Preview */}
            <div className="pt-2 border-t border-zinc-200 dark:border-zinc-800">
              <span className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1.5">
                Live Preview (App Theme):
              </span>
              <div className="max-w-md mx-auto p-2 bg-zinc-200/60 dark:bg-zinc-950 rounded-xl border border-dashed border-zinc-300 dark:border-zinc-800">
                <div className="w-full bg-[#FFFFFF] dark:bg-[#18181b] border border-zinc-200/90 dark:border-zinc-800 rounded-t-2xl px-3 py-2 flex items-center justify-between gap-2.5 shadow-sm">
                  <div className="shrink-0 flex items-center justify-center">
                    {deliveryCard.iconType === 'image' && deliveryCard.iconUrl ? (
                      <div className="relative w-12 h-12 flex items-center justify-center rounded-xl overflow-hidden bg-amber-50/60 dark:bg-amber-950/20">
                        <img
                          src={deliveryCard.iconUrl}
                          alt="Delivery"
                          className="w-10 h-10 object-contain drop-shadow-xs"
                        />
                      </div>
                    ) : deliveryCard.iconType === 'animation' && deliveryCard.iconUrl ? (
                      <div className="relative w-12 h-12 flex items-center justify-center">
                        <img
                          src={deliveryCard.iconUrl}
                          alt="Delivery Animation"
                          className="w-11 h-11 object-contain"
                        />
                      </div>
                    ) : (
                      <AnimatedDeliveryScooter />
                    )}
                  </div>

                  <div className="flex-1 min-w-0">
                    <h4 className="text-[12.5px] font-bold text-zinc-900 dark:text-white leading-tight tracking-tight truncate m-0">
                      {deliveryCard.title || 'Lowest Prices on Papa Veg Pizza App & Free Delivery'}
                    </h4>
                    <p className="text-[10.5px] text-zinc-600 dark:text-zinc-400 font-medium leading-snug mt-0.5 m-0 line-clamp-1">
                      {deliveryCard.subtitle || 'Add items worth ₹99 to get FREE delivery!'}
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Save Delivery Card Button */}
            <div className="pt-2 flex justify-end">
              <button
                type="button"
                onClick={handleSaveDeliveryCard}
                disabled={isSaving}
                className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white rounded-lg hover:bg-primary/90 disabled:opacity-50 text-xs font-bold transition-all shadow-sm cursor-pointer"
              >
                <Save className="w-3.5 h-3.5" />
                {isSaving ? 'Saving...' : 'Save Delivery Card'}
              </button>
            </div>
          </div>
        )}
      </section>


        </div>
      )}

      {activeTab === 'orderMethods' && (
        <div className="space-y-6">
      {/* Order Methods Section */}
      <section className="space-y-4 pt-4 border-t border-zinc-200 dark:border-zinc-800">
        <div>
          <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            Order Methods
          </h2>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Switch each order method on or off and choose where it is offered: all stores, the stores of chosen franchises, or chosen stores only. The customer app shows the methods that apply to the store serving the customer.
          </p>
        </div>
        {methodsState === 'loading' && <p className="text-xs text-zinc-500">Loading...</p>}
        {methodsState === 'error' && <p className="text-xs text-red-600">Could not load the order methods.</p>}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {orderMethods.map((method) => {
            const pickFranchises = method.scope === 'franchises';
            const pickStores = method.scope === 'stores';
            const options = pickFranchises ? franchiseOptions : storeOptions;
            const field = pickFranchises ? 'franchiseIds' : 'storeIds';
            return (
              <div key={method.id || method.key} className="p-4 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-white dark:bg-zinc-900 shadow-sm space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">{method.label}</span>
                  <div className="flex items-center gap-3">
                  <button type="button" onClick={() => removeMethod(method)} className="text-xs text-red-600 hover:underline bg-transparent border-0 cursor-pointer">Delete</button>
                  <button
                    type="button"
                    onClick={() => updateMethod(method.id, { enabled: !method.enabled })}
                    className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
                      method.enabled ? 'bg-green-500' : 'bg-zinc-300 dark:bg-zinc-700'
                    }`}
                  >
                    <span
                      className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                        method.enabled ? 'translate-x-6' : 'translate-x-1'
                      }`}
                    />
                  </button>
                  </div>
                </div>
                <div className={method.enabled ? '' : 'opacity-50 pointer-events-none'}>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Offered at</label>
                  <select
                    value={method.scope}
                    onChange={(e) => updateMethod(method.id, { scope: e.target.value })}
                    className="w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
                  >
                    <option value="all">All stores</option>
                    <option value="franchises">Stores of selected franchises</option>
                    <option value="stores">Selected stores only</option>
                  </select>
                  {(pickFranchises || pickStores) && (
                    <div className="mt-2 max-h-40 overflow-y-auto border rounded-md divide-y dark:border-zinc-700 dark:divide-zinc-700">
                      {options.length === 0 && <p className="p-2 text-xs text-zinc-500">No {pickFranchises ? 'franchises' : 'stores'} found.</p>}
                      {options.map((o) => (
                        <label key={o.id} className="flex items-center gap-2 px-3 py-1.5 text-xs cursor-pointer">
                          <input
                            type="checkbox"
                            checked={(method[field] || []).includes(o.id)}
                            onChange={() => toggleInList(method.id, field, o.id)}
                          />
                          <span className="truncate">{o.name}</span>
                        </label>
                      ))}
                    </div>
                  )}
                  {(pickFranchises || pickStores) && (method[field] || []).length === 0 && (
                    <p className="mt-1 text-xs text-amber-600">Choose at least one {pickFranchises ? 'franchise' : 'store'}, or this method cannot be saved.</p>
                  )}
                  <p className="mt-2 text-[11px] text-zinc-500">
                    {method.scope === 'all'
                      ? 'Every customer sees it.'
                      : 'Customers see it only when the store serving their location is one of these. Until their location is known it stays hidden.'}
                  </p>
                </div>
              </div>
            );
          })}
        </div>
        {methodToDelete && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 p-4" onClick={() => !isDeletingMethod && setMethodToDelete(null)}>
            <div className="w-full max-w-sm rounded-xl bg-white dark:bg-zinc-900 p-5 shadow-xl" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-base font-bold text-zinc-900 dark:text-zinc-100">Delete "{methodToDelete.label}"?</h3>
              <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
                Customers will no longer see this order method{methodToDelete.custom ? '.' : ' until you create it again.'}
              </p>
              <div className="mt-4 flex justify-end gap-2">
                <button type="button" disabled={isDeletingMethod} onClick={() => setMethodToDelete(null)} className="px-4 py-2 rounded-md border text-sm font-semibold cursor-pointer bg-transparent dark:border-zinc-700">Cancel</button>
                <button type="button" disabled={isDeletingMethod} onClick={confirmDeleteMethod} className="px-4 py-2 rounded-md bg-red-600 text-white text-sm font-semibold cursor-pointer border-0 disabled:opacity-50">{isDeletingMethod ? 'Deleting...' : 'Delete'}</button>
              </div>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center gap-2">
          <input
            value={newMethodName}
            onChange={(e) => setNewMethodName(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addMethod(); } }}
            maxLength={40}
            placeholder="New order method name"
            className="px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
          />
          <button
            type="button"
            onClick={addMethod}
            disabled={!newMethodName.trim() || orderMethods.length >= 12}
            className="px-4 py-2 rounded-md border border-primary text-primary text-sm font-semibold disabled:opacity-50 cursor-pointer bg-transparent"
          >
            + Create order method
          </button>
        </div>
        <div className="p-4 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-white dark:bg-zinc-900 shadow-sm max-w-md">
          <label className="block text-sm font-semibold text-zinc-900 dark:text-zinc-100 mb-1">Nearby stores radius (km)</label>
          <input
            type="number" min="1" max="200" step="0.5"
            value={nearbyRadius}
            onChange={(e) => { setNearbyRadius(e.target.value); setMethodsDirty(true); }}
            className="w-32 px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
          />
          <p className="mt-1 text-[11px] text-zinc-500">Customers see only stores within this distance of them (all franchises), 1 to 200 km.</p>
        </div>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleSaveOrderMethods}
            disabled={isSavingMethods || !methodsDirty}
            className="px-4 py-2 rounded-md bg-primary text-white text-sm font-semibold disabled:opacity-50 cursor-pointer border-0"
          >
            {isSavingMethods ? 'Saving...' : 'Save order methods'}
          </button>
          {methodsDirty && <span className="text-xs text-amber-600">Unsaved changes</span>}
        </div>
      </section>

      {/* Deliver on Train Section */}
      <section className="space-y-4 pt-4 border-t border-zinc-200 dark:border-zinc-800">
        <div 
          className="flex items-center justify-between cursor-pointer group"
          onClick={() => setIsTrainConfigOpen(!isTrainConfigOpen)}
        >
          <div>
            <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100 group-hover:text-primary transition-colors">
              Deliver on Train Content
            </h2>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Manage the content for the train delivery order method page.
            </p>
          </div>
          <button className="p-2 bg-zinc-100 dark:bg-zinc-800 rounded-full text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors">
            {isTrainConfigOpen ? <ChevronUp className="w-5 h-5" /> : <ChevronDown className="w-5 h-5" />}
          </button>
        </div>
        
        {isTrainConfigOpen && (
          <div className="space-y-4 bg-white dark:bg-zinc-900 p-4 border border-zinc-200 dark:border-zinc-800 rounded-lg shadow-sm animate-fadeIn">
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Banner Title</label>
              <input
                type="text"
                value={trainConfig.bannerTitle}
                onChange={e => setTrainConfig({ ...trainConfig, bannerTitle: e.target.value })}
                className="w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Banner Subtitle</label>
              <textarea
                value={trainConfig.bannerSubtitle}
                onChange={e => setTrainConfig({ ...trainConfig, bannerSubtitle: e.target.value })}
                className="w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
                rows="2"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">Form Title</label>
              <input
                type="text"
                value={trainConfig.formTitle}
                onChange={e => setTrainConfig({ ...trainConfig, formTitle: e.target.value })}
                className="w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2 flex justify-between items-center">
                <span>Terms & Conditions (Bullet point wise)</span>
                <button
                  type="button"
                  onClick={() => setTrainConfig(prev => ({ ...prev, terms: [...(prev.terms || []), ''] }))}
                  className="text-xs text-primary font-medium flex items-center gap-1 hover:underline"
                >
                  <Plus className="w-3 h-3" /> Add Point
                </button>
              </label>
              <div className="space-y-2">
                {(trainConfig.terms || []).map((term, index) => (
                  <div key={index} className="flex gap-2 items-start">
                    <span className="mt-2.5 text-zinc-400 text-[16px] leading-none">•</span>
                    <input
                      type="text"
                      value={term}
                      onChange={e => {
                        const newTerms = [...trainConfig.terms];
                        newTerms[index] = e.target.value;
                        setTrainConfig(prev => ({ ...prev, terms: newTerms }));
                      }}
                      className="flex-1 px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
                      placeholder="Enter term..."
                    />
                    <button
                      type="button"
                      onClick={() => {
                        const newTerms = trainConfig.terms.filter((_, i) => i !== index);
                        setTrainConfig(prev => ({ ...prev, terms: newTerms }));
                      }}
                      className="mt-1.5 p-1 text-zinc-400 hover:text-red-500 transition-colors bg-zinc-50 hover:bg-red-50 rounded-md"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {(!trainConfig.terms || trainConfig.terms.length === 0) && (
                  <p className="text-sm text-zinc-500 italic py-2">No terms added. Click "Add Point" to add one.</p>
                )}
              </div>
            </div>

            {/* FAQs Section */}
            <div className="pt-4 border-t border-zinc-100 dark:border-zinc-800">
              <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-2 flex justify-between items-center">
                <span>FAQs / T&Cs for Disclaimer Page</span>
                <button
                  type="button"
                  onClick={() => setTrainConfig(prev => ({ ...prev, faqs: [...(prev.faqs || []), { question: '', answer: '' }] }))}
                  className="text-xs text-primary font-medium flex items-center gap-1 hover:underline"
                >
                  <Plus className="w-3 h-3" /> Add FAQ
                </button>
              </label>
              <div className="space-y-4">
                {(trainConfig.faqs || []).map((faq, index) => (
                  <div key={index} className="flex gap-2 items-start bg-zinc-50 dark:bg-zinc-800/50 p-3 rounded-lg border border-zinc-100 dark:border-zinc-800">
                    <div className="flex-1 space-y-2">
                      <input
                        type="text"
                        value={faq.question}
                        onChange={e => {
                          const newFaqs = [...(trainConfig.faqs || [])];
                          newFaqs[index] = { ...newFaqs[index], question: e.target.value };
                          setTrainConfig(prev => ({ ...prev, faqs: newFaqs }));
                        }}
                        className="w-full px-3 py-2 border rounded-md text-sm font-medium focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
                        placeholder="Heading (e.g. Order Delivery)"
                      />
                      <textarea
                        value={faq.answer}
                        onChange={e => {
                          const newFaqs = [...(trainConfig.faqs || [])];
                          newFaqs[index] = { ...newFaqs[index], answer: e.target.value };
                          setTrainConfig(prev => ({ ...prev, faqs: newFaqs }));
                        }}
                        className="w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
                        placeholder="Details..."
                        rows="3"
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        const newFaqs = (trainConfig.faqs || []).filter((_, i) => i !== index);
                        setTrainConfig(prev => ({ ...prev, faqs: newFaqs }));
                      }}
                      className="p-1.5 text-zinc-400 hover:text-red-500 transition-colors bg-white hover:bg-red-50 rounded-md shadow-sm border border-zinc-200"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {(!trainConfig.faqs || trainConfig.faqs.length === 0) && (
                  <p className="text-sm text-zinc-500 italic py-2">No FAQs added. Click "Add FAQ" to add one.</p>
                )}
              </div>
            </div>
            <div className="flex justify-end">
              <button
                onClick={handleSaveTrainConfig}
                className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white rounded-md hover:bg-primary/90 transition-colors text-sm font-medium"
              >
                <Save className="w-4 h-4" /> Save Content
              </button>
            </div>
          </div>
        )}
      </section>
      
        </div>
      )}

      {activeTab === 'adpopup' && (
        <div className="space-y-6">
          <section className="space-y-4 pt-4 border-t border-zinc-200 dark:border-zinc-800">
            <div>
              <h2 className="text-base font-bold tracking-tight text-zinc-900 dark:text-zinc-100">Ad Popup Settings</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Configure the promotional popup that appears when the user app home page finishes loading.
              </p>
            </div>
            
            <SpecBanner spec={POPUP_SPEC} />

            <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_260px] gap-5 items-start">
            <div className="bg-white dark:bg-zinc-900 p-4 rounded-lg border border-zinc-200 dark:border-zinc-800 space-y-4 min-w-0">
              <div className="flex items-center gap-3">
                <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300 w-32">Enable Popup:</span>
                <button
                  onClick={() => setAdPopup(prev => ({ ...prev, enabled: !prev.enabled }))}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none ${
                    adPopup.enabled ? 'bg-green-500' : 'bg-zinc-300 dark:bg-zinc-700'
                  }`}
                >
                  <span className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${adPopup.enabled ? 'translate-x-6' : 'translate-x-1'}`} />
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-4">
                <div className="w-40 shrink-0 space-y-2">
                  <DropZone
                    src={adPopup.imageUrl}
                    alt="Ad popup"
                    onFile={handleAdPopupImageUpload}
                    className="w-full aspect-[4/5] rounded-xl"
                  />
                  <FitBadge src={adPopup.imageUrl} spec={POPUP_SPEC} />
                </div>
                <div className="flex-1 min-w-0 space-y-1.5">
                  <span className="block text-sm font-medium text-zinc-700 dark:text-zinc-300">Popup image</span>
                  <p className="text-xs text-zinc-500">Upload or drop a file, or paste an image link.</p>
                  <input
                    type="text"
                    value={adPopup.imageUrl}
                    onChange={e => setAdPopup(prev => ({ ...prev, imageUrl: e.target.value }))}
                    className="w-full px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
                    placeholder="https://..."
                  />
                  {isUploadingAdImage && (
                    <p className="flex items-center gap-1.5 text-xs text-zinc-500"><Loader2 className="w-3.5 h-3.5 animate-spin" /> Uploading...</p>
                  )}
                </div>
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300 w-32">Deep Link:</span>
                <input
                  type="text"
                  value={adPopup.link}
                  onChange={e => setAdPopup(prev => ({ ...prev, link: e.target.value }))}
                  className="flex-1 min-w-0 px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
                  placeholder="/food/user/product/..."
                />
              </div>

              <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-3">
                <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300 w-32">Frequency Rule:</span>
                <select
                  value={adPopup.frequencyRule}
                  onChange={e => setAdPopup(prev => ({ ...prev, frequencyRule: e.target.value }))}
                  className="flex-1 min-w-0 px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
                >
                  <option value="once_per_session">Once per session</option>
                  <option value="once_per_day">Once per day</option>
                  <option value="every_launch">Every launch</option>
                </select>
              </div>

              <div className="flex flex-wrap gap-4">
                <div className="flex-1 min-w-[300px] flex items-center gap-3">
                  <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300 w-32">Start Date:</span>
                  <input
                    type="datetime-local"
                    value={adPopup.startDate}
                    onChange={e => setAdPopup(prev => ({ ...prev, startDate: e.target.value }))}
                    className="flex-1 min-w-0 px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
                  />
                </div>
                <div className="flex-1 min-w-[300px] flex items-center gap-3">
                  <span className="text-sm font-medium text-zinc-700 dark:text-zinc-300 w-32">End Date:</span>
                  <input
                    type="datetime-local"
                    value={adPopup.endDate}
                    onChange={e => setAdPopup(prev => ({ ...prev, endDate: e.target.value }))}
                    className="flex-1 min-w-0 px-3 py-2 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-700"
                  />
                </div>
              </div>
              
              <div className="pt-4 flex justify-end">
                <button
                  onClick={handleSaveAdPopup}
                  disabled={isSaving}
                  className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white rounded-md hover:bg-primary/90 transition-colors text-sm font-medium"
                >
                  <Save className="w-4 h-4" /> Save Popup Settings
                </button>
              </div>
            </div>

            <aside className="lg:sticky lg:top-6 space-y-3">
              <h3 className="text-center text-sm font-semibold text-zinc-900 dark:text-zinc-100">Preview in app</h3>
              <PopupPreview src={adPopup.imageUrl} />
            </aside>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'menuFilters' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-5 shadow-xs space-y-6">
            <div>
              <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100">Menu Header Filters & Sorting</h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                Configure the dynamic filter pill buttons (Veg Only and Sort By) displayed on the user menu screen (<code className="text-primary font-mono text-[11px]">/user/menu</code>).
              </p>
            </div>

            {/* Veg Only Filter Configuration */}
            <div className="p-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-850/50 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-2">
                    <span className="w-3.5 h-3.5 border border-green-600 p-[1.5px] rounded-[3px] flex items-center justify-center bg-transparent">
                      <span className="w-1.5 h-1.5 rounded-full bg-green-600 block" />
                    </span>
                    Veg Only Filter Button
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Controls whether users see the "Veg Only" toggle pill on the menu screen.
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={menuFilters.vegOnly?.enabled ?? true}
                    onChange={(e) =>
                      setMenuFilters(prev => ({
                        ...prev,
                        vegOnly: { ...prev.vegOnly, enabled: e.target.checked }
                      }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-zinc-200 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-primary"></div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-zinc-200 dark:border-zinc-700/60">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Button Display Label
                  </label>
                  <input
                    type="text"
                    value={menuFilters.vegOnly?.label || 'Veg Only'}
                    onChange={(e) =>
                      setMenuFilters(prev => ({
                        ...prev,
                        vegOnly: { ...prev.vegOnly, label: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-1.5 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-750"
                    placeholder="e.g. Veg Only"
                  />
                </div>
                <div className="flex flex-col justify-end">
                  <label className="flex items-center gap-2 cursor-pointer pb-2">
                    <input
                      type="checkbox"
                      checked={menuFilters.vegOnly?.defaultActive ?? true}
                      onChange={(e) =>
                        setMenuFilters(prev => ({
                          ...prev,
                          vegOnly: { ...prev.vegOnly, defaultActive: e.target.checked }
                        }))
                      }
                      className="w-4 h-4 rounded text-primary focus:ring-primary dark:bg-zinc-800"
                    />
                    <span className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                      Default Active by Default (Checked on page load)
                    </span>
                  </label>
                </div>
              </div>
            </div>

            {/* Sort By Filter Configuration */}
            <div className="p-4 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50/50 dark:bg-zinc-850/50 space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-semibold text-zinc-800 dark:text-zinc-200 flex items-center gap-2">
                    <span className="text-xs px-1.5 py-0.5 rounded bg-zinc-200 dark:bg-zinc-700 text-zinc-700 dark:text-zinc-300 font-mono">↕</span>
                    Sort By Button & Dropdown
                  </h3>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
                    Controls the sort dropdown button (Price: Low to High, Price: High to Low, Rating, Recommended).
                  </p>
                </div>
                <label className="relative inline-flex items-center cursor-pointer">
                  <input
                    type="checkbox"
                    checked={menuFilters.sortBy?.enabled ?? true}
                    onChange={(e) =>
                      setMenuFilters(prev => ({
                        ...prev,
                        sortBy: { ...prev.sortBy, enabled: e.target.checked }
                      }))
                    }
                    className="sr-only peer"
                  />
                  <div className="w-11 h-6 bg-zinc-200 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all dark:border-gray-600 peer-checked:bg-primary"></div>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2 border-t border-zinc-200 dark:border-zinc-700/60">
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Button Display Label
                  </label>
                  <input
                    type="text"
                    value={menuFilters.sortBy?.label || 'Sort by'}
                    onChange={(e) =>
                      setMenuFilters(prev => ({
                        ...prev,
                        sortBy: { ...prev.sortBy, label: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-1.5 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-750"
                    placeholder="e.g. Sort by"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-zinc-700 dark:text-zinc-300 mb-1">
                    Default Sort Ordering
                  </label>
                  <select
                    value={menuFilters.sortBy?.defaultOption || 'default'}
                    onChange={(e) =>
                      setMenuFilters(prev => ({
                        ...prev,
                        sortBy: { ...prev.sortBy, defaultOption: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-1.5 border rounded-md text-sm focus:outline-none focus:ring-1 focus:ring-primary dark:bg-zinc-800 dark:border-zinc-750"
                  >
                    <option value="default">Recommended (Default)</option>
                    <option value="price_asc">Price: Low to High</option>
                    <option value="price_desc">Price: High to Low</option>
                    <option value="rating">Rating: High to Low</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Save Button */}
            <div className="pt-2 flex justify-end">
              <button
                onClick={handleSaveMenuFilters}
                disabled={isSaving}
                className="flex items-center gap-1.5 px-4 py-2 bg-primary text-white rounded-md hover:bg-primary/90 transition-colors text-sm font-medium disabled:opacity-50"
              >
                <Save className="w-4 h-4" />
                {isSaving ? 'Saving...' : 'Save Menu Filter Settings'}
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Hidden File Input for Nav Icon Upload */}
      <input
        ref={navIconFileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file && activeUploadIndex !== null) {
            handleNavIconUpload(file, activeUploadIndex);
          }
          e.target.value = '';
        }}
      />

      {/* ── Bottom Navigation Bar Configuration Tab (Matching Domino's screenshot) ── */}
      {activeTab === 'bottomNav' && (
        <div className="space-y-6">
          <section className="bg-white dark:bg-zinc-900 rounded-xl p-3 sm:p-5 border border-zinc-200 dark:border-zinc-800 shadow-sm space-y-6">
            
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-zinc-100 dark:border-zinc-800">
              <div>
                <h2 className="text-base font-bold text-zinc-900 dark:text-zinc-100 flex items-center gap-2">
                  <Compass className="w-5 h-5 text-primary" />
                  Bottom Navigation Bar Menu Buttons
                </h2>
                <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1 max-w-2xl">
                  Configure the dynamic bottom navigation buttons displayed on the user app home page (<code className="text-primary font-mono text-[11px]">/user</code>). Change button names, icons (Material Symbols or custom uploaded images), notification badges (e.g. "NEW"), and target routes.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleAddNavItem}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-800 dark:text-zinc-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  Add Button
                </button>

                <button
                  type="button"
                  onClick={handleSaveBottomNav}
                  disabled={isSavingBottomNav}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 bg-primary hover:bg-primary/90 text-white rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer disabled:opacity-50"
                >
                  {isSavingBottomNav ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      Saving...
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      Save Navigation Bar
                    </>
                  )}
                </button>
              </div>
            </div>

            {/* Live Interactive Mobile Preview (Matching Image) */}
            <div className="bg-zinc-100/80 dark:bg-zinc-950 p-4 rounded-2xl border border-zinc-200/80 dark:border-zinc-800/80">
              <div className="text-[11px] font-bold uppercase tracking-wider text-zinc-500 dark:text-zinc-400 mb-2.5 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-primary" />
                Live User App Preview
              </div>

              {/* Delivery card strip preview */}
              <div className="max-w-md mx-auto bg-white dark:bg-zinc-900 rounded-2xl shadow-md overflow-hidden border border-zinc-200/90 dark:border-zinc-800">
                <div className="px-3 py-2 bg-gradient-to-r from-red-50 to-orange-50 dark:from-zinc-800 dark:to-zinc-850 border-b border-zinc-100 dark:border-zinc-800 flex items-center justify-between text-[11px] font-medium text-zinc-700 dark:text-zinc-300">
                  <div className="flex items-center gap-1.5 truncate">
                    <Bike className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span className="truncate">{deliveryCard.subtitle || "Add items worth ₹99 to get FREE delivery!"}</span>
                  </div>
                </div>

                {/* Navbar Bar Strip Preview */}
                <div className="h-[62px] bg-white dark:bg-[#121212] flex items-center justify-around px-1 select-none">
                  {bottomNav.filter(item => item.enabled !== false).map((item, idx) => {
                    const isFirst = idx === 0;
                    return (
                      <div
                        key={item.id || idx}
                        className="flex-1 flex flex-col items-center justify-center relative py-1 px-0.5"
                      >
                        {item.badge && (
                          <span className="absolute -top-1.5 left-1/2 -translate-x-1/2 bg-[#E53935] text-white text-[7.5px] font-black px-1.5 py-[1px] rounded-full uppercase tracking-tighter leading-none scale-90 shadow-2xs">
                            {item.badge}
                          </span>
                        )}

                        <div className="relative flex items-center justify-center h-7 w-auto min-w-[26px] max-w-[40px] mb-0.5">
                          {item.iconType === 'image' && item.iconUrl ? (
                            <img src={item.iconUrl} alt={item.label} className="h-7 w-auto max-w-[38px] object-contain drop-shadow-[0_1px_2px_rgba(0,0,0,0.06)]" style={{ imageRendering: '-webkit-optimize-contrast' }} />
                          ) : (
                            <span 
                              className={`material-symbols-outlined text-[22px] ${isFirst ? 'text-[#E53935]' : 'text-zinc-500 dark:text-zinc-400'}`}
                              style={isFirst ? { fontVariationSettings: "'FILL' 1" } : { fontVariationSettings: "'FILL' 0" }}
                            >
                              {item.icon || 'local_pizza'}
                            </span>
                          )}
                        </div>

                        <span className={`text-[9.5px] leading-none truncate max-w-[56px] ${isFirst ? 'font-bold text-[#E53935]' : 'font-medium text-zinc-500 dark:text-zinc-400'}`}>
                          {item.label}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>

            <SpecBanner spec={NAV_ICON_SPEC} />

            {/* List of Navigation Button Editors */}
            <div className="space-y-4 pt-2">
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="text-xs font-bold text-zinc-800 dark:text-zinc-200">
                  Configured Navigation Buttons ({bottomNav.length})
                </span>
                <span className="text-[11px] text-zinc-400">
                  Tip: Reorder buttons with Up/Down arrows to change their positions
                </span>
              </div>

              <div className="space-y-3.5">
                {bottomNav.map((item, index) => {
                  return (
                    <div
                      key={item.id || index}
                      className={`p-3 sm:p-4 rounded-xl border transition-all ${
                        item.enabled !== false
                          ? 'bg-zinc-50/70 dark:bg-zinc-900/60 border-zinc-200 dark:border-zinc-800'
                          : 'bg-zinc-100/50 dark:bg-zinc-950/40 border-dashed border-zinc-300 dark:border-zinc-800 opacity-75'
                      }`}
                    >
                      {/* Item Top Bar */}
                      <div className="flex flex-wrap items-center justify-between gap-2 pb-3 mb-3 border-b border-zinc-200/80 dark:border-zinc-800">
                        <div className="flex items-center gap-2">
                          <span className="w-6 h-6 rounded-full bg-primary/10 text-primary font-bold text-xs flex items-center justify-center">
                            {index + 1}
                          </span>
                          <span className="font-bold text-sm text-zinc-900 dark:text-zinc-100">
                            {item.label || `Button ${index + 1}`}
                          </span>
                          <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider ${
                            item.enabled !== false
                              ? 'bg-emerald-100 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-400'
                              : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-500'
                          }`}>
                            {item.enabled !== false ? 'Active' : 'Disabled'}
                          </span>
                        </div>

                        <div className="flex items-center gap-2">
                          {/* Reorder Up */}
                          <button
                            type="button"
                            disabled={index === 0}
                            onClick={() => handleMoveNav(index, 'up')}
                            className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 disabled:opacity-30 cursor-pointer"
                            title="Move button left / up"
                          >
                            <ArrowUp className="w-4 h-4" />
                          </button>

                          {/* Reorder Down */}
                          <button
                            type="button"
                            disabled={index === bottomNav.length - 1}
                            onClick={() => handleMoveNav(index, 'down')}
                            className="p-1 rounded hover:bg-zinc-200 dark:hover:bg-zinc-800 text-zinc-500 disabled:opacity-30 cursor-pointer"
                            title="Move button right / down"
                          >
                            <ArrowDown className="w-4 h-4" />
                          </button>

                          {/* Enable/Disable Toggle */}
                          <label className="relative inline-flex items-center cursor-pointer select-none ml-2">
                            <input
                              type="checkbox"
                              checked={item.enabled !== false}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setBottomNav(prev => {
                                  const updated = [...prev];
                                  updated[index] = { ...updated[index], enabled: checked };
                                  return updated;
                                });
                              }}
                              className="sr-only peer"
                            />
                            <div className="w-9 h-5 bg-zinc-200 peer-focus:outline-none rounded-full peer dark:bg-zinc-700 peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-zinc-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-primary"></div>
                          </label>

                          {/* Delete Button */}
                          {bottomNav.length > 2 && (
                            <button
                              type="button"
                              onClick={() => handleDeleteNavItem(index)}
                              className="p-1 text-zinc-400 hover:text-red-500 transition-colors ml-1 cursor-pointer"
                              title="Delete button"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Inputs Grid */}
                      <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-3.5">
                        
                        {/* 1. Button Label */}
                        <div>
                          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                            Button Label (Name):
                          </label>
                          <input
                            type="text"
                            value={item.label}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBottomNav(prev => {
                                const updated = [...prev];
                                updated[index] = { ...updated[index], label: val };
                                return updated;
                              });
                            }}
                            className="w-full px-3 py-1.5 border border-zinc-200 dark:border-zinc-700 rounded-md text-sm bg-white dark:bg-zinc-900 focus:outline-none focus:ring-1 focus:ring-primary"
                            placeholder="e.g. Menu, Reorder, Big Big"
                          />
                        </div>

                        {/* 2. Badge (Optional, e.g. "NEW") */}
                        <div>
                          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                            Badge Text (Optional):
                          </label>
                          <input
                            type="text"
                            value={item.badge || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBottomNav(prev => {
                                const updated = [...prev];
                                updated[index] = { ...updated[index], badge: val };
                                return updated;
                              });
                            }}
                            className="w-full px-3 py-1.5 border border-zinc-200 dark:border-zinc-700 rounded-md text-sm bg-white dark:bg-zinc-900 focus:outline-none focus:ring-1 focus:ring-primary"
                            placeholder="e.g. NEW, HOT, or leave empty"
                          />
                        </div>

                        {/* 3. Link / Destination Route */}
                        <div className="min-w-0 md:col-span-2 2xl:col-span-1">
                          <label className="block text-xs font-semibold text-zinc-700 dark:text-zinc-300 mb-1">
                            Target Link / Route:
                          </label>
                          <input
                            type="text"
                            value={item.link || ''}
                            onChange={(e) => {
                              const val = e.target.value;
                              setBottomNav(prev => {
                                const updated = [...prev];
                                updated[index] = { ...updated[index], link: val };
                                return updated;
                              });
                            }}
                            className="w-full px-3 py-1.5 border border-zinc-200 dark:border-zinc-700 rounded-md text-sm bg-white dark:bg-zinc-900 focus:outline-none focus:ring-1 focus:ring-primary"
                            placeholder="e.g. /user/menu?category=wow-4-in-1-pizza"
                          />

                          {/* Quick Route Presets */}
                          <div className="flex flex-wrap items-center gap-1 mt-1.5">
                            <span className="text-[10px] text-zinc-400 font-medium mr-1">Routes:</span>
                            {[
                              { label: 'Menu', route: '/user/menu' },
                              { label: 'Orders', route: '/user/order-history' },
                              { label: 'Bulk Order', route: '/user/bulk-order' },
                              { label: 'Combos', route: '/user/offers' },
                              { label: 'Rewards', route: '/user/rewards' },
                              { label: 'Wallet', route: '/user/wallet' },
                              { label: 'Cart', route: '/user/cart' }
                            ].map(preset => (
                              <button
                                key={preset.route}
                                type="button"
                                onClick={() => {
                                  setBottomNav(prev => {
                                    const updated = [...prev];
                                    updated[index] = { ...updated[index], link: preset.route };
                                    return updated;
                                  });
                                }}
                                className={`text-[10px] px-1.5 py-0.5 rounded transition-colors cursor-pointer ${
                                  item.link === preset.route
                                    ? 'bg-primary text-white font-semibold'
                                    : 'bg-zinc-200/70 hover:bg-zinc-300 dark:bg-zinc-800 dark:hover:bg-zinc-700 text-zinc-700 dark:text-zinc-300'
                                }`}
                              >
                                {preset.label}
                              </button>
                            ))}
                          </div>

                          {/* Dynamic Menu Category Link Selector */}
                          <div className="mt-2.5 pt-2 border-t border-zinc-100 dark:border-zinc-800/80">
                            <label className="block text-[11px] font-semibold text-zinc-600 dark:text-zinc-400 mb-1">
                              Link to Menu Category (Dynamic):
                            </label>
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex w-full min-w-0 flex-1 sm:min-w-[220px] [&>*]:min-w-0">
                              <NavCategorySelect
                                value={item.link || ''}
                                categories={categories}
                                isOpen={openNavCategoryDropdownIndex === index}
                                onToggle={() => setOpenNavCategoryDropdownIndex(prev => prev === index ? null : index)}
                                onClose={() => setOpenNavCategoryDropdownIndex(null)}
                                onChange={(newRoute) => {
                                  setBottomNav(prev => {
                                    const updated = [...prev];
                                    updated[index] = { ...updated[index], link: newRoute };
                                    return updated;
                                  });
                                }}
                              />
                              </div>

                              {/* Highlight shortcut for Wow 4 in 1 pizza */}
                              {(() => {
                                const fourInOne = categories.find(c => {
                                  const clean = String(c.label || c.name || c.slug || '').toLowerCase().replace(/[^a-z0-9]/g, '');
                                  return clean.includes('4in1') || (clean.includes('wow') && clean.includes('4'));
                                });
                                const fourInOneSlug = fourInOne ? (fourInOne.slug || fourInOne.id || 'wow-4-in-1-pizza') : 'wow-4-in-1-pizza';
                                const fourInOneRoute = `/user/menu?category=${fourInOneSlug}`;
                                const isSelected = item.link === fourInOneRoute || (item.link && (item.link.includes('4-in-1') || item.link.includes('wow') || item.link.includes('4in1')));

                                return (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setBottomNav(prev => {
                                        const updated = [...prev];
                                        updated[index] = { ...updated[index], link: fourInOneRoute };
                                        return updated;
                                      });
                                    }}
                                    className={`px-2.5 py-1 rounded text-xs font-bold transition-all cursor-pointer max-w-full flex items-center gap-1 border ${
                                      isSelected
                                        ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                                        : 'bg-rose-50 text-rose-700 hover:bg-rose-100 dark:bg-rose-950/40 dark:text-rose-300 border-rose-200 dark:border-rose-900/60'
                                    }`}
                                  >
                                    🍕 {fourInOne?.label || 'Wow! 4 in 1 pizza'}
                                  </button>
                                );
                              })()}
                            </div>
                          </div>
                        </div>

                      </div>

                      {/* Icon Configuration Row */}
                      <div className="mt-3.5 pt-3 border-t border-zinc-200/70 dark:border-zinc-800">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-2">
                          <label className="text-xs font-semibold text-zinc-700 dark:text-zinc-300">
                            Button Icon Mode:
                          </label>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setBottomNav(prev => {
                                  const updated = [...prev];
                                  updated[index] = { ...updated[index], iconType: 'material' };
                                  return updated;
                                });
                              }}
                              className={`px-2.5 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
                                item.iconType !== 'image'
                                  ? 'bg-primary text-white shadow-2xs'
                                  : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              Material Icon
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setBottomNav(prev => {
                                  const updated = [...prev];
                                  updated[index] = { ...updated[index], iconType: 'image' };
                                  return updated;
                                });
                              }}
                              className={`px-2.5 py-1 rounded text-xs font-semibold transition-all cursor-pointer ${
                                item.iconType === 'image'
                                  ? 'bg-primary text-white shadow-2xs'
                                  : 'bg-zinc-200 dark:bg-zinc-800 text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              Custom Image
                            </button>
                          </div>
                        </div>

                        {item.iconType === 'image' ? (
                          /* Custom Image Mode */
                          <div className="flex flex-wrap items-center gap-3 bg-white dark:bg-zinc-900 p-2.5 rounded-lg border border-zinc-200 dark:border-zinc-700">
                            {/* Preview Thumbnail */}
                            <div className="w-12 h-12 rounded-lg bg-white border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0 overflow-hidden">
                              {item.iconUrl ? (
                                <img src={item.iconUrl} alt="Icon" className="w-full h-full object-contain p-1" />
                              ) : (
                                <ImageIcon className="w-5 h-5 text-zinc-400" />
                              )}
                            </div>

                            {/* URL input */}
                            <div className="flex-1 min-w-[180px]">
                              <input
                                type="text"
                                value={item.iconUrl || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setBottomNav(prev => {
                                    const updated = [...prev];
                                    updated[index] = { ...updated[index], iconUrl: val };
                                    return updated;
                                  });
                                }}
                                className="w-full px-3 py-1.5 border border-zinc-200 dark:border-zinc-700 rounded-md text-xs bg-white dark:bg-zinc-900 focus:outline-none focus:ring-1 focus:ring-primary"
                                placeholder="Paste image URL or click Upload"
                              />
                            </div>

                            {/* Upload Button */}
                            <button
                              type="button"
                              onClick={() => {
                                setActiveUploadIndex(index);
                                navIconFileInputRef.current?.click();
                              }}
                              disabled={uploadingNavIconIdx === index}
                              className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-900 text-white rounded-md text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer shrink-0 disabled:opacity-50"
                            >
                              {uploadingNavIconIdx === index ? (
                                <>
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                  Uploading...
                                </>
                              ) : (
                                <>
                                  <Upload className="w-3.5 h-3.5" />
                                  Upload Image
                                </>
                              )}
                            </button>
                            {item.iconUrl && <FitBadge src={item.iconUrl} spec={NAV_ICON_SPEC} className="w-full" />}
                          </div>
                        ) : (
                          /* Material Icon Mode */
                          <div className="space-y-2">
                            <div className="flex items-center gap-2">
                              {/* Live icon preview */}
                              <div className="w-10 h-10 rounded-lg bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-700 flex items-center justify-center shrink-0">
                                <span className="material-symbols-outlined text-[24px] text-primary">
                                  {item.icon || 'local_pizza'}
                                </span>
                              </div>

                              <input
                                type="text"
                                value={item.icon || ''}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setBottomNav(prev => {
                                    const updated = [...prev];
                                    updated[index] = { ...updated[index], icon: val };
                                    return updated;
                                  });
                                }}
                                className="flex-1 min-w-0 px-3 py-1.5 border border-zinc-200 dark:border-zinc-700 rounded-md text-sm bg-white dark:bg-zinc-900 focus:outline-none focus:ring-1 focus:ring-primary"
                                placeholder="e.g. local_pizza, shopping_bag, lunch_dining"
                              />
                            </div>

                            {/* Quick Select Chips */}
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] text-zinc-400 font-medium mr-1">Popular icons:</span>
                              {[
                                { name: 'local_pizza', label: 'Pizza' },
                                { name: 'shopping_bag', label: 'Bag' },
                                { name: 'lunch_dining', label: 'Combos' },
                                { name: 'stars', label: 'Rewards' },
                                { name: 'fastfood', label: 'Fast Food' },
                                { name: 'receipt_long', label: 'Orders' },
                                { name: 'loyalty', label: 'Loyalty' },
                                { name: 'redeem', label: 'Gifts' },
                                { name: 'wallet', label: 'Wallet' },
                                { name: 'favorite', label: 'Favorites' },
                                { name: 'local_offer', label: 'Offers' }
                              ].map(chip => (
                                <button
                                  key={chip.name}
                                  type="button"
                                  onClick={() => {
                                    setBottomNav(prev => {
                                      const updated = [...prev];
                                      updated[index] = { ...updated[index], icon: chip.name };
                                      return updated;
                                    });
                                  }}
                                  className={`inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded-full border transition-all cursor-pointer ${
                                    item.icon === chip.name
                                      ? 'bg-primary/10 border-primary text-primary font-bold'
                                      : 'bg-white dark:bg-zinc-800 border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300 hover:border-zinc-400'
                                  }`}
                                >
                                  <span className="material-symbols-outlined text-[13px]">{chip.name}</span>
                                  <span>{chip.label}</span>
                                </button>
                              ))}
                            </div>
                          </div>
                        )}

                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Bottom Actions */}
            <div className="pt-4 border-t border-zinc-200 dark:border-zinc-800 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleAddNavItem}
                className="inline-flex items-center gap-1.5 px-4 py-2 border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-700 dark:text-zinc-200 rounded-lg text-xs font-semibold transition-colors cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                Add Another Button
              </button>

              <button
                type="button"
                onClick={handleSaveBottomNav}
                disabled={isSavingBottomNav}
                className="inline-flex items-center gap-2 px-5 py-2.5 bg-primary hover:bg-primary/90 text-white rounded-lg text-sm font-bold transition-all shadow-md cursor-pointer disabled:opacity-50"
              >
                {isSavingBottomNav ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    Saving Navigation Bar...
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    Save Navigation Bar
                  </>
                )}
              </button>
            </div>

          </section>
        </div>
      )}

      {activeTab === 'searchConfig' && (
        <div className="pt-2">
          <SearchConfig embedded />
        </div>
      )}

    </div>
  );
}
