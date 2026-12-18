import { useEffect, useState } from "react"
import { CheckCircle2, Eye, EyeOff, KeyRound, Loader2 } from "lucide-react"
import { toast } from "sonner"
import { adminClient } from "@/services/api/axios"
import { BASE, Header, Loading, btnGhost, card, input, label, usePetPooja } from "./petPoojaShared"

// Pet Pooja > Credentials: this outlet's restaurant ID and keys, which Pet Pooja server (staging / production) and this
// server's public address. Nothing else lives here: the links, sync switches and item mapping have their own pages.
const KEYS = [["appKey", "App key"], ["appSecret", "App secret"], ["accessToken", "Access token"]]
// connecting switches everything on: orders go to Pet Pooja and Pet Pooja's updates come back
const CONNECT = { enabled: true, pushOrders: true, acceptStatusUpdates: true }
const emptyForm = (d) => ({
  restaurantId: d?.restaurantId || "", appKey: "", appSecret: "", accessToken: "",
  apiEnv: d?.apiEnv || "staging", apiBaseUrl: d?.apiBaseUrl || "", publicUrl: d?.publicUrl || "",
})

export default function PetPoojaCredentials() {
  const [form, setForm] = useState(emptyForm())
  const [saved, setSaved] = useState({ appKey: "", appSecret: "", accessToken: "" })
  const [shown, setShown] = useState({})
  const { s, setS, loading, busy, run, save } = usePetPooja((d) => setForm(emptyForm(d)))

  // The saved keys in full (this store's own, store manager only), so they can be seen with the eye icon
  useEffect(() => {
    if (!s || !KEYS.some(([k]) => s[k]?.set)) return undefined
    let off = false
    adminClient.get(`${BASE}/keys`).then((r) => {
      const k = r?.data?.data || {}
      if (off) return
      setSaved({ appKey: k.appKey || "", appSecret: k.appSecret || "", accessToken: k.accessToken || "" })
      setForm((f) => ({ ...f, appKey: k.appKey || "", appSecret: k.appSecret || "", accessToken: k.accessToken || "" }))
    }).catch(() => {})
    return () => { off = true }
  }, [s])

  if (loading && !s) return <Loading />
  if (!s) return <div className="p-6 text-xs text-zinc-500">Pet Pooja settings could not be loaded.</div>

  const connect = () => {
    const body = {
      restaurantId: form.restaurantId.trim(), apiEnv: form.apiEnv,
      apiBaseUrl: form.apiEnv === "production" ? form.apiBaseUrl.trim() : s.apiBaseUrl || "",
      publicUrl: form.publicUrl.trim(), ...CONNECT,
    }
    for (const [k] of KEYS) if (form[k].trim() && form[k].trim() !== saved[k]) body[k] = form[k].trim()
    save(body, s.enabled ? "Pet Pooja credentials saved" : "Pet Pooja connected")
  }
  const testConnection = () => run("test", async () => {
    const r = (await adminClient.post(`${BASE}/test`))?.data?.data
    setS(r.settings)
    if (r.ok) toast.success(r.message)
    else toast.error(r.message)
  })

  const connected = !!(s.enabled && s.setupComplete)
  const ready = form.restaurantId.trim() && KEYS.every(([k]) => form[k].trim() || s[k]?.set)
    && (form.apiEnv !== "production" || form.apiBaseUrl.trim())
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-2xl">
      <Header icon={KeyRound} title="Pet Pooja credentials"
        text="Enter this outlet's Pet Pooja details and connect. Your orders then appear in Pet Pooja, and what you do there updates the order here."
        right={(
          <span className={`self-start sm:self-auto text-[11px] font-black px-3 py-1.5 rounded-full inline-flex items-center gap-1 ${connected ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-400" : "bg-zinc-100 text-zinc-500 dark:bg-zinc-800"}`}>
            {connected && <CheckCircle2 size={12} />}{connected ? "Connected" : "Not connected"}
          </span>
        )} />

      <section className={`${card} space-y-3`}>
        <div className="flex flex-col gap-1">
          <span className={label}>Pet Pooja server</span>
          <div className="flex gap-2">
            {[["staging", "Staging (testing)"], ["production", "Production (live)"]].map(([v, t]) => (
              <button key={v} type="button" onClick={() => setForm((f) => ({ ...f, apiEnv: v }))}
                className={`px-4 py-2 rounded-full text-xs font-bold cursor-pointer ${form.apiEnv === v ? "bg-[var(--primary)] text-white" : "bg-zinc-100 dark:bg-zinc-800 text-zinc-600 dark:text-zinc-300"}`}>
                {t}
              </button>
            ))}
          </div>
        </div>
        {form.apiEnv === "production" && (
          <div className="flex flex-col gap-1">
            <span className={label}>Production URL</span>
            <input className={input} value={form.apiBaseUrl} onChange={set("apiBaseUrl")} placeholder="https://… (from Pet Pooja)" />
          </div>
        )}
        <div className="flex flex-col gap-1">
          <span className={label}>Restaurant ID</span>
          <input className={input} value={form.restaurantId} onChange={set("restaurantId")} placeholder="From Pet Pooja" />
        </div>
        {KEYS.map(([k, title]) => (
          <div key={k} className="flex flex-col gap-1">
            <span className={label}>{title}</span>
            <div className="relative">
              <input type={shown[k] ? "text" : "password"} autoComplete="new-password" className={`${input} pr-10`} value={form[k]} onChange={set(k)}
                placeholder={s[k]?.set ? `Saved (ends ${s[k].last4 || "••••"})` : "From Pet Pooja"} />
              <button type="button" onClick={() => setShown((x) => ({ ...x, [k]: !x[k] }))} title={shown[k] ? "Hide" : "Show"}
                className="absolute right-2 top-1/2 -translate-y-1/2 h-7 w-7 inline-flex items-center justify-center rounded-lg text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 cursor-pointer">
                {shown[k] ? <EyeOff size={14} /> : <Eye size={14} />}
              </button>
            </div>
          </div>
        ))}
        <div className="flex flex-col gap-1">
          <span className={label}>Public server URL</span>
          <input className={input} value={form.publicUrl} onChange={set("publicUrl")} placeholder="https://api.yourdomain.com (the address Pet Pooja can reach)" />
          <span className="text-[10px] text-zinc-500">Pet Pooja sends order updates here. Leave empty to use the address this panel uses.</span>
        </div>
        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button type="button" disabled={!!busy || !ready} onClick={connect}
            className="px-5 py-2 rounded-full bg-[var(--primary)] text-white text-xs font-bold disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5">
            {busy === "save" && <Loader2 size={12} className="animate-spin" />}{connected ? "Save" : "Connect"}
          </button>
          {s.setupComplete && (
            <button type="button" disabled={!!busy} onClick={testConnection} className={btnGhost}>
              {busy === "test" && <Loader2 size={12} className="animate-spin" />}Test connection
            </button>
          )}
          {connected && (
            <button type="button" disabled={!!busy} onClick={() => save({ enabled: false }, "Pet Pooja disconnected")}
              className="text-xs font-bold text-zinc-500 hover:text-rose-600 cursor-pointer disabled:opacity-50">
              Disconnect
            </button>
          )}
        </div>
        {s.lastTest && (
          <p className={`text-[11px] font-semibold ${s.lastTest.ok ? "text-emerald-700 dark:text-emerald-400" : "text-rose-600"}`}>
            Last test ({new Date(s.lastTest.at).toLocaleString()}): {s.lastTest.message}
          </p>
        )}
      </section>
    </div>
  )
}
