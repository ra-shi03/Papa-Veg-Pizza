import { useEffect, useState } from "react"
import { adminAPI } from "@food/api"

// The currency the super admin chose in Settings > Localization (symbol, code, number format). Read once and shared by
// every report; until it arrives (or if it cannot be read) amounts use the Indian rupee.
const FALLBACK = { code: "INR", symbol: "\u20B9", numberFormat: "IN" }
let loaded = null
let pending = null
const listeners = new Set()

function load() {
  if (!pending) {
    pending = adminAPI.getPublicBusinessSettings({ fresh: true })
      .then((res) => {
        const c = res?.data?.data?.currency
        loaded = { code: c?.code || FALLBACK.code, symbol: c?.symbol || FALLBACK.symbol, numberFormat: c?.numberFormat || FALLBACK.numberFormat }
        listeners.forEach((fn) => fn(loaded))
      })
      .catch(() => { pending = null })
  }
}

export function useCurrency() {
  const [currency, setCurrency] = useState(loaded || FALLBACK)
  useEffect(() => {
    listeners.add(setCurrency)
    if (loaded) setCurrency(loaded)
    else load()
    // a quick re-read so a changed Settings value shows up on the next visit
    return () => { listeners.delete(setCurrency) }
  }, [])
  const locale = currency.numberFormat === "US" ? "en-US" : "en-IN"
  return {
    ...currency,
    /** "\u20B9 1,234.50" (the symbol, then the amount in the chosen number style) */
    money: (amount, digits = 2) => `${currency.symbol} ${Number(amount || 0).toLocaleString(locale, { minimumFractionDigits: digits, maximumFractionDigits: digits })}`,
    /** Large cards: 8.34K; in the Indian style also 1.25L (lakh) and 2.10Cr (crore), in the US style 1.25M and 2.10B. */
    compact: (amount) => {
      const n = Number(amount || 0)
      const abs = Math.abs(n)
      const steps = currency.numberFormat === "US"
        ? [[1e9, "B"], [1e6, "M"], [1e3, "K"]]
        : [[1e7, "Cr"], [1e5, "L"], [1e3, "K"]]
      const [size, unit] = steps.find(([limit]) => abs >= limit) || [1, ""]
      return `${currency.symbol} ${(n / size).toFixed(2)}${unit}`
    },
  }
}

/** Forget the saved copy (Settings calls this after saving Localization). */
export function resetCurrencyCache() { loaded = null; pending = null }
