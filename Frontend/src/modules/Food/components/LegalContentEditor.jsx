import { useEffect, useRef, useState } from "react"
import { ArrowDown, ArrowUp, FileText, ListPlus, Plus, Trash2 } from "lucide-react"
import { Textarea } from "@food/components/ui/textarea"

// A friendly editor for policy text. The page is a list of sections (a heading plus points); the stored text is still
// the same "# Heading / - point" text, so the preview, the apps and the plain text editor all keep working.
//   Enter adds the next point, Backspace on an empty point removes it, pasting several lines makes several points.

let nextId = 1
const uid = () => nextId++

export const parseSections = (text) => {
  const sections = []
  let current = null
  const ensure = () => { if (!current) { current = { id: uid(), level: 1, title: "", items: [] }; sections.push(current) } return current }
  for (const raw of String(text || "").replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trim()
    if (!line) continue
    const heading = line.match(/^(#{1,3})\s+(.*)$/)
    if (heading) { current = { id: uid(), level: heading[1].length, title: heading[2], items: [] }; sections.push(current); continue }
    const bullet = line.match(/^[-*]\s+(.*)$/)
    ensure().items.push({ id: uid(), text: bullet ? bullet[1] : line, plain: !bullet })
  }
  return sections
}

export const serializeSections = (sections) =>
  sections
    .map((s) => {
      const heading = s.title.trim() ? `${"#".repeat(s.level || 1)} ${s.title.trim()}` : ""
      const points = s.items.filter((i) => i.text.trim()).map((i) => (i.plain ? i.text.trim() : `- ${i.text.trim()}`))
      return [heading, ...points].filter(Boolean).join("\n")
    })
    .filter(Boolean)
    .join("\n\n")

function PointInput({ value, onChange, onEnter, onBackspaceEmpty, onPasteLines, inputRef, placeholder }) {
  const ref = useRef(null)
  const fit = () => { const el = ref.current; if (el) { el.style.height = "auto"; el.style.height = `${el.scrollHeight}px` } }
  useEffect(fit, [value])
  return (
    <textarea
      ref={(el) => { ref.current = el; inputRef?.(el) }}
      rows={1}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value.replace(/\n/g, " "))}
      onKeyDown={(e) => {
        if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); onEnter() }
        else if (e.key === "Backspace" && value === "") { e.preventDefault(); onBackspaceEmpty() }
      }}
      onPaste={(e) => {
        const text = e.clipboardData.getData("text")
        const lines = text.split(/\r?\n/).map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s+/, "").trim()).filter(Boolean)
        if (lines.length > 1) { e.preventDefault(); onPasteLines(lines) }
      }}
      className="flex-1 resize-none overflow-hidden rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm leading-relaxed text-slate-700 outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/20"
    />
  )
}

export default function LegalContentEditor({ value, onChange, placeholder = "Write the text here..." }) {
  const [mode, setMode] = useState("guided")
  const [sections, setSections] = useState(() => parseSections(value))
  const lastEmitted = useRef(value)
  const pointRefs = useRef({})
  const pendingFocus = useRef(null)

  // A new text from outside (the page loaded or saved) replaces the sections; our own changes do not
  useEffect(() => {
    if (value !== lastEmitted.current) { lastEmitted.current = value; setSections(parseSections(value)) }
  }, [value])

  useEffect(() => {
    if (pendingFocus.current && pointRefs.current[pendingFocus.current]) { pointRefs.current[pendingFocus.current].focus(); pendingFocus.current = null }
  })

  const commit = (next) => {
    setSections(next)
    const text = serializeSections(next)
    lastEmitted.current = text
    onChange(text)
  }
  const patchSection = (id, patch) => commit(sections.map((s) => (s.id === id ? { ...s, ...patch } : s)))
  const updateItems = (sid, fn) => commit(sections.map((s) => (s.id === sid ? { ...s, items: fn(s.items) } : s)))
  const move = (index, dir) => {
    const j = index + dir
    if (j < 0 || j >= sections.length) return
    const next = [...sections]; [next[index], next[j]] = [next[j], next[index]]
    commit(next)
  }
  const addSection = () => { const s = { id: uid(), level: 1, title: "", items: [{ id: uid(), text: "", plain: false }] }; pendingFocus.current = s.items[0].id; commit([...sections, s]) }
  const addPointAfter = (sid, afterId, texts = [""]) => {
    const fresh = texts.map((text) => ({ id: uid(), text, plain: false }))
    pendingFocus.current = fresh[fresh.length - 1].id
    updateItems(sid, (items) => {
      const at = afterId ? items.findIndex((i) => i.id === afterId) + 1 : items.length
      return [...items.slice(0, at), ...fresh, ...items.slice(at)]
    })
  }

  if (mode === "text") {
    return (
      <div>
        <div className="mb-2 flex items-center justify-between">
          <p className="text-xs text-slate-500">Plain text: <span className="font-mono"># Heading</span>, <span className="font-mono">- point</span>, <span className="font-mono">**bold**</span>.</p>
          <button type="button" onClick={() => { setSections(parseSections(value)); setMode("guided") }} className="text-xs font-semibold text-[var(--primary)] hover:underline">Back to the guided editor</button>
        </div>
        <Textarea value={value} onChange={(e) => { lastEmitted.current = e.target.value; onChange(e.target.value) }} placeholder={placeholder}
          className="min-h-[500px] w-full text-sm text-slate-700 leading-relaxed resize-y border-slate-200 focus:border-[var(--primary)] bg-slate-50/30" />
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">
          Add a section for each topic, then its points. Press <kbd className="rounded border border-slate-300 bg-slate-50 px-1">Enter</kbd> for the next point, or paste a list to add many at once.
        </p>
        <button type="button" onClick={() => setMode("text")} className="inline-flex items-center gap-1 text-xs font-semibold text-slate-500 hover:text-slate-800">
          <FileText className="h-3.5 w-3.5" /> Edit as plain text
        </button>
      </div>

      {sections.length === 0 && (
        <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50/50 p-8 text-center">
          <p className="text-sm font-medium text-slate-700">Nothing written yet</p>
          <p className="mt-1 text-xs text-slate-500">Start with a section, for example "Your Account", then add its points.</p>
        </div>
      )}

      {sections.map((section, index) => (
        <div key={section.id} className="rounded-xl border border-slate-200 bg-slate-50/40 p-4">
          <div className="flex items-center gap-2">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--primary)]/10 text-xs font-bold text-[var(--primary)]">{index + 1}</span>
            <input
              value={section.title}
              onChange={(e) => patchSection(section.id, { title: e.target.value })}
              placeholder="Section heading, for example: Payments"
              className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-900 outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/20"
            />
            <button type="button" onClick={() => move(index, -1)} disabled={index === 0} title="Move up" className="rounded-md p-1.5 text-slate-500 hover:bg-white disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button>
            <button type="button" onClick={() => move(index, 1)} disabled={index === sections.length - 1} title="Move down" className="rounded-md p-1.5 text-slate-500 hover:bg-white disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button>
            <button type="button" onClick={() => { if (!section.items.length || section.items.every((i) => !i.text.trim()) || window.confirm("Delete this section and its points?")) commit(sections.filter((s) => s.id !== section.id)) }}
              title="Delete section" className="rounded-md p-1.5 text-red-500 hover:bg-red-50"><Trash2 className="h-4 w-4" /></button>
          </div>

          <ul className="mt-3 space-y-2 pl-8">
            {section.items.map((item, pi) => (
              <li key={item.id} className="flex items-start gap-2">
                <span className="mt-3 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                <PointInput
                  value={item.text}
                  placeholder="Write a point"
                  inputRef={(el) => { if (el) pointRefs.current[item.id] = el; else delete pointRefs.current[item.id] }}
                  onChange={(text) => updateItems(section.id, (items) => items.map((i) => (i.id === item.id ? { ...i, text } : i)))}
                  onEnter={() => addPointAfter(section.id, item.id)}
                  onBackspaceEmpty={() => {
                    const prev = section.items[pi - 1] || section.items[pi + 1]
                    if (prev) pendingFocus.current = prev.id
                    updateItems(section.id, (items) => items.filter((i) => i.id !== item.id))
                  }}
                  onPasteLines={(lines) => {
                    const fresh = lines.map((text) => ({ id: uid(), text, plain: false }))
                    pendingFocus.current = fresh[fresh.length - 1].id
                    updateItems(section.id, (items) => {
                      const at = items.findIndex((i) => i.id === item.id)
                      const base = items[at].text.trim() ? items : items.filter((i) => i.id !== item.id)
                      const pos = items[at].text.trim() ? at + 1 : at
                      return [...base.slice(0, pos), ...fresh, ...base.slice(pos)]
                    })
                  }}
                />
                <button type="button" onClick={() => updateItems(section.id, (items) => items.filter((i) => i.id !== item.id))} title="Delete point" className="mt-1.5 rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-500"><Trash2 className="h-3.5 w-3.5" /></button>
              </li>
            ))}
          </ul>

          <button type="button" onClick={() => addPointAfter(section.id, null)} className="ml-8 mt-3 inline-flex items-center gap-1.5 rounded-lg border border-dashed border-slate-300 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:border-[var(--primary)] hover:text-[var(--primary)]">
            <ListPlus className="h-3.5 w-3.5" /> Add point
          </button>
        </div>
      ))}

      <button type="button" onClick={addSection} className="inline-flex items-center gap-2 rounded-xl bg-[var(--primary)] px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90">
        <Plus className="h-4 w-4" /> Add section
      </button>
    </div>
  )
}
