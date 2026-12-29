import React from "react"
import { useNavigate } from "react-router-dom"
import { Store, FileCheck, UserCheck, Sparkles } from "lucide-react"

const ACTIONS = [
  { label: "Add Store", icon: Store, path: "stores" },
  { label: "Store Approvals", icon: FileCheck, path: "store-approvals" },
  { label: "Kitchen Staff Approvals", icon: UserCheck, path: "kitchen-staff-approvals" },
]

export default function QuickActions() {
  const navigate = useNavigate()

  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-850 p-4 rounded-3xl shadow-sm flex flex-col h-[320px] justify-between">
      <div className="shrink-0 mb-3">
        <h3 className="text-xs font-black text-zinc-900 dark:text-white flex items-center gap-1.5 uppercase tracking-wide">
          <Sparkles size={14} className="text-[var(--primary)]" />
          Quick Actions Shortcuts
        </h3>
        <p className="text-[10px] text-zinc-400 font-semibold mt-0.5">Rapid operational task entry points</p>
      </div>

      <div className="flex-1 grid grid-cols-2 md:grid-cols-3 gap-2 overflow-y-auto pr-1 scrollbar-thin">
        {ACTIONS.map((act) => {
          const Icon = act.icon
          return (
            <button
              key={act.path}
              onClick={() => navigate(`/franchise-admin/${act.path}`)}
              className="p-3 bg-zinc-50/50 dark:bg-zinc-950/20 border border-zinc-100 dark:border-zinc-850 hover:border-[var(--primary)]/30 hover:bg-white dark:hover:bg-zinc-850 hover:shadow-sm rounded-2xl flex flex-col items-center justify-center gap-2 cursor-pointer transition-all duration-300 text-center"
            >
              <div className="p-2.5 rounded-xl shrink-0 text-[var(--primary)] bg-[var(--primary)]/10">
                <Icon size={16} />
              </div>
              <span className="text-[10px] font-bold text-zinc-800 dark:text-zinc-200">{act.label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}
