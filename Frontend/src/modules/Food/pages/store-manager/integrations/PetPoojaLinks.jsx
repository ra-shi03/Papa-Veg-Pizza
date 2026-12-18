import { Link2, Loader2, RefreshCw } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { BASE, Header, LinkRow, Loading, NotConnected, btnGhost, card, usePetPooja } from "./petPoojaShared"

// Pet Pooja > Links & sync: the links to give Pet Pooja once, and what Pet Pooja may change here.
const SYNC = [
  ["syncMenu", "Menu from Pet Pooja", "Pet Pooja sends its menu here whenever you change it there, for item mapping."],
  ["syncStock", "Item stock from Pet Pooja", "Marking an item out of stock in Pet Pooja takes it off your menu here, and back on."],
  ["syncStoreStatus", "Store on / off from Pet Pooja", "Turning the store off in Pet Pooja closes it for online orders here, and opens it again."],
]
const HOOKS = [
  ["pushmenu", "Push menu"],
  ["item_stock", "Item in stock"],
  ["item_stock_off", "Item out of stock"],
  ["get_store_status", "Get store status"],
  ["update_store_status", "Update store status"],
]

export default function PetPoojaLinks() {
  const { s, loading, busy, run, save, take } = usePetPooja()
  if (loading && !s) return <Loading />
  if (!s) return <div className="p-6 text-xs text-zinc-500">Pet Pooja settings could not be loaded.</div>

  const connected = !!(s.enabled && s.setupComplete)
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
            {HOOKS.map(([k, t]) => <LinkRow key={k} title={t} url={s.hookUrls?.[k] || ""} />)}
          </section>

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
