import React, { useEffect, useLayoutEffect, useState } from "react"
import { format as dateFnsFormat } from "date-fns"
import { adminAPI } from "@food/api"

// Settings > Localization, applied to the super admin, franchise and store panels (never the customer or rider app).
// <PanelLocale> wraps each panel in app/routes.jsx. While one is open:
//  - dates, times and numbers written with toLocale*String / Intl.NumberFormat follow the chosen timezone, date format
//    and number format, so every screen and export agrees without each one reading the settings;
//  - the ₹ sign and, in Hindi, the known labels (panelHindi.js) are replaced on the page. Text that is not in the list
//    (names, addresses, typed text) stays as it is.
// Business days and reports stay on India time: the server works those out.

const DEFAULTS = { symbol: "₹", numberFormat: "IN", language: "English (IN)", timezone: "Asia/Kolkata", dateFormat: "DD/MM/YYYY" }
const KEY = "panel_locale"
const BROWSER_ZONE = Intl.DateTimeFormat().resolvedOptions().timeZone

let current = { ...DEFAULTS }
try { current = { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || "{}") } } catch { /* first visit */ }
let open = 0 // panels on screen

const pick = (s) => ({
  symbol: s.currencySymbol || DEFAULTS.symbol, numberFormat: s.numberFormat || DEFAULTS.numberFormat, language: s.language || DEFAULTS.language,
  timezone: s.timezone || DEFAULTS.timezone, dateFormat: s.dateFormat || DEFAULTS.dateFormat,
})
const store = (next) => {
  const changed = JSON.stringify(next) !== JSON.stringify(current)
  current = next
  try { localStorage.setItem(KEY, JSON.stringify(next)) } catch { /* private window */ }
  return changed
}

// ---- dates and numbers

const native = {
  all: Date.prototype.toLocaleString, date: Date.prototype.toLocaleDateString, time: Date.prototype.toLocaleTimeString,
  number: Number.prototype.toLocaleString, NumberFormat: Intl.NumberFormat,
}
const DATE_KEYS = ["weekday", "era", "year", "month", "day", "dateStyle"]
const TIME_KEYS = ["hour", "minute", "second", "fractionalSecondDigits", "dayPeriod", "timeStyle"]
const only = (options, keys) => Object.fromEntries(Object.entries(options).filter(([k, v]) => keys.includes(k) && v !== undefined))
const textLocale = () => ({ Hindi: "hi-IN-u-nu-latn", "English (US)": "en-US" }[current.language] || "en-IN")
const numberLocale = (locale) => (current.numberFormat === "US" && (locale === undefined || locale === "en-IN") ? "en-US" : locale === undefined ? "en-IN" : locale)

/** A calendar day picked on this computer (local midnight) is that day in every timezone. */
const isDayOnly = (d) => !d.getHours() && !d.getMinutes() && !d.getSeconds() && !d.getMilliseconds()

function dateText(d, zone) {
  const parts = Object.fromEntries(new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "2-digit", year: "numeric", ...zone }).formatToParts(d).map((p) => [p.type, p.value]))
  return current.dateFormat === "YYYY-MM-DD" ? `${parts.year}-${parts.month}-${parts.day}` : `${parts.day}/${parts.month}/${parts.year}`
}

function write(kind, d, locale, options = {}) {
  const dates = only(options || {}, DATE_KEYS)
  const times = only(options || {}, TIME_KEYS)
  const weekdayOnly = Object.keys(dates).join() === "weekday" && !Object.keys(times).length
  // en-CA / sv-SE build YYYY-MM-DD for the server and "Monday" is compared with a saved day: not display text
  if (Number.isNaN(d.getTime()) || /^(en-CA|sv)/.test(String(locale)) || (weekdayOnly && String(locale) === "en-US")) return native[kind].call(d, locale, options)
  const timeZone = options?.timeZone || (current.timezone === BROWSER_ZONE || isDayOnly(d) ? undefined : current.timezone)
  const zone = timeZone ? { timeZone } : {}
  const loc = textLocale()
  const showsDate = Object.keys(dates).length > 0 || kind === "date" || (kind === "all" && !Object.keys(times).length)
  const showsTime = Object.keys(times).length > 0 || kind === "time" || (kind === "all" && !Object.keys(dates).length)
  const fullDate = !Object.keys(dates).length || dates.dateStyle || (dates.day && dates.month && dates.year)
  if (!showsDate || !fullDate) return native[kind].call(d, loc, { ...options, ...zone })
  const weekday = dates.weekday ? `${native.date.call(d, loc, { weekday: dates.weekday, ...zone })}, ` : ""
  const hour12 = options?.hour12 === undefined ? {} : { hour12: options.hour12 }
  return `${weekday}${dateText(d, zone)}${showsTime ? `, ${native.time.call(d, loc, { ...times, ...hour12, ...zone })}` : ""}`
}

function patch() {
  Date.prototype.toLocaleString = function (l, o) { return write("all", this, l, o) }
  Date.prototype.toLocaleDateString = function (l, o) { return write("date", this, l, o) }
  Date.prototype.toLocaleTimeString = function (l, o) { return write("time", this, l, o) }
  Number.prototype.toLocaleString = function (l, o) { return native.number.call(this, numberLocale(l), o) }
  Intl.NumberFormat = new Proxy(native.NumberFormat, {
    construct: (T, [l, o]) => new T(numberLocale(l), o),
    apply: (T, _, [l, o]) => new T(numberLocale(l), o),
  })
}
function unpatch() {
  Date.prototype.toLocaleString = native.all
  Date.prototype.toLocaleDateString = native.date
  Date.prototype.toLocaleTimeString = native.time
  Number.prototype.toLocaleString = native.number
  Intl.NumberFormat = native.NumberFormat
}

/** date-fns `format` for the panels: the display patterns follow the settings, file-name patterns are left alone. */
export function format(value, pattern) {
  const d = new Date(value)
  if (!open || !/MMM/.test(pattern)) return dateFnsFormat(d, pattern)
  return d.toLocaleString("en-IN", {
    day: "2-digit", month: "short", ...(/yyyy/.test(pattern) ? { year: "numeric" } : {}),
    ...(/mm/.test(pattern) ? { hour: "2-digit", minute: "2-digit", hour12: true } : {}),
  })
}

// ---- text on the page

let words = null // the Hindi list, loaded only when it is chosen
const seen = new WeakMap() // text node -> { src, out }, so a change of language starts from the original words
const seenAttrs = new WeakMap()
const ATTRS = ["placeholder", "title", "aria-label"]
// icon fonts write the icon's name as text; what people type or what is marked is never touched
const SKIP = "script, style, textarea, code, pre, [contenteditable=true], [data-no-translate], .material-symbols-outlined, .material-icons"

function translate(src) {
  let out = current.symbol === "₹" ? src : src.replace(/₹\s?/g, `${current.symbol} `)
  if (words && /[A-Za-z]{2}/.test(out)) {
    const [, before, core, after] = out.match(/^([^A-Za-z]*)([\s\S]*?)([^A-Za-z)%]*)$/) || []
    const key = core?.replace(/\s+/g, " ").toLowerCase()
    const hindi = key && Object.prototype.hasOwnProperty.call(words, key) ? words[key] : null
    if (hindi) out = `${before}${hindi}${after}`
  }
  return out
}

function doText(node) {
  const now = node.nodeValue
  const old = seen.get(node)
  const src = old && now === old.out ? old.src : now
  const out = translate(src)
  if (out === now && src === now) return
  const parent = node.parentElement
  if (!parent || parent.closest(SKIP)) return
  // an <option> without a value uses its text as the value: keep the original one for the form
  if (parent.tagName === "OPTION" && !parent.hasAttribute("value")) parent.setAttribute("value", src.trim())
  seen.set(node, { src, out })
  if (out !== now) node.nodeValue = out
}
function doAttrs(el) {
  for (const name of ATTRS) {
    const now = el.getAttribute(name)
    if (!now) continue
    const saved = seenAttrs.get(el) || {}
    const src = saved[name] && now === saved[name].out ? saved[name].src : now
    const out = translate(src)
    if (out === now && src === now) continue
    seenAttrs.set(el, { ...saved, [name]: { src, out } })
    if (out !== now) el.setAttribute(name, out)
  }
}
function doTree(root) {
  if (root.nodeType === Node.TEXT_NODE) return doText(root)
  if (root.nodeType !== Node.ELEMENT_NODE) return
  doAttrs(root)
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT)
  while (walker.nextNode()) walker.currentNode.nodeType === Node.TEXT_NODE ? doText(walker.currentNode) : doAttrs(walker.currentNode)
}

let observer = null
async function applyText() {
  if (current.language === "Hindi" && !words) words = (await import("./panelHindi")).default
  if (current.language !== "Hindi") words = null
  if (!open) return
  document.documentElement.lang = words ? "hi" : "en"
  if (words || current.symbol !== "₹") {
    observer ||= new MutationObserver((list) => list.forEach((m) => {
      if (m.type === "characterData") doText(m.target)
      else if (m.type === "attributes") doAttrs(m.target)
      else m.addedNodes.forEach(doTree)
    }))
    observer.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS })
  } else if (observer) {
    observer.disconnect()
    observer = null
  }
  doTree(document.body)
}

/** Settings calls this after a save: the words change at once, dates and numbers as each screen is drawn again. */
export function refreshPanelLocale(platform) {
  if (platform && store(pick(platform))) applyText()
}

function start() {
  open += 1
  if (open === 1) patch()
}
function stop() {
  open -= 1
  if (open) return
  unpatch()
  observer?.disconnect()
  observer = null
  document.documentElement.lang = "en"
}

export default function PanelLocale({ children }) {
  const [version, setVersion] = useState(0)
  // before the panel's first draw, so its first dates are already right
  const [ready, setReady] = useState(false)
  useLayoutEffect(() => { start(); setReady(true); applyText(); return stop }, [])
  useEffect(() => {
    let live = true
    adminAPI.getPublicBusinessSettings({ fresh: true }).then((res) => {
      const { currency, localization } = res?.data?.data || {}
      if (!live || !localization) return
      const changed = store(pick({ ...localization, currencySymbol: currency?.symbol, numberFormat: currency?.numberFormat }))
      if (changed) { applyText(); setVersion((v) => v + 1) } // the page has only just opened: draw it again with the new settings
    }).catch(() => {})
    return () => { live = false }
  }, [])
  return ready ? <React.Fragment key={version}>{children}</React.Fragment> : null
}
