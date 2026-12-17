import { useEffect, useState } from "react"
import { adminAPI } from "@food/api"

/**
 * What every admin invoice is printed with: business name, GSTIN and FSSAI (Business Setup) and the prefix, number
 * format, footer and terms (Settings > Invoice Settings). `override` previews values that are not saved yet.
 */
export function useInvoiceSettings(enabled = true, override) {
  const [info, setInfo] = useState(null)

  useEffect(() => {
    if (!enabled) return
    adminAPI.getPublicBusinessSettings()
      .then((res) => setInfo(res?.data?.data || null))
      .catch(() => {})
  }, [enabled])

  const invoice = { prefix: "PVP-", numberFormat: "YEAR-SEQ", footer: "", terms: "", ...info?.invoice, ...override }
  return {
    companyName: info?.companyName || "Papa Veg Pizza",
    footer: invoice.footer || "Thank you for your order!",
    terms: invoice.terms,
    // Only what has actually been filled in is printed
    taxIds: [info?.fssai && `FSSAI: ${info.fssai}`, info?.gstin && `GSTIN: ${info.gstin}`].filter(Boolean).join(" | "),
    number: (orderNumber, date) => {
      const sequence = String(orderNumber || "").replace(/^[A-Za-z]+-/, "")
      const year = new Date(date || Date.now()).getFullYear()
      return `${invoice.prefix}${invoice.numberFormat === "YEAR-SEQ" ? `${year || new Date().getFullYear()}-` : ""}${sequence}`
    },
  }
}

/** Text typed by an admin, made safe for the HTML print window. */
export const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c])
