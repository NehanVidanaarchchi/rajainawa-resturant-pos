import { Navigate, Route, Routes } from "react-router-dom";
import { navigation } from "./config/navigation";
import AppLayout from "./layouts/AppLayout";
import Dashboard from "./pages/admin/Dashboard";
import Categories from "./pages/admin/Categories";
import Products from "./pages/admin/Products";
import Tables from "./pages/admin/Tables";
import Staff from "./pages/admin/Staff";
import Orders from "./pages/admin/Orders";
import Payments from "./pages/admin/Payments";
import Settings from "./pages/admin/Settings";
import Inventory from "./pages/admin/Inventory";
import Recipes from "./pages/admin/Recipes";
import StockMovements from "./pages/admin/StockMovements";
import Reports from "./pages/admin/Reports";
import Expenses from "./pages/admin/Expenses";
import CashClosing from "./pages/admin/CashClosing";
import Login from "./pages/auth/Login";
import ModulePlaceholder from "./pages/common/ModulePlaceholder";
import Kitchen from "./pages/kitchen/Kitchen";
import CompletedOrders from "./pages/kitchen/CompletedOrders";
import POS from "./pages/worker/POS";
import SyncCenter from "./pages/common/SyncCenter";
import ProtectedRoute from "./routes/ProtectedRoute";
import { staffRoles } from "./routes/staffRoutes";

const modulePages = {
  "/admin/categories": Categories,
  "/admin/products": Products,
  "/admin/tables": Tables,
  "/admin/staff": Staff,
  "/admin/orders": Orders,
  "/admin/payments": Payments,
  "/admin/settings": Settings,
  "/admin/inventory": Inventory,
  "/admin/recipes": Recipes,
  "/admin/stock-movements": StockMovements,
  "/admin/reports": Reports,
  "/admin/expenses": Expenses,
  "/admin/cash-closing": CashClosing,
  "/admin/sync": SyncCenter,
  "/pos/takeaway": POS,
  "/pos/orders": Orders,
  "/pos/payments": Payments,
  "/pos/sync": SyncCenter,
  "/kitchen/completed": CompletedOrders,
};

const workspaces = [
  {
    roles: ["admin"],
    home: "/admin",
    Page: Dashboard,
    modules: navigation.admin.filter(({ path }) => path.startsWith("/admin/")),
  },
  {
    roles: ["admin", "cashier"],
    home: "/pos",
    Page: POS,
    modules: navigation.cashier.slice(1),
  },
  {
    roles: ["admin", "kitchen"],
    home: "/kitchen",
    Page: Kitchen,
    modules: navigation.kitchen.slice(1),
  },
];

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route element={<ProtectedRoute allowedRoles={staffRoles} />}>
        <Route element={<AppLayout />}>
          {workspaces.map(({ roles, home, Page, modules }) => (
            <Route key={home} element={<ProtectedRoute allowedRoles={roles} />}>
              <Route path={home} element={<Page />} />
              {modules.map(({ path, label }) => {
                const ModulePage = modulePages[path];
                return (
                  <Route
                    key={path}
                    path={path}
                    element={ModulePage ? <ModulePage /> : <ModulePlaceholder title={label} />}
                  />
                );
              })}
            </Route>
          ))}
        </Route>
      </Route>
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  );
}
