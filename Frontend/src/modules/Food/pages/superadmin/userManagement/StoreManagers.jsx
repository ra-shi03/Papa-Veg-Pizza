import React, { useState, useMemo } from "react"
import { useNavigate } from "react-router-dom"
import {
  Plus,
  Users,
  UserCheck,
  Store,
  UserMinus,
  Mail,
  Phone,
  X,
  Save,
  Trash2,
  Ban,
  ClipboardList,
  Eye,
  Edit
} from "lucide-react"
import { motion, AnimatePresence } from "framer-motion"
import StoreManagerDetailsDrawer from "./StoreManagerDetailsDrawer"

import { toast } from "sonner"
import { adminAPI } from "@food/api"

// Initial Managers list to drive the interactive bento dashboard list
const INITIAL_MANAGERS = []


const errorText = (err, fallback) => err?.response?.data?.message || err?.response?.data?.error || fallback

export default function StoreManagers() {
  const navigate = useNavigate()
  const [managers, setManagers] = useState(INITIAL_MANAGERS)
  const [loading, setLoading] = useState(true)

  React.useEffect(() => {
    const loadManagers = async () => {
      try {
        setLoading(true)
        const res = await adminAPI.getStoreManagers()
        const fetchedManagers = res?.data?.data || []
        const mapped = fetchedManagers.map(m => ({
          id: m.employeeCode || m._id,
          name: m.name,
          email: m.email,
          phone: m.phone,
          store: m.storeName || "Unassigned",
          storeCode: m.storeCode || "N/A",
          storeAddress: m.storeAddress || "N/A",
          group: m.franchiseName || "N/A",
          franchiseOwner: m.franchiseOwnerName || "N/A",
          status: m.status,
          avatar: m.profileImage || "",
          raw: m
        }))
        setManagers(mapped)
      } catch (err) {
        toast.error(errorText(err, "Could not load the store managers"))
      } finally {
        setLoading(false)
      }
    }
    loadManagers()
  }, [])

  // Sorting state
  const [sortBy, setSortBy] = useState("Newest")

  // Selected manager drawer states
  const [selectedManager, setSelectedManager] = useState(null)
  const [isDrawerOpen, setIsDrawerOpen] = useState(false)

  // Modals operational states
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [managerToDelete, setManagerToDelete] = useState(null)

  // KPI calculations derived from local state
  const kpis = useMemo(() => {
    const total = managers.length
    const active = managers.filter(m => m.status === "Active").length
    const onLeave = managers.filter(m => m.status === "On Leave").length
    const suspended = managers.filter(m => m.status === "Suspended").length
    return { total, active, onLeave, suspended }
  }, [managers])

  // Sorted manager listings
  const filteredManagers = useMemo(() => {
    return [...managers].sort((a, b) => {
      if (sortBy === "Name") return a.name.localeCompare(b.name)
      return new Date(b.raw?.createdAt || 0) - new Date(a.raw?.createdAt || 0)
    })
  }, [managers, sortBy])

  // Delete/Suspend confirmation commit
  const handleConfirmDelete = async () => {
    if (!managerToDelete) return
    try {
      const response = await adminAPI.deleteStoreManager(managerToDelete.raw._id);
      if (response.data.success) {
        setManagers(prev => prev.filter(m => m.id !== managerToDelete.id))
        if (selectedManager && selectedManager.id === managerToDelete.id) {
          setIsDrawerOpen(false)
        }
        setShowDeleteModal(false)
        setManagerToDelete(null)
        toast.success(`${managerToDelete.name} removed`)
      }
    } catch (error) {
      toast.error(errorText(error, "Could not remove the store manager"))
    }
  }

  return (
    <div className="p-3 md:p-4 pb-12 max-w-7xl mx-auto space-y-4 min-h-screen w-full">
      {/* Page Header section */}
      <section className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-zinc-200 dark:border-zinc-800 pb-3">
        <div className="space-y-0.5">
          <h1 className="text-xl font-semibold text-black dark:text-white tracking-tight">
            Store Managers
          </h1>
          <p className="text-xs font-medium text-black dark:text-white mt-0.5">
            Administrate localized store manager profiles, analytics, and active punchcard logs.
          </p>
        </div>
      </section>

      {/* High-Fidelity KPI Grid */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 select-none">
        {/* KPI: Total Managers */}
        <div className="bg-white dark:bg-zinc-900 p-3 rounded-lg border border-zinc-150 dark:border-zinc-855 shadow-sm hover:shadow-md transition-shadow flex items-center justify-between">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[10px] font-bold text-black dark:text-white uppercase tracking-wider truncate">Total Managers</span>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <h3 className="text-lg font-black text-black dark:text-white mt-0.5">{kpis.total}</h3>
            </div>
          </div>
          <div className="p-1.5 rounded-md bg-[var(--primary)]/10 text-[var(--primary)] shrink-0 border border-[var(--primary)]/20">
            <Users size={14} />
          </div>
        </div>

        {/* KPI: Active Managers */}
        <div className="bg-white dark:bg-zinc-900 p-3 rounded-lg border border-zinc-150 dark:border-zinc-855 shadow-sm hover:shadow-md transition-shadow flex items-center justify-between">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[10px] font-bold text-black dark:text-white uppercase tracking-wider truncate">Active Managers</span>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <h3 className="text-lg font-black text-black dark:text-white mt-0.5">{kpis.active}</h3>
            </div>
          </div>
          <div className="p-1.5 rounded-md bg-emerald-500/10 text-emerald-600 shrink-0 border border-emerald-100 dark:border-emerald-900/30">
            <UserCheck size={14} />
          </div>
        </div>

        {/* KPI: On Leave */}
        <div className="bg-white dark:bg-zinc-900 p-3 rounded-lg border border-zinc-150 dark:border-zinc-855 shadow-sm hover:shadow-md transition-shadow flex items-center justify-between">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[10px] font-bold text-black dark:text-white uppercase tracking-wider truncate">Managers On Leave</span>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <h3 className="text-lg font-black text-black dark:text-white mt-0.5">{kpis.onLeave}</h3>
            </div>
          </div>
          <div className="p-1.5 rounded-md bg-amber-500/10 text-amber-600 shrink-0 border border-amber-100 dark:border-amber-900/30">
            <Store size={14} />
          </div>
        </div>

        {/* KPI: Suspended */}
        <div className="bg-white dark:bg-zinc-900 p-3 rounded-lg border border-zinc-150 dark:border-zinc-855 shadow-sm hover:shadow-md transition-shadow flex items-center justify-between">
          <div className="flex flex-col gap-0.5 min-w-0">
            <span className="text-[10px] font-bold text-black dark:text-white uppercase tracking-wider truncate">Suspended Managers</span>
            <div className="flex items-baseline gap-1.5 flex-wrap">
              <h3 className="text-lg font-black text-black dark:text-white mt-0.5">{kpis.suspended}</h3>
            </div>
          </div>
          <div className="p-1.5 rounded-md bg-rose-500/10 text-rose-600 shrink-0 border border-rose-100 dark:border-rose-900/30">
            <UserMinus size={14} />
          </div>
        </div>
      </section>

      {/* Grid view of Managers directory cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between select-none">
          <p className="text-[10px] font-bold text-black dark:text-white opacity-60">
            Showing {filteredManagers.length} of {managers.length} Managers
          </p>
          <div className="flex items-center gap-1.5">
            <span className="text-xs text-black dark:text-white opacity-70 font-bold">Sort by:</span>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              className="text-xs font-bold text-[var(--primary)] bg-transparent focus:outline-none cursor-pointer"
            >
              <option value="Newest">Newest First</option>
              <option value="Name">Name (A-Z)</option>
            </select>
          </div>
        </div>

        {/* Bento Grid cards list */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredManagers.map((mgr) => {
            const isActive = mgr.status === "Active"
            const isOnLeave = mgr.status === "On Leave"

            return (
              <div
                key={mgr.id}
                onClick={() => {
                  setSelectedManager(mgr)
                  setIsDrawerOpen(true)
                }}
                className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-850 hover:border-[var(--primary)]/35 rounded-xl p-3 shadow-sm hover:shadow-md hover:scale-[1.01] transition-all cursor-pointer group flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between">
                    <div className="flex gap-2.5 min-w-0">
                      <div className="relative shrink-0">
                        {mgr.avatar ? (
                          <img src={mgr.avatar} alt={mgr.name} className="w-9 h-9 rounded-full object-cover shadow-inner" />
                        ) : (
                          <div className="w-9 h-9 rounded-full bg-zinc-100 dark:bg-zinc-800 font-bold text-black dark:text-white opacity-80 flex items-center justify-center shadow-inner text-xs">
                            {mgr.name.split(" ").map(n => n[0]).join("")}
                          </div>
                        )}
                        <span className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-zinc-900 ${isActive ? "bg-emerald-500" : isOnLeave ? "bg-amber-500" : "bg-rose-500"
                          }`} />
                      </div>
                      <div className="space-y-0.5 min-w-0">
                        <h4 className="font-extrabold text-xs text-black dark:text-white group-hover:text-[var(--primary)] transition-colors truncate block">
                          {mgr.name}
                        </h4>
                        <span className="text-[9px] font-black text-black/50 dark:text-white/50 tracking-wider">
                          ID: {mgr.id}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className={`inline-flex items-center gap-1 text-[8px] font-black px-1.5 py-0.5 rounded-full uppercase tracking-wider ${isActive
                        ? "bg-green-50 dark:bg-green-950/20 text-green-600"
                        : isOnLeave
                          ? "bg-amber-50 dark:bg-amber-950/20 text-amber-600"
                          : "bg-rose-50 dark:bg-rose-950/20 text-rose-600"
                        }`}>
                        <span className={`w-1.5 h-1.5 rounded-full ${isActive ? "bg-green-500" : isOnLeave ? "bg-amber-500" : "bg-rose-500"}`} />
                        {mgr.status}
                      </span>
                    </div>
                  </div>

                  <div className="mt-3 pt-3 border-t border-zinc-100 dark:border-zinc-850/60 grid grid-cols-1 gap-2.5">
                    {/* Franchise Details */}
                    <div>
                      <p className="text-[8px] text-zinc-400 dark:text-zinc-500 uppercase tracking-widest font-black mb-1">Franchise Details</p>
                      <p className="text-[10px] font-semibold text-black dark:text-white truncate max-w-full">{mgr.group}</p>
                      <p className="text-[9px] text-zinc-500 dark:text-zinc-400">Owner: {mgr.franchiseOwner}</p>
                    </div>

                    {/* Store Assignment */}
                    <div>
                      <p className="text-[8px] text-zinc-400 dark:text-zinc-500 uppercase tracking-widest font-black mb-1">Store Assignment</p>
                      <div className="flex flex-col gap-0.5 text-black dark:text-white">
                        <div className="flex items-center gap-1">
                          <Store size={12} className="text-black/50 dark:text-white/50 flex-shrink-0" />
                          <span className="text-[10px] font-bold truncate max-w-full">{mgr.store}</span>
                        </div>
                        <span className="text-[9px] text-zinc-500 dark:text-zinc-400 font-mono">Code: {mgr.storeCode}</span>
                        <span className="text-[9px] text-zinc-500 dark:text-zinc-400 truncate max-w-full" title={mgr.storeAddress}>{mgr.storeAddress}</span>
                      </div>
                    </div>
                  </div>

                  <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-850/60 grid grid-cols-1 gap-1.5 text-black dark:text-white opacity-70">
                    <div className="flex items-center gap-1 min-w-0">
                      <Mail size={11} className="text-black/50 dark:text-white/50 flex-shrink-0" />
                      <span className="text-[9.5px] truncate font-medium max-w-full">{mgr.email}</span>
                    </div>
                    <div className="flex items-center gap-1">
                      <Phone size={11} className="text-black/50 dark:text-white/50 flex-shrink-0" />
                      <span className="text-[9.5px] font-semibold">{mgr.phone}</span>
                    </div>
                  </div>
                </div>

                <div className="mt-3 pt-2.5 border-t border-zinc-100 dark:border-zinc-850/50 flex justify-end gap-1.5" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => {
                      setSelectedManager(mgr)
                      setIsDrawerOpen(true)
                    }}
                    className="p-1 rounded-lg border border-zinc-200 dark:border-zinc-800 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-black/50 dark:text-white/50 hover:text-[var(--primary)] transition-all cursor-pointer"
                    title="View Profile"
                  >
                    <Eye size={13} />
                  </button>
                  <button
                    onClick={() => {
                      setManagerToDelete(mgr)
                      setShowDeleteModal(true)
                    }}
                    className="p-1 rounded-lg border border-rose-200/40 dark:border-rose-950 hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-550 dark:text-rose-455 transition-all cursor-pointer"
                    title="Remove Manager"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        {/* Empty filtered managers fallback */}
        {filteredManagers.length === 0 && (
          <div className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 rounded-xl p-8 text-center select-none shadow-sm flex flex-col items-center justify-center">
            <UserMinus size={30} className="text-black dark:text-white opacity-55 mb-2.5" />
            <h4 className="font-extrabold text-xs text-black dark:text-white">No Store Managers Found</h4>
            <p className="text-[10px] text-black dark:text-white opacity-55 max-w-xs mt-1">
              Add a new store manager to begin managing localized store profiles.
            </p>
          </div>
        )}

        <div className="flex items-center justify-end pt-1">
          <button
            onClick={() => navigate("/food/superadmin/managers/list")}
            className="bg-white dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 text-black dark:text-white opacity-80 px-4 py-2 rounded-lg flex items-center justify-center gap-2 shadow-sm hover:bg-zinc-50 dark:hover:bg-zinc-800 transition-all cursor-pointer font-bold text-xs"
          >
            <ClipboardList size={14} className="text-black dark:text-white opacity-60" />
            <span>Show All List</span>
          </button>
        </div>
      </section>

      {/* SLIDING DETAILS DRAWER */}
      <StoreManagerDetailsDrawer
        isOpen={isDrawerOpen}
        onClose={() => setIsDrawerOpen(false)}
        manager={selectedManager}
      />

      {/* SUSPEND / REMOVE DIALOG MODAL */}
      <AnimatePresence>
        {showDeleteModal && managerToDelete && (
          <>
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setShowDeleteModal(false)}
              className="fixed inset-0 bg-black/45 backdrop-blur-sm z-[110]"
            />
            <div className="fixed inset-0 flex items-center justify-center p-4 z-[120] select-none">
              <motion.div
                initial={{ opacity: 0, scale: 0.95, y: 15 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.95, y: 15 }}
                className="w-full max-w-md bg-white dark:bg-zinc-900 border border-zinc-150 dark:border-zinc-850 rounded-3xl p-6 shadow-2xl relative"
              >
                <div className="w-12 h-12 bg-rose-50 dark:bg-rose-950/20 text-rose-600 rounded-full flex items-center justify-center mb-4">
                  <Ban size={20} className="stroke-[2.5]" />
                </div>

                <div className="mb-6">
                  <h3 className="font-extrabold text-sm text-zinc-850 dark:text-zinc-50 leading-tight">
                    Remove Store Manager Profile
                  </h3>
                  <p className="text-[11.5px] text-zinc-450 dark:text-zinc-500 font-semibold mt-2 leading-relaxed">
                    Are you sure you want to remove <strong className="text-zinc-800 dark:text-zinc-150">{managerToDelete.name}</strong> from their post as Store Manager at <strong className="text-zinc-800 dark:text-zinc-150">{managerToDelete.store}</strong>? This action permanently revokes all check-in punch cards and administrative authorization records.
                  </p>
                </div>

                <div className="flex items-center justify-end gap-3 pt-4 border-t border-zinc-100 dark:border-zinc-800">
                  <button
                    onClick={() => setShowDeleteModal(false)}
                    className="px-5 py-3.5 rounded-xl border border-zinc-200 dark:border-zinc-800 font-bold text-xs text-zinc-500 hover:bg-zinc-50 dark:hover:bg-zinc-850 transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    onClick={handleConfirmDelete}
                    className="flex items-center gap-2 px-5 py-3.5 bg-rose-600 hover:bg-rose-550 text-white rounded-xl text-xs font-bold shadow-md shadow-rose-600/20 hover:scale-[1.02] active:scale-95 transition-all cursor-pointer"
                  >
                    <Trash2 size={13} />
                    <span>Confirm Removal</span>
                  </button>
                </div>
              </motion.div>
            </div>
          </>
        )}
      </AnimatePresence>
    </div>
  )
}
