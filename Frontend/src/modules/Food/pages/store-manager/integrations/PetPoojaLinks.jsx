import { Copy, Link2, Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import PetPoojaSyncLog from "./PetPoojaSyncLog"
import { BASE, Header, LinkRow, Loading, NotConnected, btnGhost, card, input, label, usePetPooja } from "./petPoojaShared"

// Pet Pooja > Links & sync: the links to give Pet Pooja once, and what Pet Pooja may change here.
const SYNC = [
  ["syncMenu", "Menu from Pet Pooja", "Pet Pooja sends its menu here whenever you change it there, for item mapping."],
  ["syncStock", "Item stock from Pet Pooja", "Marking an item out of stock in Pet Pooja takes it off your menu here, and back on."],
  ["syncStoreStatus", "Store on / off from Pet Pooja", "Turning the store off in Pet Pooja closes it for online orders here, and opens it again."],
]
// What goes in each field of Pet Pooja's dashboard Configuration page (the word after the Base URL)
const DASHBOARD = [
  ["Menu Sharing Endpoint", "pushmenu"],
  ["Get Store Status API Endpoint", "get_store_status"],
  ["Update Store Status API Endpoint", "update_store_status"],
  ["Item Off API Endpoint", "item_stock_off"],
  ["Item On API Endpoint", "item_stock"],
]

function CopyField({ title, value }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value)
      toast.success(`${title} copied`)
    } catch {
      toast.error("Could not copy: select it and copy")
    }
  }
  return (
    <div className="flex flex-col gap-1">
      <span className={label}>{title}</span>
      <div className="flex gap-2">
        <input readOnly value={value} onFocus={(e) => e.target.select()} className={`${input} font-mono text-[11px]`} />
        <button type="button" onClick={copy} disabled={!value} title="Copy" className="shrink-0 h-10 w-10 rounded-xl border border-zinc-200 dark:border-zinc-700 inline-flex items-center justify-center cursor-pointer disabled:opacity-50">
          <Copy size={14} />
        </button>
      </div>
    </div>
  )
}

export default function PetPoojaLinks() {
  const { s, loading, busy, run, save, take } = usePetPooja()
  if (loading && !s) return <Loading />
  if (!s) return <div className="p-6 text-xs text-zinc-500">Pet Pooja settings could not be loaded.</div>

  const connected = !!(s.enabled && s.setupComplete)
  // the Base URL is the push-menu link without its last word
  const baseUrl = (s.hookUrls?.pushmenu || "").replace(/pushmenu$/, "")
  const newLinks = () => {
    if (!window.confirm("Make new links? The current links stop working at once: give the new ones to Pet Pooja.")) return
    run("rotate", async () => {
      take((await adminClient.post(`${BASE}/callback-key`))?.data?.data)
      toast.success("New links made")
    })
  }

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-2xl">
      <Header icon={Link2} title="Pet Pooja links & sync" text="Give these links to Pet Pooja once, and choose what Pet Pooja may change here." />
      {!s.setupComplete ? <NotConnected /> : (
        <>
          <section className={`${card} space-y-3`}>
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-sm font-black text-slate-900 dark:text-white">Links for Pet Pooja</h2>
                <p className="text-zinc-500 text-[11px] mt-1">Give these to Pet Pooja for this outlet. The order update link goes with every order on its own.</p>
              </div>
              <button type="button" disabled={!!busy} onClick={newLinks} className={btnGhost}>
                {busy === "rotate" ? <Loader2 size={12} className="animate-spin" /> : <RefreshCw size={12} />}New links
              </button>
            </div>
            <LinkRow title="Order updates (callback)" url={s.callbackUrl} />
          </section>

          <section className={`${card} space-y-3`}>
            <div>
              <h2 className="text-sm font-black text-slate-900 dark:text-white">Pet Pooja dashboard configuration</h2>
              <p className="text-zinc-500 text-[11px] mt-1">
                Type these into the <b>Configuration</b> page of this outlet's Pet Pooja dashboard, then press Save there. Choose Type <b>Menu Push</b>,
                and leave Client Authorization and Client Headers empty. Then press <b>Push Menu</b> in Menu Management.
              </p>
            </div>
            <CopyField title="Base URL" value={baseUrl} />
            {DASHBOARD.map(([title, word]) => <CopyField key={word} title={title} value={word} />)}
            <p className="text-[10px] text-zinc-500">The Base URL holds this store's secret key: give it only to Pet Pooja. "New links" above replaces it.</p>
          </section>

          <PetPoojaSyncLog />

          {connected && (
            <section className={`${card} space-y-3`}>
              <h2 className="text-sm font-black text-slate-900 dark:text-white">Sync from Pet Pooja</h2>
              {SYNC.map(([k, title, help]) => (
                <label key={k} className="flex items-start justify-between gap-4 cursor-pointer">
                  <span>
                    <span className="block text-xs font-bold text-slate-900 dark:text-white">{title}</span>
                    <span className="block text-[11px] text-zinc-500 mt-0.5">{help}</span>
                  </span>
                  <input type="checkbox" className="mt-1 h-4 w-4 accent-[var(--primary)] cursor-pointer" checked={!!s[k]} disabled={!!busy}
                    onChange={(e) => save({ [k]: e.target.checked }, `${title} ${e.target.checked ? "on" : "off"}`)} />
                </label>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  )
}
