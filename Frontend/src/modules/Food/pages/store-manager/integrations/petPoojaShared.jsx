import { useCallback, useEffect, useRef, useState } from "react"
import { Copy, Loader2 } from "lucide-react"
import { Link } from "react-router-dom"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"

// Shared by the three Pet Pooja pages (Credentials, Links & sync, Item mapping): this store's own Pet Pooja settings.
// Keys are write-only: the server keeps them encrypted.
export const BASE = "/food/store/pos/petpooja"
export const PATHS = {
  credentials: "/store-operations/integrations/petpooja",
  links: "/store-operations/integrations/petpooja/links",
  mapping: "/store-operations/integrations/petpooja/mapping",
}
export const errText = (e) => e?.response?.data?.message || e?.response?.data?.error || e?.message || "That did not work"
export const card = "bg-white dark:bg-zinc-900 border border-zinc-150 dark:border-zinc-800 rounded-3xl p-5 shadow-sm"
export const input = "w-full h-10 px-3 rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50/60 dark:bg-zinc-950 text-xs font-semibold outline-none focus:border-[var(--primary)]"
export const label = "text-[10px] font-black tracking-wider text-zinc-500 uppercase"
export const btnGhost = "px-4 py-2 rounded-full border border-zinc-200 dark:border-zinc-700 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"

/** This store's Pet Pooja settings: { s, setS, loading, busy, run, save, take, load }. */
export function usePetPooja(onTake) {
  const [s, setS] = useState(null)
  const [loading, setLoading] = useState(true)
  const [busy, setBusy] = useState("")

  // the caller's callback is kept in a ref, so `take` and `load` never change (a new function each render reloaded the page in a loop)
  const onTakeRef = useRef(onTake)
  onTakeRef.current = onTake
  const take = useCallback((d) => {
    setS(d)
    onTakeRef.current?.(d)
  }, [])

  const load = useCallback(async () => {
    setLoading(true)
    try {
      take((await adminClient.get(BASE))?.data?.data)
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setLoading(false)
    }
  }, [take])

  useEffect(() => { load() }, [load])

  const run = async (what, fn) => {
    setBusy(what)
    try {
      await fn()
    } catch (e) {
      toast.error(errText(e))
    } finally {
      setBusy("")
    }
  }
  const save = (body, done) => run("save", async () => {
    take((await adminClient.put(BASE, body))?.data?.data)
    toast.success(done)
  })
  return { s, setS, loading, busy, run, save, take, load }
}

export const Loading = () => <div className="p-10 flex justify-center"><Loader2 className="animate-spin text-zinc-400" /></div>

export function NotConnected() {
  return (
    <section className={`${card} text-xs text-zinc-600 dark:text-zinc-300`}>
      Save this outlet's Pet Pooja credentials first.{" "}
      <Link to={PATHS.credentials} className="font-bold text-[var(--primary)] underline">Go to Credentials</Link>
    </section>
  )
}

export function LinkRow({ title, url }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url)
      toast.success(`${title} link copied`)
    } catch {
      toast.error("Could not copy: select the link and copy it")
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <span className={label}>{title}</span>
      <div className="flex gap-2">
        <input readOnly value={url} onFocus={(e) => e.target.select()} className={`${input} font-mono text-[11px]`} />
        <button type="button" onClick={copy} disabled={!url} title="Copy" className="shrink-0 h-10 w-10 rounded-xl border border-zinc-200 dark:border-zinc-700 inline-flex items-center justify-center cursor-pointer disabled:opacity-50">
          <Copy size={14} />
        </button>
      </div>
    </div>
  )
}

export const Header = ({ icon: Icon, title, text, right }) => (
  <header className={`${card} flex flex-col sm:flex-row sm:items-center justify-between gap-3`}>
    <div>
      <h1 className="text-xl font-black tracking-tight text-slate-900 dark:text-white inline-flex items-center gap-2"><Icon size={18} className="text-[var(--primary)]" />{title}</h1>
      <p className="text-zinc-500 text-xs mt-1">{text}</p>
    </div>
    {right}
  </header>
)
