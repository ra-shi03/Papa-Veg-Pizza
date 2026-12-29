import React from "react";
import { adminClient } from "@/services/api/axios";
import DownloadInvoiceModal from "../../../store-manager/orders/components/DownloadInvoiceModal";

// The same tax invoice the store prints, read through the franchise admin's own route
const fetchInvoice = (id) => adminClient.get(`/food/franchise/orders/${encodeURIComponent(id)}/invoice`, { _isFallback: true }).then((res) => res.data.data);

export default function OrderInvoiceModal({ isOpen, onClose, order }) {
  return <DownloadInvoiceModal visible={isOpen} onClose={onClose} order={order} fetchInvoice={fetchInvoice} />;
}
