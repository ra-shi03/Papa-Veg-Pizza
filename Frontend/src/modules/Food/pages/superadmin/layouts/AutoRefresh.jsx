import { useCallback, useEffect, useRef, useState } from "react"
import { useLocation } from "react-router-dom"

// Keeps the open super admin page up to date without a manual reload.
//
// Every page loads its own data when it opens. So, every REFRESH_MS, a fresh copy of the page is opened out of sight; once
// its requests have finished it takes the place of the old copy (same scroll position, no spinner, no flicker). Nothing
// changes while the person is working: the refresh waits when a form has been edited, a dialog is open, the browser tab is
// hidden, or they clicked or typed within the last PAUSE_MS. Pages that must not be reopened (live tracking, create / edit
// forms) are skipped.
const REFRESH_MS = (typeof window !== "undefined" && Number(window.__PVP_REFRESH_MS)) || 30 * 1000
const PAUSE_MS = (typeof window !== "undefined" && Number(window.__PVP_PAUSE_MS)) || 3 * 60 * 1000
const GIVE_UP_MS = 12 * 1000
const SKIP = /(tracking|\/create|\/new\b|\/add\b|\/edit|login)/i

// How many requests are in flight right now (axios uses XHR; fetch is counted too)
let inFlight = 0
if (typeof window !== "undefined" && !window.__pvpRequestCounter) {
  window.__pvpRequestCounter = true
  const send = XMLHttpRequest.prototype.send
  XMLHttpRequest.prototype.send = function patchedSend(...args) {
    inFlight += 1
    let done = false
    const finish = () => { if (!done) { done = true; inFlight = Math.max(0, inFlight - 1) } }
    this.addEventListener("loadend", finish)
    return send.apply(this, args)
  }
  const nativeFetch = window.fetch
  window.fetch = function patchedFetch(...args) {
    inFlight += 1
    return nativeFetch.apply(this, args).finally(() => { inFlight = Math.max(0, inFlight - 1) })
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

export default function AutoRefresh({ children }) {
  const { pathname } = useLocation()
  const box = useRef(null)
  // two slots: one is shown; the other is opened out of sight and swapped in when it has loaded
  const [slots, setSlots] = useState({ shown: "a", gen: { a: 1, b: 0 }, opening: null })
  const state = useRef({ dirty: false, lastTouch: 0, lastRefresh: Date.now(), busy: false, path: pathname })

  // a new page starts clean (the slots are keyed by the path, so the page itself opens once)
  useEffect(() => {
    state.current = { ...state.current, dirty: false, lastTouch: 0, lastRefresh: Date.now(), path: pathname }
    setSlots((s) => ({ ...s, opening: null }))
  }, [pathname])

  // what the person is doing
  useEffect(() => {
    const el = box.current
    if (!el) return undefined
    const touch = () => { state.current.lastTouch = Date.now() }
    const edit = () => { state.current.dirty = true; touch() }
    el.addEventListener("pointerdown", touch, true)
    el.addEventListener("keydown", touch, true)
    el.addEventListener("input", edit, true)
    el.addEventListener("change", edit, true)
    return () => {
      el.removeEventListener("pointerdown", touch, true)
      el.removeEventListener("keydown", touch, true)
      el.removeEventListener("input", edit, true)
      el.removeEventListener("change", edit, true)
    }
  }, [])

  const refresh = useCallback(async () => {
    const st = state.current
    if (st.busy || document.visibilityState !== "visible" || SKIP.test(st.path)) return
    if (st.dirty || Date.now() - st.lastTouch < PAUSE_MS) return
    if (document.querySelector('[role="dialog"], [aria-modal="true"]') || box.current?.querySelector(".fixed.inset-0")) return
    st.busy = true
    const pathAtStart = st.path
    let target = null
    setSlots((s) => {
      target = s.shown === "a" ? "b" : "a"
      return { ...s, gen: { ...s.gen, [target]: s.gen[target] + 1 }, opening: target }
    })
    try {
      // wait until the new copy has finished loading (no request running for a moment)
      const started = Date.now()
      let quiet = 0
      await sleep(600)
      while (quiet < 3 && Date.now() - started < GIVE_UP_MS) {
        quiet = inFlight === 0 ? quiet + 1 : 0
        await sleep(150)
      }
      const left = state.current.path !== pathAtStart || state.current.dirty || Date.now() - state.current.lastTouch < PAUSE_MS
      if (quiet >= 3 && !left) {
        const y = window.scrollY
        setSlots((s) => ({ ...s, shown: target, opening: null }))
        requestAnimationFrame(() => window.scrollTo(0, y))
        st.lastRefresh = Date.now()
      } else {
        setSlots((s) => ({ ...s, opening: null }))
      }
    } finally {
      st.busy = false
    }
  }, [])

  useEffect(() => {
    const timer = setInterval(refresh, REFRESH_MS)
    // coming back to the tab: catch up at once if it has been a while
    const onVisible = () => { if (document.visibilityState === "visible" && Date.now() - state.current.lastRefresh > REFRESH_MS) refresh() }
    document.addEventListener("visibilitychange", onVisible)
    window.addEventListener("focus", onVisible)
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); window.removeEventListener("focus", onVisible) }
  }, [refresh])

  return (
    <div ref={box} className="relative">
      {["a", "b"].map((name) => {
        const live = name === slots.shown || name === slots.opening
        if (!live || !slots.gen[name]) return null
        const hidden = name !== slots.shown
        return (
          <div key={`${name}${slots.gen[name]}${pathname}`} aria-hidden={hidden || undefined} inert={hidden || undefined}
            className={hidden ? "pointer-events-none invisible absolute inset-x-0 top-0 h-screen overflow-hidden" : undefined}>
            {children}
          </div>
        )
      })}
    </div>
  )
}
