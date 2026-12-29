import { INVENTORY_ENABLED } from "@food/config/features"

export const franchiseAdminSidebarMenu = [
  {
    type: "link",
    label: "Dashboard",
    path: "/franchise-admin/dashboard",
    icon: "LayoutDashboard",
  },
  {
    type: "section",
    label: "STORE MANAGEMENT",
    items: [
      { type: "link", label: "Stores", path: "/franchise-admin/stores", icon: "Store" },
      { type: "link", label: "Store Approvals", path: "/franchise-admin/store-approvals", icon: "FileCheck" },
      { type: "link", label: "Store Performance", path: "/franchise-admin/store-performance", icon: "TrendingUp" },
      { type: "link", label: "Operating Hours", path: "/franchise-admin/operating-hours", icon: "Clock" },
    ],
  },
  {
    type: "section",
    label: "STAFF MANAGEMENT",
    items: [
      { type: "link", label: "Store Managers", path: "/franchise-admin/store-managers", icon: "UserCog" },
      { type: "link", label: "Kitchen Staff", path: "/franchise-admin/employees", icon: "Users" },
      { type: "link", label: "Kitchen Staff Approvals", path: "/franchise-admin/kitchen-staff-approvals", icon: "UserCheck" },
      { type: "link", label: "Staff Attendance", path: "/franchise-admin/staff-attendance", icon: "CalendarCheck" },
      { type: "link", label: "Delivery Partners", path: "/franchise-admin/delivery-partners", icon: "Truck" },
      { type: "link", label: "Rider Tickets", path: "/franchise-admin/rider-tickets", icon: "LifeBuoy" },
    ],
  },
  {
    type: "section",
    label: "PAYOUTS",
    items: [
      { type: "link", label: "Revenue", path: "/franchise-admin/revenue", icon: "TrendingUp" },
      { type: "link", label: "Cash Flow", path: "/franchise-admin/cash-flow", icon: "Banknote" },
      { type: "link", label: "Payouts", path: "/franchise-admin/payouts", icon: "Wallet" },
      { type: "link", label: "Salaries", path: "/franchise-admin/salaries", icon: "IndianRupee" },
    ],
  },
  {
    type: "section",
    label: "ORDERS",
    items: [
      { type: "link", label: "Live Orders", path: "/franchise-admin/live-orders", icon: "Activity" },
      { type: "link", label: "Completed Orders", path: "/franchise-admin/completed-orders", icon: "CheckCircle" },
      { type: "link", label: "Cancelled Orders", path: "/franchise-admin/cancelled-orders", icon: "XCircle" },
      { type: "link", label: "Bulk Orders", path: "/franchise-admin/bulk-orders", icon: "Package" },
      { type: "link", label: "Refund Requests", path: "/franchise-admin/refund-requests", icon: "RotateCcw" },
      { type: "link", label: "Order Issues", path: "/franchise-admin/order-issues", icon: "AlertTriangle" },
    ],
  },
  ...(INVENTORY_ENABLED ? [{
    type: "section",
    label: "INVENTORY",
    items: [
      { type: "link", label: "Ingredients", path: "/franchise-admin/ingredients", icon: "ShoppingBag" },
      { type: "link", label: "Stock Levels", path: "/franchise-admin/stock-levels", icon: "Layers" },
      { type: "link", label: "Low Stock Alerts", path: "/franchise-admin/low-stock-alerts", icon: "AlertCircle" },
      { type: "link", label: "Purchase Requests", path: "/franchise-admin/purchase-requests", icon: "ClipboardList" },
    ],
  }] : []),
  {
    type: "section",
    label: "CUSTOMERS",
    items: [
      { type: "link", label: "Customer List", path: "/franchise-admin/customers-list", icon: "Users" },
      { type: "link", label: "Customer Complaints", path: "/franchise-admin/customer-complaints", icon: "ShieldAlert" },
      { type: "link", label: "Reviews & Ratings", path: "/franchise-admin/reviews-ratings", icon: "Star" },
      { type: "link", label: "Loyalty Members", path: "/franchise-admin/loyalty-members", icon: "Trophy" },
      { type: "link", label: "Reward Orders", path: "/franchise-admin/reward-orders", icon: "Gift" },
    ],
  },
  {
    type: "link",
    label: "Terms & Conditions",
    path: "/franchise-admin/terms",
    icon: "Scale",
  },
  {
    type: "link",
    label: "Profile",
    path: "/franchise-admin/dashboard/profile",
    icon: "User",
  }
];
