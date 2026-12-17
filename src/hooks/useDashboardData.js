import { excludeVoidedPayments } from "../services/restaurantFinanceService";
import { useEffect, useMemo, useState } from "react";
import { buildDashboardData } from "../services/dashboardService";
import { getBusinessDate, getBusinessStart, shiftBusinessDate } from "../utils/businessDate";
import useKitchenOrders from "./useKitchenOrders";
import useRestaurantCollection from "./useRestaurantCollection";

export default function useDashboardData(restaurantId) {
  const [today, setToday] = useState(() => getBusinessDate());

  useEffect(() => {
    const refresh = () => setToday(getBusinessDate());
    const timer = setInterval(refresh, 30000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, []);

  const payments = useRestaurantCollection(restaurantId, "payments", {
    start: getBusinessStart(shiftBusinessDate(today, -29)).getTime(),
    end: getBusinessStart(shiftBusinessDate(today, 2)).getTime(),
  });
  const voids = useRestaurantCollection(restaurantId, "paymentVoids");
  const orders = useRestaurantCollection(restaurantId, "orders");
  const tables = useRestaurantCollection(restaurantId, "tables");
  const inventory = useRestaurantCollection(restaurantId, "inventory");
  const kitchen = useKitchenOrders(restaurantId);

  const dashboard = useMemo(() => buildDashboardData({
    payments: excludeVoidedPayments(payments.data, voids.data),
    orders: orders.data,
    tables: tables.data,
    inventory: inventory.data,
    tickets: kitchen.orders,
    today,
  }), [payments.data, voids.data, orders.data, tables.data, inventory.data, kitchen.orders, today]);

  const sources = { Payments: payments, Voids: voids, Orders: orders, Tables: tables, Inventory: inventory, Kitchen: kitchen };
  const errorMessages = Object.entries(sources).flatMap(([label, source]) =>
    source.error ? [`${label}: ${source.error}`] : []);
  return {
    dashboard,
    errorMessages,
    loading: Object.values(sources).some((source) => source.loading),
    fromCache: Object.values(sources).some((source) => source.fromCache),
  };
}
