import {
  LayoutDashboard,
  UtensilsCrossed,
  Shapes,
  LayoutGrid,
  ReceiptText,
  ChefHat,
  Package,
  ChartNoAxesCombined,
  Users,
  Settings,
  ShoppingBag,
  Wallet,
  History,
  Banknote,
  LockKeyhole,
} from "lucide-react";

export const navigation = {
  admin: [
    {
      label: "Dashboard",
      path: "/admin",
      icon: LayoutDashboard,
    },
    {
      label: "Products",
      path: "/admin/products",
      icon: UtensilsCrossed,
    },
    {
      label: "Categories",
      path: "/admin/categories",
      icon: Shapes,
    },
    {
      label: "Tables",
      path: "/admin/tables",
      icon: LayoutGrid,
    },
    {
      label: "Orders",
      path: "/admin/orders",
      icon: ReceiptText,
    },
    {
      label: "Payments",
      path: "/admin/payments",
      icon: Wallet,
    },
    {
      label: "Kitchen",
      path: "/kitchen",
      icon: ChefHat,
    },
    {
      label: "Inventory",
      path: "/admin/inventory",
      icon: Package,
    },
    { label: "Recipes", path: "/admin/recipes", icon: ChefHat },
    { label: "Stock movements", path: "/admin/stock-movements", icon: History },
    {
      label: "Sales Reports",
      path: "/admin/reports",
      icon: ChartNoAxesCombined,
    },
    { label: "Expenses", path: "/admin/expenses", icon: Banknote },
    { label: "Cash Closing", path: "/admin/cash-closing", icon: LockKeyhole },
    {
      label: "Staff",
      path: "/admin/staff",
      icon: Users,
    },
    {
      label: "Settings",
      path: "/admin/settings",
      icon: Settings,
    },
  ],

  cashier: [
    {
      label: "Point of Sale",
      path: "/pos",
      icon: LayoutGrid,
    },
    {
      label: "Takeaway",
      path: "/pos/takeaway",
      icon: ShoppingBag,
    },
    {
      label: "Order History",
      path: "/pos/orders",
      icon: ReceiptText,
    },
    {
      label: "Payments",
      path: "/pos/payments",
      icon: Wallet,
    },
  ],

  kitchen: [
    {
      label: "Kitchen Orders",
      path: "/kitchen",
      icon: ChefHat,
    },
    {
      label: "Completed Orders",
      path: "/kitchen/completed",
      icon: ReceiptText,
    },
  ],
};

export function workspaceLinks(role) {
  if (role !== "admin") return navigation[role] ?? [];
  return [...navigation.admin, ...navigation.cashier.filter(({ path }) => path !== "/pos/payments"), navigation.kitchen[1]];
}
