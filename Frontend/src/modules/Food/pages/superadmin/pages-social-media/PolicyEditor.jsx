import { useState, useEffect } from "react"
import { toast } from "sonner"
import api from "@food/api"
import LegalContentEditor from "@food/components/LegalContentEditor"
import { legalHtmlToPlainText, plainTextToLegalHtml } from "@food/utils/legalContentFormat"

// One editor for the single-audience policies (Refund, Shipping, Cancellation), laid out like the Terms and Privacy
// pages: editor / preview switch, page title, and a save bar in the primary colour. The customer app shows these pages.
export default function PolicyEditor({ name, endpoint }) {
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [viewMode, setViewMode] = useState("edit")
  const [data, setData] = useState({ title: name, content: "" })

  useEffect(() => {
    let alive = true
    setLoading(true)
    api.get(endpoint, { contextModule: "admin" })
      .then((res) => {
        const page = res?.data?.data || {}
        if (alive) setData({ title: page.title || name, content: legalHtmlToPlainText(page.content || "") })
      })
      .catch(() => toast.error(`Failed to load ${name.toLowerCase()}`))
      .finally(() => alive && setLoading(false))
    return () => { alive = false }
  }, [endpoint, name])

  const handleSubmit = async (e) => {
    e.preventDefault()
    try {
      setSaving(true)
      const res = await api.put(endpoint, { title: data.title, content: plainTextToLegalHtml(data.content) }, { contextModule: "admin" })
      if (res?.data?.success) {
        toast.success(`${name} updated successfully`)
        setData({ ...res.data.data, title: res.data.data.title || name, content: legalHtmlToPlainText(res.data.data.content || "") })
      }
    } catch (error) {
      toast.error(error?.response?.data?.message || `Failed to save ${name.toLowerCase()}`)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="h-full overflow-y-auto bg-slate-50 p-4 lg:p-6">
      <div className="max-w-6xl mx-auto">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-slate-900">{name}</h1>
          <p className="text-sm text-slate-600 mt-1">Manage the {name} shown to customers in the app</p>
        </div>

        <div className="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
          <div className="border-b border-slate-100 bg-slate-50/50 p-4 flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-[var(--primary)]"></span>
              <span className="text-sm font-medium text-slate-700">Editing {name}</span>
            </div>
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-1">
              {[["edit", "Editor"], ["preview", "Preview"]].map(([mode, label]) => (
                <button key={mode} type="button" onClick={() => setViewMode(mode)}
                  className={`px-4 py-1.5 text-xs font-semibold rounded-md transition-all ${viewMode === mode ? "bg-slate-900 text-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}>
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="p-6">
            {loading ? (
              <div className="min-h-[500px] flex flex-col items-center justify-center space-y-4">
                <div className="w-10 h-10 border-4 border-[var(--primary)]/30 border-t-[var(--primary)] rounded-full animate-spin"></div>
                <p className="text-sm text-slate-500 font-medium italic">Synchronizing content...</p>
              </div>
            ) : (
              <>
                <div className="mb-4">
                  <label className="block text-xs font-bold text-slate-400 uppercase tracking-wider mb-2">Page Title</label>
                  <input type="text" value={data.title} onChange={(e) => setData((prev) => ({ ...prev, title: e.target.value }))}
                    className="w-full px-4 py-2 border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20 focus:border-[var(--primary)] text-slate-700 font-medium" />
                </div>
                {viewMode === "edit" ? (
                  <LegalContentEditor value={data.content} onChange={(content) => setData((prev) => ({ ...prev, content }))} placeholder={`Enter ${name.toLowerCase()} here...`} />
                ) : (
                  <div className="min-h-[500px] w-full bg-white">
                    <div className="prose prose-orange max-w-none prose-headings:text-slate-900 prose-headings:font-bold prose-p:text-slate-600 prose-p:leading-7 prose-strong:text-slate-900 prose-ul:text-slate-600 prose-li:my-2 bg-slate-50/30 rounded-xl border border-slate-100 p-8"
                      dangerouslySetInnerHTML={{ __html: plainTextToLegalHtml(data.content) }} />
                  </div>
                )}
              </>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between mt-8 p-6 bg-white border border-slate-200 rounded-2xl shadow-sm">
          <div className="text-sm text-slate-500">
            <span className="font-semibold text-slate-700">Tip:</span> Your changes are only published once you hit save.
          </div>
          <button type="button" onClick={handleSubmit} disabled={saving || loading}
            className="flex items-center gap-2 px-8 py-3 bg-[var(--primary)] text-white rounded-xl hover:opacity-90 transition-all duration-200 font-bold shadow-lg shadow-[var(--primary)]/25 disabled:opacity-50 disabled:cursor-not-allowed">
            {saving ? "Saving..." : "Save Changes"}
          </button>
        </div>
      </div>
    </div>
  )
}
