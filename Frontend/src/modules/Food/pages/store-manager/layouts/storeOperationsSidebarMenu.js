import { INVENTORY_ENABLED } from "@food/config/features"

export const storeOperationsSidebarMenu = [
  {
    type: "link",
    label: "Dashboard",
    path: "/store-operations/dashboard",
    icon: "LayoutDashboard",
    allowedRoles: ["store_manager"]
  },
  {
    type: "section",
    label: "Orders",
    allowedRoles: ["store_manager"],
    items: [
      {
        type: "link",
        label: "Incoming Orders",
        path: "/store-operations/orders/incoming",
        icon: "Inbox",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Active Orders",
        path: "/store-operations/orders/active",
        icon: "PlayCircle",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Ready Orders",
        path: "/store-operations/orders/ready",
        icon: "CheckCircle2",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Completed Orders",
        path: "/store-operations/orders/completed",
        icon: "CheckCircle",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Bulk Orders",
        path: "/store-operations/bulk-orders",
        icon: "Package",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Cancelled Orders",
        path: "/store-operations/orders/cancelled",
        icon: "XCircle",
        allowedRoles: ["store_manager"]
      }
    ]
  },
  {
    type: "section",
    label: "Kitchen Operations",
    allowedRoles: ["store_manager"],
    items: [
      {
        type: "link",
        label: "Kitchen Queue",
        path: "/store-operations/kitchen/queue",
        icon: "ListOrdered",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Preparation Board",
        path: "/store-operations/kitchen/preparation",
        icon: "KanbanSquare",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Delayed Orders",
        path: "/store-operations/kitchen/delayed-orders",
        icon: "Hourglass",
        allowedRoles: ["store_manager"]
      },
      {
        // the tasks of the staff on each order: kitchen staff have no login, the manager runs their tasks
        type: "link",
        label: "Kitchen Tasks",
        path: "/store-operations/tasks",
        icon: "ListTodo",
        allowedRoles: ["store_manager"]
      }
    ]
  },
  {
    type: "section",
    label: "Delivery Operations",
    allowedRoles: ["store_manager"],
    items: [
      {
        type: "link",
        label: "Assign Rider",
        path: "/store-operations/delivery/assign",
        icon: "UserCheck",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Rider Availability",
        path: "/store-operations/delivery/availability",
        icon: "ToggleLeft",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Delivery Tracking",
        path: "/store-operations/delivery/tracking",
        icon: "MapPin",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Delivery Issues",
        path: "/store-operations/delivery/issues",
        icon: "AlertOctagon",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Rider Tickets",
        path: "/store-operations/delivery/rider-tickets",
        icon: "LifeBuoy",
        allowedRoles: ["store_manager"]
      }
    ]
  },
  {
    type: "section",
    label: "Menu",
    allowedRoles: ["store_manager"],
    items: [
      {
        // turn a pizza off when it runs out: this store's customers see "Out of stock"
        type: "link",
        label: "Menu Stock",
        path: "/store-operations/menu-stock",
        icon: "Pizza",
        allowedRoles: ["store_manager"]
      }
    ]
  },
  ...(INVENTORY_ENABLED ? [{
    type: "section",
    label: "Inventory",
    allowedRoles: ["store_manager"],
    items: [
      {
        type: "link",
        label: "Ingredient Stock",
        path: "/store-operations/inventory/stock",
        icon: "ClipboardList",
        allowedRoles: ["store_manager"]
      },
      {
        // what each item uses: its ingredients come off the stock when an order is confirmed
        type: "link",
        label: "Recipes",
        path: "/store-operations/inventory/recipes",
        icon: "BookOpen",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Stock Requests",
        path: "/store-operations/inventory/requests",
        icon: "FileText",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Waste Management",
        path: "/store-operations/inventory/waste",
        icon: "Trash2",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Low Stock Alerts",
        path: "/store-operations/inventory/low-stock",
        icon: "AlertTriangle",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Ingredient Shortages",
        path: "/store-operations/inventory/shortages",
        icon: "TrendingDown",
        allowedRoles: ["store_manager"]
      }
    ]
  }] : []),
  {
    type: "section",
    label: "Staff Management",
    allowedRoles: ["store_manager"],
    items: [
      {
        type: "link",
        label: "Kitchen Staff",
        path: "/store-operations/staff/list",
        icon: "Contact",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Attendance",
        path: "/store-operations/staff/attendance",
        icon: "CalendarCheck",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Leave Requests",
        path: "/store-operations/staff/leave-requests",
        icon: "CalendarCheck2",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Shift Management",
        path: "/store-operations/staff/shifts",
        icon: "Clock",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Performance",
        path: "/store-operations/staff/performance",
        icon: "Award",
        allowedRoles: ["store_manager"]
      }
    ]
  },
  {
    type: "section",
    label: "Customers",
    allowedRoles: ["store_manager", "assistant_manager", "store_owner"],
    items: [
      {
        type: "link",
        label: "Customer Orders",
        path: "/store-operations/customers/orders",
        icon: "History",
        allowedRoles: ["store_manager", "assistant_manager", "store_owner"]
      },
      {
        type: "link",
        label: "Complaints",
        path: "/store-operations/customers/complaints",
        icon: "ShieldAlert",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Reward Codes",
        path: "/store-operations/customers/rewards",
        icon: "Gift",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Reviews",
        path: "/store-operations/customers/reviews",
        icon: "Star",
        allowedRoles: ["store_manager", "store_owner", "assistant_manager", "customer_experience_manager"]
      }
    ]
  },
  {
    type: "link",
    label: "Salaries",
    path: "/store-operations/payouts",
    icon: "Wallet",
    allowedRoles: ["store_manager"]
  },
  {
    // cash orders of this store: what riders collected, kept as their pay and paid to the company
    type: "link",
    label: "Cash Flow",
    path: "/store-operations/cash-flow",
    icon: "Banknote",
    allowedRoles: ["store_manager"]
  },
  {
    type: "section",
    label: "Pet Pooja",
    allowedRoles: ["store_manager"],
    items: [
      {
        // this store's own Pet Pooja POS (each store has its own Pet Pooja account): the keys only
        type: "link",
        label: "Credentials",
        path: "/store-operations/integrations/petpooja",
        icon: "KeyRound",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Links & Sync",
        path: "/store-operations/integrations/petpooja/links",
        icon: "Link2",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Item Mapping",
        path: "/store-operations/integrations/petpooja/mapping",
        icon: "ArrowLeftRight",
        allowedRoles: ["store_manager"]
      }
    ]
  },
  {
    // its own heading: a plain link after a section would be drawn inside that section
    type: "section",
    label: "Account",
    allowedRoles: ["store_manager"],
    items: [
      {
        type: "link",
        label: "My Attendance",
        path: "/store-operations/attendance",
        icon: "CalendarCheck",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Terms & Conditions",
        path: "/store-operations/terms",
        icon: "Scale",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Privacy Policy",
        path: "/store-operations/privacy",
        icon: "Lock",
        allowedRoles: ["store_manager"]
      },
      {
        type: "link",
        label: "Profile",
        path: "/store-operations/profile",
        icon: "User",
        allowedRoles: ["store_manager"]
      }
    ]
  }
];
