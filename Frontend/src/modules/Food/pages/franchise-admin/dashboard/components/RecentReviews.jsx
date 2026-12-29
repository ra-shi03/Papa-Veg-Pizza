import React from "react"
import { Star, MessageSquare, RefreshCw } from "lucide-react"

// Read only: the store manager replies to reviews
export default function RecentReviews({ reviews: list = [], onRefresh, loading }) {
  return (
    <div className="bg-white dark:bg-zinc-900 border border-zinc-100 dark:border-zinc-850 p-4 rounded-3xl shadow-sm flex flex-col h-[320px]">
      <div className="flex items-center justify-between mb-3 shrink-0">
        <div>
          <h3 className="text-xs font-black text-zinc-900 dark:text-white flex items-center gap-1.5 uppercase tracking-wide">
            <MessageSquare size={14} className="text-[var(--primary)]" />
            Recent Reviews
          </h3>
          <p className="text-[10px] text-zinc-400 font-semibold mt-0.5">Direct customer feedback and ratings</p>
        </div>

        <button onClick={onRefresh} className="p-1 text-zinc-400 hover:text-zinc-650 dark:hover:text-zinc-200 cursor-pointer">
          <RefreshCw size={14} className={loading ? "animate-spin" : ""} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto scrollbar-thin">
        <table className="min-w-full divide-y divide-zinc-100 dark:divide-zinc-800 text-left">
          <thead>
            <tr className="text-[8px] font-extrabold uppercase text-zinc-400 tracking-wider">
              <th className="py-2 px-2.5">Customer</th>
              <th className="py-2 px-2.5">Outlet</th>
              <th className="py-2 px-2.5">Rating</th>
              <th className="py-2 px-2.5">Review</th>
              <th className="py-2 px-2.5 text-right">Store reply</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800 text-xs font-semibold text-zinc-700 dark:text-zinc-300">
            {loading ? (
              Array.from({ length: 3 }).map((_, idx) => (
                <tr key={idx} className="animate-pulse">
                  <td className="py-3 px-2.5"><div className="h-3 w-16 bg-zinc-100 dark:bg-zinc-800 rounded" /></td>
                  <td className="py-3 px-2.5"><div className="h-3 w-20 bg-zinc-100 dark:bg-zinc-800 rounded" /></td>
                  <td className="py-3 px-2.5"><div className="h-3.5 w-12 bg-zinc-100 dark:bg-zinc-800 rounded" /></td>
                  <td className="py-3 px-2.5"><div className="h-3 w-28 bg-zinc-100 dark:bg-zinc-800 rounded" /></td>
                  <td className="py-3 px-2.5 text-right"><div className="h-5 w-12 bg-zinc-100 dark:bg-zinc-800 rounded ml-auto" /></td>
                </tr>
              ))
            ) : list.length > 0 ? (
              list.map((review) => (
                <tr key={review.id} className="hover:bg-zinc-50/50 dark:hover:bg-zinc-850/10 transition-colors">
                  <td className="py-2.5 px-2.5 font-bold text-zinc-900 dark:text-white">{review.customer}</td>
                  <td className="py-2.5 px-2.5 truncate max-w-[100px]">{review.store.replace("Papa Veg Pizza - ", "")}</td>
                  <td className="py-2.5 px-2.5">
                    <div className="flex items-center gap-0.5 text-amber-500">
                      <Star size={11} className="fill-amber-500" />
                      <span className="font-extrabold text-[10px]">{review.rating}</span>
                    </div>
                  </td>
                  <td className="py-2.5 px-2.5 max-w-[160px] truncate text-zinc-500 font-medium" title={review.review}>
                    {review.review}
                  </td>
                  <td className="py-2.5 px-2.5 text-right">
                    <span className="text-[9px] font-bold text-zinc-500" title={review.reply}>{review.reply ? "Replied" : "No reply yet"}</span>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="5" className="text-center py-12 text-zinc-400">
                  <MessageSquare size={32} className="mx-auto text-zinc-300 dark:text-zinc-700 stroke-[1.5] mb-2" />
                  No reviews yet
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

    </div>
  )
}
