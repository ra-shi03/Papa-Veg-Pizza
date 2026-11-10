import React, { useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { X, User, Mail, Phone, Store, MapPin, Layers, Save, Lock, Clock, Hash, Loader2, LocateFixed } from "lucide-react"
import apiClient from "../../../../../../services/api/axios"
import { useJsApiLoader } from "@react-google-maps/api"
import { ADMIN_GOOGLE_MAPS_LOADER } from "@food/utils/adminGoogleMaps"

const libraries = ["places"];

export default function AddFranchiseModal({ isOpen, onClose, onSave }) {
  const [formData, setFormData] = useState({
    name: "",
    email: "",
    phone: "",
    password: "",
    confirmPassword: "",
    franchiseName: "",
    franchiseCode: "",
    regionId: "",
    zoneId: "",
    type: "Single Store",
    totalStores: 1,
    status: "ACTIVE",
    franchiseDuration: 3,
    franchiseCost: "",
    paidAmount: "",
    dueAmount: "",
    gstNumber: "",
    panNumber: "",
    pincode: "",
    address: "",
    city: "",
    state: ""
  })

  const [errors, setErrors] = useState({})
  const [isLoading, setIsLoading] = useState(false)
  
  const { isLoaded } = useJsApiLoader(ADMIN_GOOGLE_MAPS_LOADER)

  const cityInputRef = React.useRef(null)
  const stateInputRef = React.useRef(null)
  
  // Geography Data State
  const [regions, setRegions] = useState([])
  const [zones, setZones] = useState([]);

  useEffect(() => {
    const fetchGeography = async () => {
      try {
        const [regRes, zoneRes] = await Promise.all([
          apiClient.get("/food/admin/regions"),
          apiClient.get("/food/admin/zones")
        ]);
        setRegions((regRes.data.data || []).filter(region => region.isActive));
        setZones((zoneRes.data.data || []).filter(zone => zone.isActive));
      } catch (err) {
        console.error("Failed to load geography data", err);
      }
    };
    fetchGeography();
  }, []);

  // Derived dependent dropdowns
  const availableZones = zones.filter(z => z.regionId === formData.regionId);

  useEffect(() => {
    if (isOpen) {
      setFormData({
        name: "",
        email: "",
        phone: "",
        password: "",
    confirmPassword: "",
        franchiseName: "",
        franchiseCode: "",
        regionId: "",
        zoneId: "",
        type: "Single Store",
        totalStores: 1,
        status: "ACTIVE",
        franchiseDuration: 3,
        franchiseCost: "",
        paidAmount: "",
        dueAmount: "",
        gstNumber: "",
        panNumber: "",
        pincode: "",
        address: "",
        city: "",
        state: ""
      })
      setErrors({})
    }
  }, [isOpen])

  useEffect(() => {
    if (isLoaded && isOpen) {
      let cityAutocomplete;
      let stateAutocomplete;
      
      if (cityInputRef.current) {
        cityAutocomplete = new window.google.maps.places.Autocomplete(cityInputRef.current, {
          types: ['(cities)'],
          componentRestrictions: { country: 'in' },
          fields: ['address_components', 'name']
        });
        cityAutocomplete.addListener('place_changed', () => {
          const place = cityAutocomplete.getPlace();
          if (place && place.address_components) {
            const cityInfo = place.name;
            const stateInfo = place.address_components.find(c => c.types.includes('administrative_area_level_1'))?.long_name || "";
            setFormData(prev => ({ ...prev, city: cityInfo, state: stateInfo }));
          }
        });
      }

      if (stateInputRef.current) {
        stateAutocomplete = new window.google.maps.places.Autocomplete(stateInputRef.current, {
          types: ['administrative_area_level_1'],
          componentRestrictions: { country: 'in' },
          fields: ['name']
        });
        stateAutocomplete.addListener('place_changed', () => {
          const place = stateAutocomplete.getPlace();
          if (place && place.name) {
            setFormData(prev => ({ ...prev, state: place.name }));
          }
        });
      }

      return () => {
        if (cityAutocomplete) window.google.maps.event.clearInstanceListeners(cityAutocomplete);
        if (stateAutocomplete) window.google.maps.event.clearInstanceListeners(stateAutocomplete);
      }
    }
  }, [isLoaded, isOpen])

  const validate = () => {
    const newErrors = {}
    if (!formData.name.trim()) newErrors.name = "Name is required"
    if (!formData.email.trim()) {
      newErrors.email = "Email is required"
    } else if (!/\S+@\S+\.\S+/.test(formData.email)) {
      newErrors.email = "Invalid email format"
    }
    if (!formData.phone.trim()) {
      newErrors.phone = "Phone is required"
    } else if (formData.phone.replace(/\D/g, "").length !== 10) {
      newErrors.phone = "Phone number must be exactly 10 digits"
    }
    if (formData.gstNumber && formData.gstNumber.trim().length > 0 && formData.gstNumber.trim().length !== 15) {
      newErrors.gstNumber = "GST number must be 15 characters"
    }
    if (formData.panNumber && formData.panNumber.trim().length > 0 && formData.panNumber.trim().length !== 10) {
      newErrors.panNumber = "PAN number must be 10 characters"
    }
    if (!formData.password.trim()) newErrors.password = "Password is required"
    if (!formData.confirmPassword) newErrors.confirmPassword = "Please confirm the password"
    else if (formData.confirmPassword !== formData.password) newErrors.confirmPassword = "Passwords do not match"
    if (!formData.franchiseName.trim()) newErrors.franchiseName = "Franchise name is required"
    if (!formData.franchiseCode.trim()) newErrors.franchiseCode = "Franchise code is required"
    if (!formData.regionId) newErrors.regionId = "Region is required"
    if (!formData.zoneId) newErrors.zoneId = "Zone is required"

    if (formData.totalStores < 1) newErrors.totalStores = "Must have at least 1 store"
    if (!formData.franchiseDuration || Number(formData.franchiseDuration) < 1) {
      newErrors.franchiseDuration = "Duration must be at least 1 year"
    }
    if (formData.franchiseCost !== "" && Number(formData.franchiseCost) < 0) {
      newErrors.franchiseCost = "Cost cannot be negative"
    }
    if (formData.paidAmount !== "" && Number(formData.paidAmount) < 0) {
      newErrors.paidAmount = "Paid amount cannot be negative"
    }
    if (formData.dueAmount !== "" && Number(formData.dueAmount) < 0) {
      newErrors.dueAmount = "Due amount cannot be negative"
    }

    setErrors(newErrors)
    return Object.keys(newErrors).length === 0
  }

  const handleFetchLocation = () => {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser");
      return;
    }
    
    setIsLoading(true);
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        try {
          const { latitude, longitude } = position.coords;
          const res = await fetch(`https://nominatim.openstreetmap.org/reverse?format=json&lat=${latitude}&lon=${longitude}`);
          const data = await res.json();
          if (data && data.address) {
            const addressString = data.display_name;
            const fetchedPincode = data.address.postcode || "";
            const fetchedCity = data.address.city || data.address.town || data.address.village || "";
            const fetchedState = data.address.state || "";
            setFormData(prev => ({
              ...prev,
              address: addressString,
              pincode: fetchedPincode,
              city: fetchedCity,
              state: fetchedState
            }));
          }
        } catch (error) {
          console.error("Error fetching location:", error);
          alert("Failed to fetch address from coordinates.");
        } finally {
          setIsLoading(false);
        }
      },
      (error) => {
        console.error("Geolocation error:", error);
        alert("Unable to retrieve your location.");
        setIsLoading(false);
      }
    );
  };

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!validate()) return

    try {
      setIsLoading(true)
      // the confirmation is only checked here, never sent
      const { confirmPassword, ...payload } = formData
      const response = await apiClient.post('/food/admin/franchises', payload)
      
      const newFranchise = response.data.data.franchise
      
      // Resolve names for the table display if needed for local state update
      const region = regions.find(r => r.id === formData.regionId || r._id === formData.regionId)
      const regionName = region?.name || ""
      
      const zone = zones.find(z => z.id === formData.zoneId || z._id === formData.zoneId)
      const zoneName = zone?.name || ""
      


      onSave({
        ...formData,
        id: newFranchise.franchiseCode || newFranchise._id,
        _id: newFranchise._id,
        regionName: regionName,
        zoneName: zoneName,
        joinedDate: new Date(newFranchise.createdAt || new Date()).toLocaleDateString("en-US", {
          month: "short",
          day: "2-digit",
          year: "numeric"
        }),
        revenue: 0,
        totalManagers: 0
      })
      onClose()
    } catch (error) {
      console.error("Error creating franchise:", error)
      const errorMessage = error.response?.data?.message || "Failed to create franchise"
      setErrors({ ...errors, submit: errorMessage })
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/40 backdrop-blur-sm z-[100]"
          />

          <div className="fixed inset-0 flex items-center justify-center p-4 z-[105] overflow-y-auto pointer-events-none">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 20 }}
              transition={{ type: "spring", duration: 0.4 }}
              className="w-full max-w-md bg-white dark:bg-zinc-900 rounded-2xl shadow-2xl p-3.5 pointer-events-auto flex flex-col max-h-[90vh]"
            >
              <div className="flex items-center justify-between pb-2.5 border-b border-zinc-100 dark:border-zinc-800">
                <div>
                  <h3 className="text-base font-extrabold text-zinc-900 dark:text-zinc-50 leading-tight">
                    Add Franchise Admin
                  </h3>
                  <p className="text-zinc-400 dark:text-zinc-500 font-semibold text-[10px] mt-0.5">
                    Register a new franchise operator in the system.
                  </p>
                </div>
                <button
                  onClick={onClose}
                  className="p-1 rounded-xl hover:bg-zinc-50 dark:hover:bg-zinc-800 text-zinc-400 hover:text-zinc-600 transition-colors"
                >
                  <X size={15} />
                </button>
              </div>

              <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto pr-1 py-2.5 space-y-3 scrollbar-thin">
                {errors.submit && (
                  <div className="bg-rose-50 text-rose-500 text-xs p-2 rounded-lg mb-2">
                    {errors.submit}
                  </div>
                )}
                <div className="space-y-3">
                  <span className="text-[9px] font-extrabold text-[var(--primary)] uppercase tracking-wider">
                    Personal Details
                  </span>
                  
                  <div>
                    <label htmlFor="fullName" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Full Name</label>
                    <div className="relative">
                      <User size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input
                        id="fullName"
                        name="fullName"
                        type="text"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        placeholder="e.g. John Doe"
                        className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                          errors.name ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                        }`}
                      />
                    </div>
                    {errors.name && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.name}</p>}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="emailAddress" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Email Address</label>
                      <div className="relative">
                        <Mail size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                          id="emailAddress"
                          name="emailAddress"
                          type="email"
                          value={formData.email}
                          onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                          placeholder="e.g. john@example.com"
                          className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            errors.email ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                      </div>
                      {errors.email && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.email}</p>}
                    </div>

                    <div>
                      <label htmlFor="phoneNumber" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Phone Number</label>
                      <div className="relative">
                        <Phone size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                          id="phoneNumber"
                          name="phoneNumber"
                          type="text"
                          maxLength={10}
                          value={formData.phone}
                          onChange={(e) => {
                            const val = e.target.value.replace(/\D/g, "").slice(0, 10);
                            setFormData({ ...formData, phone: val });
                            if (errors.phone) setErrors({ ...errors, phone: null });
                          }}
                          placeholder="e.g. 9876543210"
                          className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            errors.phone ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                      </div>
                      <div className="flex justify-between items-center mt-1">
                        {errors.phone ? (
                          <p className="text-[9px] text-rose-500 font-bold m-0">{errors.phone}</p>
                        ) : <span />}
                        <span className={`text-[9px] font-bold ml-auto transition-colors ${
                          (formData.phone || "").length === 10
                            ? "text-emerald-500 dark:text-emerald-400"
                            : "text-zinc-400 dark:text-zinc-500"
                        }`}>
                          ({(formData.phone || "").length}/10)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">GST Number</label>
                      <div className="relative">
                        <Hash size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                          type="text"
                          maxLength={15}
                          value={formData.gstNumber}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 15);
                            setFormData({ ...formData, gstNumber: val });
                            if (errors.gstNumber) setErrors({ ...errors, gstNumber: null });
                          }}
                          placeholder="e.g. 22AAAAA0000A1Z5"
                          className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            errors.gstNumber ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                      </div>
                      <div className="flex justify-between items-center mt-1">
                        {errors.gstNumber ? (
                          <p className="text-[9px] text-rose-500 font-bold m-0">{errors.gstNumber}</p>
                        ) : <span />}
                        <span className={`text-[9px] font-bold ml-auto transition-colors ${
                          (formData.gstNumber || "").length === 15
                            ? "text-emerald-500 dark:text-emerald-400"
                            : "text-zinc-400 dark:text-zinc-500"
                        }`}>
                          ({(formData.gstNumber || "").length}/15)
                        </span>
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">PAN Number</label>
                      <div className="relative">
                        <Hash size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                          type="text"
                          maxLength={10}
                          value={formData.panNumber}
                          onChange={(e) => {
                            const val = e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 10);
                            setFormData({ ...formData, panNumber: val });
                            if (errors.panNumber) setErrors({ ...errors, panNumber: null });
                          }}
                          placeholder="e.g. ABCDE1234F"
                          className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            errors.panNumber ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                      </div>
                      <div className="flex justify-between items-center mt-1">
                        {errors.panNumber ? (
                          <p className="text-[9px] text-rose-500 font-bold m-0">{errors.panNumber}</p>
                        ) : <span />}
                        <span className={`text-[9px] font-bold ml-auto transition-colors ${
                          (formData.panNumber || "").length === 10
                            ? "text-emerald-500 dark:text-emerald-400"
                            : "text-zinc-400 dark:text-zinc-500"
                        }`}>
                          ({(formData.panNumber || "").length}/10)
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
                    <div className="sm:col-span-8">
                      <label htmlFor="fullAddress" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Full Address</label>
                      <div className="relative flex items-center">
                        <MapPin size={14} className="absolute left-3 text-zinc-400" />
                        <input
                          id="fullAddress"
                          name="fullAddress"
                          type="text"
                          value={formData.address}
                          onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                          placeholder="e.g. 123 Main St, City"
                          className={`w-full text-xs pl-8.5 pr-20 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            errors.address ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                        <button 
                          type="button" 
                          onClick={handleFetchLocation}
                          disabled={isLoading}
                          title="Fetch Location automatically"
                          className="absolute right-1 text-[var(--primary)] hover:bg-[var(--primary)]/10 p-1.5 rounded transition-colors disabled:opacity-50"
                        >
                          {isLoading ? <Loader2 size={14} className="animate-spin" /> : <LocateFixed size={14} />}
                        </button>
                      </div>
                      {errors.address && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.address}</p>}
                    </div>
                    
                    <div className="sm:col-span-4">
                      <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Pincode</label>
                      <div className="relative">
                        <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                          type="text"
                          value={formData.pincode}
                          onChange={(e) => setFormData({ ...formData, pincode: e.target.value })}
                          placeholder="e.g. 452010"
                          className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all border-zinc-200 dark:border-zinc-800`}
                        />
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">City</label>
                      <div className="relative">
                        <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                          type="text"
                          ref={cityInputRef}
                          value={formData.city}
                          onChange={(e) => setFormData({ ...formData, city: e.target.value })}
                          placeholder="e.g. Indore"
                          className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all border-zinc-200 dark:border-zinc-800`}
                        />
                      </div>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">State</label>
                      <div className="relative">
                        <MapPin size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                          type="text"
                          ref={stateInputRef}
                          value={formData.state}
                          onChange={(e) => setFormData({ ...formData, state: e.target.value })}
                          placeholder="e.g. Madhya Pradesh"
                          className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all border-zinc-200 dark:border-zinc-800`}
                        />
                      </div>
                    </div>
                  </div>

                  <div>
                    <label htmlFor="password" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Password</label>
                    <div className="relative">
                      <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input
                        id="password"
                        name="password"
                        type="password"
                        value={formData.password}
                        onChange={(e) => setFormData({ ...formData, password: e.target.value })}
                        placeholder="Enter a strong password"
                        className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                          errors.password ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                        }`}
                      />
                    </div>
                    {errors.password && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.password}</p>}
                  </div>

                  <div>
                    <label htmlFor="confirmPassword" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Confirm Password</label>
                    <div className="relative">
                      <Lock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                      <input
                        id="confirmPassword"
                        name="confirmPassword"
                        type="password"
                        value={formData.confirmPassword}
                        onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                        placeholder="Re-enter the password"
                        className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                          errors.confirmPassword ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                        }`}
                      />
                    </div>
                    {errors.confirmPassword && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.confirmPassword}</p>}
                  </div>
                </div>

                <div className="space-y-3 pt-2.5">
                  <span className="text-[9px] font-extrabold text-[var(--primary)] uppercase tracking-wider">
                    Franchise Configuration
                  </span>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Franchise / Brand Name</label>
                      <div className="relative">
                        <Store size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                          type="text"
                          value={formData.franchiseName}
                          onChange={(e) => setFormData({ ...formData, franchiseName: e.target.value })}
                          placeholder="e.g. Papa Veg Centro"
                          className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            errors.franchiseName ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                      </div>
                      {errors.franchiseName && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.franchiseName}</p>}
                    </div>

                    <div>
                      <label htmlFor="franchiseCode" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Franchise Code</label>
                      <div className="relative">
                        <Hash size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                          id="franchiseCode"
                          name="franchiseCode"
                          type="text"
                          value={formData.franchiseCode}
                          onChange={(e) => setFormData({ ...formData, franchiseCode: e.target.value })}
                          placeholder="e.g. FRAN-123"
                          className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            errors.franchiseCode ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                      </div>
                      {errors.franchiseCode && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.franchiseCode}</p>}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 gap-3">
                    {/* Region and Zone */}
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="region" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Region</label>
                        <select
                          id="region"
                          name="region"
                          value={formData.regionId}
                          onChange={(e) => setFormData({ ...formData, regionId: e.target.value, zoneId: "" })}
                          className={`w-full text-xs px-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all cursor-pointer ${
                            errors.regionId ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        >
                          <option value="">Select Region...</option>
                          {regions.map((r) => (
                            <option key={r.id} value={r.id}>{r.name}</option>
                          ))}
                        </select>
                        {errors.regionId && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.regionId}</p>}
                      </div>

                      <div>
                        <label htmlFor="zone" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Zone</label>
                        <select
                          id="zone"
                          name="zone"
                          value={formData.zoneId}
                          disabled={!formData.regionId}
                          onChange={(e) => setFormData({ ...formData, zoneId: e.target.value })}
                          className={`w-full text-xs px-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
                            errors.zoneId ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        >
                          <option value="">Select Zone...</option>
                          {availableZones.map((z) => (
                            <option key={z.id} value={z.id}>{z.name}</option>
                          ))}
                        </select>
                        {errors.zoneId && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.zoneId}</p>}
                      </div>


                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label htmlFor="franchiseType" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Franchise Type</label>
                      <select
                        id="franchiseType"
                        name="franchiseType"
                        value={formData.type}
                        onChange={(e) => {
                          const val = e.target.value
                          setFormData({
                            ...formData,
                            type: val,
                            totalStores: val === "Single Store" ? 1 : Math.max(formData.totalStores, 2)
                          })
                        }}
                        className="w-full text-xs px-3 py-1.5 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all cursor-pointer"
                      >
                        <option>Single Store</option>
                        <option>Multi Store</option>
                      </select>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Store Limit</label>
                      <div className="relative">
                        <Layers size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                          type="number"
                          min="1"
                          disabled={formData.type === "Single Store"}
                          value={formData.totalStores}
                          onChange={(e) => setFormData({ ...formData, totalStores: parseInt(e.target.value) || 1 })}
                          className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            formData.type === "Single Store"
                              ? "bg-zinc-100 dark:bg-zinc-900 text-zinc-500 border-zinc-200 dark:border-zinc-800 cursor-not-allowed"
                              : "bg-zinc-50 dark:bg-zinc-950 border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor="accountStatus" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Account Status</label>
                      <select
                        id="accountStatus"
                        name="accountStatus"
                        value={formData.status}
                        onChange={(e) => setFormData({ ...formData, status: e.target.value })}
                        className="w-full text-xs px-3 py-1.5 border border-zinc-200 dark:border-zinc-800 rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all cursor-pointer"
                      >
                        <option value="ACTIVE">ACTIVE</option>
                        <option value="INACTIVE">INACTIVE</option>
                      </select>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="franchiseDuration" className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Franchise Duration (Years)</label>
                      <div className="relative">
                        <Clock size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" />
                        <input
                          id="franchiseDuration"
                          name="franchiseDuration"
                          type="number"
                          min="1"
                          placeholder="e.g. 3"
                          value={formData.franchiseDuration}
                          onChange={(e) => setFormData({ ...formData, franchiseDuration: parseInt(e.target.value) || "" })}
                          className={`w-full text-xs pl-8.5 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            errors.franchiseDuration ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                      </div>
                      {errors.franchiseDuration && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.franchiseDuration}</p>}
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Total Franchise Cost (₹)</label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-zinc-400">₹</span>
                        <input
                          type="number"
                          min="0"
                          placeholder="e.g. 500000"
                          value={formData.franchiseCost}
                          onChange={(e) => {
                            const costVal = e.target.value
                            const cost = parseFloat(costVal) || 0
                            const paid = parseFloat(formData.paidAmount) || 0
                            setFormData({
                              ...formData,
                              franchiseCost: costVal,
                              dueAmount: Math.max(0, cost - paid).toString()
                            })
                          }}
                          className={`w-full text-xs pl-7 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            errors.franchiseCost ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                      </div>
                      {errors.franchiseCost && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.franchiseCost}</p>}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Paid Amount (₹)</label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-zinc-400">₹</span>
                        <input
                          type="number"
                          min="0"
                          placeholder="e.g. 300000"
                          value={formData.paidAmount}
                          onChange={(e) => {
                            const paidVal = e.target.value
                            const cost = parseFloat(formData.franchiseCost) || 0
                            const paid = parseFloat(paidVal) || 0
                            setFormData({
                              ...formData,
                              paidAmount: paidVal,
                              dueAmount: Math.max(0, cost - paid).toString()
                            })
                          }}
                          className={`w-full text-xs pl-7 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            errors.paidAmount ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                      </div>
                      {errors.paidAmount && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.paidAmount}</p>}
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-500 dark:text-zinc-400 mb-1">Due Amount (₹)</label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-zinc-400">₹</span>
                        <input
                          type="number"
                          min="0"
                          placeholder="e.g. 200000"
                          value={formData.dueAmount}
                          onChange={(e) => setFormData({ ...formData, dueAmount: e.target.value })}
                          className={`w-full text-xs pl-7 pr-3 py-1.5 border rounded-lg bg-zinc-50 dark:bg-zinc-950 text-zinc-800 dark:text-zinc-200 focus:outline-none focus:ring-2 focus:ring-[var(--primary)] focus:bg-white transition-all ${
                            errors.dueAmount ? "border-rose-500" : "border-zinc-200 dark:border-zinc-800"
                          }`}
                        />
                      </div>
                      {errors.dueAmount && <p className="text-[9px] text-rose-500 font-bold mt-1">{errors.dueAmount}</p>}
                    </div>
                  </div>
                </div>
              </form>

              <div className="flex items-center justify-end gap-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-800 bg-white dark:bg-zinc-900 mt-1.5 z-10">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-3 py-1.5 rounded-lg border border-zinc-200 dark:border-zinc-800 font-bold text-xs text-zinc-500 dark:text-zinc-400 hover:bg-zinc-50 dark:hover:bg-zinc-800 active:scale-95 transition-all cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSubmit}
                  disabled={isLoading}
                  className="flex items-center gap-2 px-3 py-1.5 bg-[var(--primary)] hover:bg-[var(--primary)]/90 disabled:bg-[var(--primary)]/60 text-white rounded-lg text-xs font-bold shadow-md shadow-[var(--primary)]/20 transition-all hover:scale-[1.02] cursor-pointer disabled:cursor-not-allowed disabled:hover:scale-100"
                >
                  {isLoading ? (
                    <Loader2 size={12} className="animate-spin stroke-[2.5]" />
                  ) : (
                    <Save size={12} className="stroke-[2.5]" />
                  )}
                  <span>{isLoading ? 'Creating...' : 'Create Franchise Admin'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        </>
      )}
    </AnimatePresence>
  )
}
