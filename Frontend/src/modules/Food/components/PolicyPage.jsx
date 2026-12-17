import { useEffect, useState } from "react"
import { Loader2 } from "lucide-react"
import { publicAPI } from "@food/api"

// A policy page inside the franchise / store panels: shows the text the super admin publishes under
// Pages & Social Media for that audience. `load` is "terms" or "privacy"; `pageKey` is the page (terms_store ...).
const toHtml = (text) => {
  const s = String(text || "")
  if (/<\/?[a-z][^>]*>/i.test(s)) return s
  const esc = (v) => v.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
  let out = "", list = false
  for (const raw of s.split("\n")) {
    const l = raw.trim()
    const h = l.match(/^#+\s+(.*)$/), b = l.match(/^[-*]\s+(.*)$/)
    if (!b && list) { out += "</ul>"; list = false }
    if (h) out += `<h3>${esc(h[1])}</h3>`
    else if (b) { if (!list) { out += "<ul>"; list = true } out += `<li>${esc(b[1])}</li>` }
    else if (l) out += `<p>${esc(l)}</p>`
  }
  return out + (list ? "</ul>" : "")
}

export default function PolicyPage({ load, pageKey, fallbackTitle, icon: Icon, testId }) {
  const [state, setState] = useState({ loading: true, title: fallbackTitle, content: "" })

  useEffect(() => {
    let alive = true
    const request = load === "privacy" ? publicAPI.getPrivacy(pageKey) : publicAPI.getTerms(pageKey)
    request
      .then((res) => {
        const data = res?.data?.data || {}
        if (alive) setState({ loading: false, title: data.title || fallbackTitle, content: data.content || "" })
      })
      .catch(() => alive && setState((s) => ({ ...s, loading: false })))
    return () => { alive = false }
  }, [load, pageKey, fallbackTitle])

  return (
    <div className="p-4 lg:p-6 max-w-4xl mx-auto">
      <div className="flex items-center gap-2 mb-4">
        <Icon className="w-5 h-5 text-[var(--primary)]" />
        <h1 className="text-lg font-bold text-zinc-900 dark:text-zinc-100">{state.title}</h1>
      </div>
      <div className="rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5">
        {state.loading ? (
          <div className="flex justify-center py-10"><Loader2 className="w-6 h-6 animate-spin text-[var(--primary)]" /></div>
        ) : state.content ? (
          <div data-testid={testId} className="prose prose-sm max-w-none text-zinc-700 dark:text-zinc-300 dark:prose-invert" dangerouslySetInnerHTML={{ __html: toHtml(state.content) }} />
        ) : (
          <p className="py-8 text-center text-sm text-zinc-500">This page has not been published yet.</p>
        )}
      </div>
    </div>
  )
}
