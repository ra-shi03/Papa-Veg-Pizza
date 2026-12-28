// Files the store panel makes: the completed orders report (PDF), an order's tax invoice (PDF, print, preview) and
// plain CSV downloads of what a screen shows. Everything comes from the server; nothing here is made up.
import { jsPDF } from "jspdf"
import autoTable from "jspdf-autotable"
import { downloadFile } from "@/shared/utils/downloadUtils"

const rs = (n) => `Rs. ${(Math.round((Number(n) || 0) * 100) / 100).toFixed(2)}`
const when = (v) => (v ? new Date(v).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "")
const day = (v) => (v ? new Date(v).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "")
const esc = (v) => String(v ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;")

/** YYYY-MM-DD in the browser's local day. */
export const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`

// ------------------------------------------------------------------------------------------ CSV

// a cell a spreadsheet would run as a formula (=, +, -, @) is written as text
const csvCell = (v) => {
  let s = String(v ?? "")
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}

/** Downloads rows as a CSV that opens in Excel. columns: [[key or (row) => value, header], ...] */
export function downloadCsv(fileName, columns, rows) {
  const lines = [columns.map(([, h]) => h), ...rows.map((r) => columns.map(([k]) => (typeof k === "function" ? k(r) : r?.[k])))]
  const csv = `\uFEFF${lines.map((l) => l.map(csvCell).join(",")).join("\r\n")}`
  downloadFile({ data: csv, filename: fileName, type: "text/csv;charset=utf-8" })
}

// ------------------------------------------------------------------------------------------ completed orders report

const REPORT_COLUMNS = [
  ["orderId", "Order"], ["placedAt", "Placed"], ["customer", "Customer"], ["orderType", "Type"], ["payment", "Payment"],
  ["itemCount", "Items"], ["subtotal", "Food"], ["discount", "Discount"], ["cgst", "CGST"], ["sgst", "SGST"], ["total", "Total"],
]

export function downloadReportPdf(report) {
  const doc = new jsPDF({ orientation: "landscape" })
  doc.setFontSize(14)
  doc.text(`Completed orders${report.storeName ? ` - ${report.storeName}` : ""}`, 14, 14)
  doc.setFontSize(9)
  doc.text(`${report.from === report.to ? report.from : `${report.from} to ${report.to}`} · ${report.totals.orders} orders · Total billed ${rs(report.totals.total)}`, 14, 20)
  autoTable(doc, {
    startY: 25,
    head: [REPORT_COLUMNS.map(([, h]) => h)],
    body: report.rows.map((r) => REPORT_COLUMNS.map(([k]) => (k === "placedAt" ? when(r[k]) : ["subtotal", "discount", "cgst", "sgst", "total"].includes(k) ? rs(r[k]) : r[k]))),
    foot: [["Total", "", "", "", "", "", rs(report.totals.subtotal), rs(report.totals.discount), rs(report.totals.cgst), rs(report.totals.sgst), rs(report.totals.total)]],
    styles: { fontSize: 7 },
    headStyles: { fillColor: [40, 40, 40] },
  })
  doc.save(report.fileName.replace(/\.csv$/, ".pdf"))
}

// ------------------------------------------------------------------------------------------ tax invoice

/** The invoice as a standalone HTML page (preview and print). */
export function invoiceHtml(inv) {
  const c = inv.charges
  const row = (label, value, bold) => `<tr${bold ? ' class="total"' : ""}><td>${esc(label)}</td><td class="r">${esc(value)}</td></tr>`
  const half = c.gstRate ? c.gstRate / 2 : 0
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(inv.invoiceNumber)}</title>
<style>
body{font-family:Arial,sans-serif;color:#222;padding:28px;font-size:12px}
.box{max-width:760px;margin:auto}
h1{font-size:18px;margin:0 0 4px}
.muted{color:#666}
.grid{display:flex;justify-content:space-between;gap:24px;margin:16px 0}
table{width:100%;border-collapse:collapse;margin-top:8px}
th,td{padding:6px 4px;border-bottom:1px solid #eee;text-align:left;vertical-align:top}
th{background:#f4f4f4}
.r{text-align:right}
.total td{font-weight:bold;border-top:2px solid #333}
.warn{background:#fff4e5;border:1px solid #f5c26b;padding:8px;border-radius:6px;margin-bottom:12px}
@media print{.warn{display:none}}
</style></head><body><div class="box">
${inv.missing?.length ? `<div class="warn">Business Settings is missing the ${esc(inv.missing.join(" and "))}. The super admin should fill it in before invoices are given to customers.</div>` : ""}
<h1>TAX INVOICE</h1>
<div class="muted">Invoice ${esc(inv.invoiceNumber)} · ${esc(day(inv.invoiceDate))} · Order #${esc(inv.orderNumber)}</div>
<div class="grid">
  <div><b>${esc(inv.seller.name || "")}</b><br>${esc(inv.seller.address)}${inv.seller.gstin ? `<br>GSTIN: ${esc(inv.seller.gstin)}` : ""}${inv.seller.fssai ? `<br>FSSAI: ${esc(inv.seller.fssai)}` : ""}${inv.seller.phone ? `<br>${esc(inv.seller.phone)}` : ""}${inv.seller.email ? `<br>${esc(inv.seller.email)}` : ""}</div>
  <div><b>Outlet</b><br>${esc(inv.outlet.name)}<br>${esc(inv.outlet.address)}${inv.outlet.phone ? `<br>${esc(inv.outlet.phone)}` : ""}</div>
  <div><b>Bill to</b><br>${esc(inv.customer.name)}${inv.customer.phone ? `<br>${esc(inv.customer.phone)}` : ""}${inv.customer.address ? `<br>${esc(inv.customer.address)}` : ""}<br>${esc(inv.orderType)} · ${esc(inv.payment.method)}</div>
</div>
<table><thead><tr><th>Item</th><th class="r">Qty</th><th class="r">Rate</th><th class="r">Amount</th></tr></thead><tbody>
${inv.lines.map((l) => `<tr><td>${esc(l.name)}${l.details ? `<br><span class="muted">${esc(l.details)}</span>` : ""}</td><td class="r">${l.quantity}</td><td class="r">${rs(l.rate)}</td><td class="r">${rs(l.amount)}</td></tr>`).join("")}
</tbody></table>
<table style="max-width:360px;margin-left:auto">
${row("Item total", rs(c.subtotal))}
${c.discount ? row(`Discount${c.couponCode ? ` (${c.couponCode})` : ""}`, `- ${rs(c.discount)}`) : ""}
${c.handlingFee ? row("Handling charge", rs(c.handlingFee)) : ""}
${row(`Taxable value (SAC ${inv.sac})`, rs(c.taxable))}
${row(`CGST${half ? ` @ ${half}%` : ""}`, rs(c.cgst))}
${row(`SGST${half ? ` @ ${half}%` : ""}`, rs(c.sgst))}
${c.packagingFee ? row("Packaging", rs(c.packagingFee)) : ""}
${c.deliveryFee ? row("Delivery fee", rs(c.deliveryFee)) : ""}
${c.platformFee ? row("Platform fee", rs(c.platformFee)) : ""}
${row("Total", rs(c.total), true)}
</table>
<p class="muted" style="margin-top:24px">This is a computer generated invoice.</p>
</div></body></html>`
}

export function downloadInvoicePdf(inv) {
  const c = inv.charges
  const doc = new jsPDF()
  doc.setFontSize(15)
  doc.text("TAX INVOICE", 14, 16)
  doc.setFontSize(9)
  doc.text(`Invoice ${inv.invoiceNumber}  ·  ${day(inv.invoiceDate)}  ·  Order #${inv.orderNumber}`, 14, 22)
  const seller = [inv.seller.name, inv.seller.address, inv.seller.gstin && `GSTIN: ${inv.seller.gstin}`, inv.seller.fssai && `FSSAI: ${inv.seller.fssai}`].filter(Boolean)
  const outlet = ["Outlet", inv.outlet.name, inv.outlet.address].filter(Boolean)
  const buyer = ["Bill to", inv.customer.name, inv.customer.phone, inv.customer.address, `${inv.orderType} · ${inv.payment.method}`].filter(Boolean)
  const col = (lines, x) => lines.forEach((l, i) => doc.text(doc.splitTextToSize(String(l), 58), x, 30 + i * 5))
  col(seller, 14); col(outlet, 78); col(buyer, 142)
  const half = c.gstRate ? c.gstRate / 2 : 0
  autoTable(doc, {
    startY: 62,
    head: [["Item", "Qty", "Rate", "Amount"]],
    body: inv.lines.map((l) => [l.details ? `${l.name}\n${l.details}` : l.name, l.quantity, rs(l.rate), rs(l.amount)]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [40, 40, 40] },
    columnStyles: { 1: { halign: "right" }, 2: { halign: "right" }, 3: { halign: "right" } },
  })
  const rows = [
    ["Item total", rs(c.subtotal)],
    ...(c.discount ? [[`Discount${c.couponCode ? ` (${c.couponCode})` : ""}`, `- ${rs(c.discount)}`]] : []),
    ...(c.handlingFee ? [["Handling charge", rs(c.handlingFee)]] : []),
    [`Taxable value (SAC ${inv.sac})`, rs(c.taxable)],
    [`CGST${half ? ` @ ${half}%` : ""}`, rs(c.cgst)],
    [`SGST${half ? ` @ ${half}%` : ""}`, rs(c.sgst)],
    ...(c.packagingFee ? [["Packaging", rs(c.packagingFee)]] : []),
    ...(c.deliveryFee ? [["Delivery fee", rs(c.deliveryFee)]] : []),
    ...(c.platformFee ? [["Platform fee", rs(c.platformFee)]] : []),
    ["Total", rs(c.total)],
  ]
  autoTable(doc, {
    startY: (doc.lastAutoTable?.finalY || 80) + 4,
    body: rows,
    theme: "plain",
    margin: { left: 110 },
    styles: { fontSize: 8 },
    columnStyles: { 1: { halign: "right" } },
    didParseCell: (d) => { if (d.row.index === rows.length - 1) d.cell.styles.fontStyle = "bold" },
  })
  doc.setFontSize(7)
  doc.text("This is a computer generated invoice.", 14, (doc.lastAutoTable?.finalY || 120) + 10)
  doc.save(`${inv.invoiceNumber}.pdf`)
}

/** Opens the invoice in a new window; print=true opens the print dialog straight away. */
export function openInvoiceWindow(inv, { print = false } = {}) {
  const w = window.open("", "_blank")
  if (!w) return false
  w.document.write(invoiceHtml(inv).replace("<body>", print ? '<body onload="window.print()">' : "<body>"))
  w.document.close()
  return true
}
