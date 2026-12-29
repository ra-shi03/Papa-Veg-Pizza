import React, { useState } from "react";
import { Modal, Button, Spin } from "antd";
import { FileText, Printer, Download, Eye, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { storeOrdersApi } from "../../api/storeOrdersApi";
import { downloadInvoicePdf, openInvoiceWindow } from "../utils/orderDocs";

// The order's tax invoice from the server (GET /food/store/orders/:id/invoice): the company's name and GSTIN from
// Business Settings, the outlet, the lines and the GST exactly as charged. Preview, PDF download and print use it as is.
export default function DownloadInvoiceModal({ visible, onClose, order, fetchInvoice = storeOrdersApi.invoice }) {
  const [loading, setLoading] = useState(false);
  const [invoice, setInvoice] = useState(null);

  if (!order) return null;
  const orderRef = order._id || order.orderMongoId || order.id || order.orderId || order.orderNumber;

  const load = async () => {
    if (invoice && invoice.orderRef === orderRef) return invoice.data;
    const data = await fetchInvoice(orderRef);
    setInvoice({ orderRef, data });
    if (data?.missing?.length) toast.warning(`Business Settings is missing the ${data.missing.join(" and ")}. Ask the super admin to fill it in.`);
    return data;
  };

  const handleAction = async (type) => {
    setLoading(true);
    try {
      const inv = await load();
      if (type === "download") {
        downloadInvoicePdf(inv);
        toast.success(`Saved ${inv.invoiceNumber}.pdf`);
      } else if (!openInvoiceWindow(inv, { print: type === "print" })) {
        toast.error("Allow pop-ups for this site to see or print the invoice.");
      }
    } catch (err) {
      toast.error(err?.response?.data?.message || err?.response?.data?.error || err.message || "Could not load the invoice");
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title={
        <div className="flex items-center gap-2 border-b border-zinc-100 dark:border-zinc-800 pb-3 pr-8">
          <FileText size={18} className="text-primary" />
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Download Tax Invoice</h3>
            <p className="text-[10px] text-zinc-400 font-semibold">Select an option below to manage billing invoices</p>
          </div>
        </div>
      }
      open={visible}
      onCancel={onClose}
      width={400}
      centered
      destroyOnClose
      footer={[
        <Button
          key="close"
          onClick={onClose}
          className="text-xs font-bold border border-zinc-250 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-200 rounded-full px-4 py-2 shadow-sm hover:bg-zinc-50 dark:hover:bg-zinc-800 active:scale-95 transition-all cursor-pointer"
        >
          Close
        </Button>
      ]}
    >
      <div className="py-6 space-y-4 text-center">
        {loading ? (
          <div className="py-6 flex flex-col items-center gap-2">
            <Spin size="medium" />
            <span className="text-xs font-bold text-zinc-400">Getting the invoice...</span>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div 
              onClick={() => handleAction("preview")}
              className="bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950 dark:hover:bg-zinc-900 border border-zinc-150 dark:border-zinc-800 p-4 rounded-2xl flex items-center justify-between cursor-pointer transition-all active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 text-left">
                <div className="p-2.5 bg-blue-50 text-blue-500 rounded-full">
                  <Eye size={16} />
                </div>
                <div>
                  <h4 className="text-xs font-black text-slate-800 dark:text-zinc-200">Preview Invoice</h4>
                  <p className="text-[10px] text-zinc-450">Open the invoice in a new tab</p>
                </div>
              </div>
              <ChevronRight size={14} className="text-zinc-400" />
            </div>

            <div 
              onClick={() => handleAction("download")}
              className="bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950 dark:hover:bg-zinc-900 border border-zinc-150 dark:border-zinc-800 p-4 rounded-2xl flex items-center justify-between cursor-pointer transition-all active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 text-left">
                <div className="p-2.5 bg-emerald-50 text-emerald-500 rounded-full">
                  <Download size={16} />
                </div>
                <div>
                  <h4 className="text-xs font-black text-slate-800 dark:text-zinc-200">Download PDF</h4>
                  <p className="text-[10px] text-zinc-450">Save the tax invoice as a PDF file</p>
                </div>
              </div>
              <ChevronRight size={14} className="text-zinc-400" />
            </div>

            <div 
              onClick={() => handleAction("print")}
              className="bg-slate-50 hover:bg-slate-100 dark:bg-zinc-950 dark:hover:bg-zinc-900 border border-zinc-150 dark:border-zinc-800 p-4 rounded-2xl flex items-center justify-between cursor-pointer transition-all active:scale-[0.99]"
            >
              <div className="flex items-center gap-3 text-left">
                <div className="p-2.5 bg-purple-50 text-purple-500 rounded-full">
                  <Printer size={16} />
                </div>
                <div>
                  <h4 className="text-xs font-black text-slate-800 dark:text-zinc-200">Print Invoice</h4>
                  <p className="text-[10px] text-zinc-450">Open the print dialog (A4)</p>
                </div>
              </div>
              <ChevronRight size={14} className="text-zinc-400" />
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
