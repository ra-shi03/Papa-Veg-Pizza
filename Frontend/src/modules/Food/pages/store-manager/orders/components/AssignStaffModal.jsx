import React, { useState, useEffect } from "react";
import { Modal, Select, Button, Avatar } from "antd";
import { UserCheck, Users } from "lucide-react";
import { useActiveKitchenStaff, useAssignStaff } from "../hooks/useActiveOrders";

// The store manager puts staff on an order: one list of people, no stations (pizza / baking / packaging are gone).
// Only staff the manager has clocked in are listed. The names show on the order everywhere, so the franchise admin can
// see who worked which order.
export default function AssignStaffModal({ visible, onClose, order }) {
  const [staffIds, setStaffIds] = useState([]);
  const { data: team = [], isLoading, refetch } = useActiveKitchenStaff("crew");

  // Only people who are clocked in are listed, and that changes during the day: reload every time the dialog opens
  // (and while it stays open), so someone who just clocked in shows up without refreshing the page.
  useEffect(() => {
    if (!visible) return undefined;
    refetch();
    const timer = setInterval(() => refetch(), 10000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  const assignStaffMutation = useAssignStaff();

  // Start from the people already on the order
  useEffect(() => {
    setStaffIds((order?.assignedStaffList || []).map((s) => s._id));
  }, [order, visible]);

  if (!order) return null;

  const getWorkloadStatus = (count) => {
    if (count <= 1) return { label: "Low Load", bg: "bg-green-50 text-green-700 border-green-200" };
    if (count <= 3) return { label: "Medium Load", bg: "bg-amber-50 text-amber-700 border-amber-200" };
    return { label: "High Load", bg: "bg-red-50 text-red-700 border-red-200" };
  };

  // Someone already on the order who is no longer clocked in still shows (by name), so saving does not silently drop them
  const known = new Map(team.map((s) => [s._id, s]));
  const extra = (order.assignedStaffList || []).filter((s) => !known.has(s._id));

  const handleSave = async () => {
    try {
      await assignStaffMutation.mutateAsync({ orderId: order._id, staffIds });
      onClose();
    } catch (error) {
      // Error handled by mutation toast
    }
  };

  const renderStaffOption = (staff) => {
    const workload = getWorkloadStatus(staff.currentActiveOrders || 0);
    return (
      <Select.Option key={staff._id} value={staff._id} label={staff.name}>
        <div className="flex items-center justify-between w-full py-1">
          <div className="flex items-center gap-2">
            <Avatar size="small" src={staff.avatar} className="border border-zinc-200">
              {staff.name.charAt(0)}
            </Avatar>
            <span className="font-semibold text-slate-800 dark:text-zinc-200 text-xs">{staff.name}</span>
          </div>
          <span className={`text-[10px] px-2 py-0.5 rounded-full border font-bold ${workload.bg}`}>
            {workload.label} ({staff.currentActiveOrders || 0} active)
          </span>
        </div>
      </Select.Option>
    );
  };

  return (
    <Modal
      title={
        <div className="flex items-center gap-2 border-b border-zinc-100 dark:border-zinc-800 pb-3 pr-8">
          <UserCheck size={18} className="text-primary" />
          <div>
            <h3 className="text-sm font-black text-slate-900 dark:text-white">Assign Staff</h3>
            <p className="text-[10px] text-zinc-400 font-semibold">Who is working on Order {order.orderNumber}</p>
          </div>
        </div>
      }
      open={visible}
      onCancel={onClose}
      width={480}
      centered
      destroyOnClose
      footer={[
        <Button
          key="cancel"
          onClick={onClose}
          className="text-xs font-bold border border-zinc-250 dark:border-zinc-800 bg-white dark:bg-zinc-900 text-slate-800 dark:text-zinc-200 rounded-full px-4 py-2 shadow-sm hover:bg-zinc-50 dark:hover:bg-zinc-800 active:scale-95 transition-all cursor-pointer"
        >
          Cancel
        </Button>,
        <Button
          key="submit"
          type="primary"
          loading={assignStaffMutation.isPending}
          disabled={!staffIds.length}
          onClick={handleSave}
          className="!bg-primary hover:!bg-primary-hover text-white rounded-full font-bold px-5 py-2 shadow-md hover:shadow-lg active:scale-95 transition-all cursor-pointer text-xs"
        >
          Save Staff
        </Button>
      ]}
    >
      <div className="py-4 space-y-3">
        <label className="text-xs font-bold text-slate-700 dark:text-zinc-300 flex items-center gap-1.5">
          <Users size={14} className="text-primary" />
          Staff for this order
        </label>
        <Select
          mode="multiple"
          placeholder="Choose the staff who are working this order"
          value={staffIds}
          onChange={setStaffIds}
          className="w-full rounded-xl"
          loading={isLoading}
          optionLabelProp="label"
          optionFilterProp="label"
          dropdownMatchSelectWidth={false}
        >
          {extra.map((s) => <Select.Option key={s._id} value={s._id} label={s.name}>{s.name}</Select.Option>)}
          {team.map(renderStaffOption)}
        </Select>
        <p className="text-[11px] text-zinc-400 font-semibold m-0">
          Only staff you have clocked in are listed. When the staff are set, confirm the order and it goes to the delivery partner.
        </p>
      </div>
    </Modal>
  );
}
