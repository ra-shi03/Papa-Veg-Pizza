import React from "react"
import { ImageOff } from "lucide-react"

// An add-on's picture from Super Admin > Add-ons; a plain placeholder until one is uploaded
export default function AddonThumb({ addon }) {
  return addon.image ? (
    <img src={addon.image} alt={addon.name} loading="lazy" className="w-10 h-10 rounded-lg object-cover shrink-0 bg-zinc-100 dark:bg-zinc-800" />
  ) : (
    <span className="w-10 h-10 rounded-lg shrink-0 bg-zinc-100 dark:bg-zinc-800 flex items-center justify-center text-zinc-400">
      <ImageOff size={16} />
    </span>
  )
}
