import { excludeVoidedPayments } from "../services/restaurantFinanceService";
import { useMemo } from "react";
import { buildSalesReport } from "../services/reportService";
import { getBusinessDate, getBusinessStart, shiftBusinessDate } from "../utils/businessDate";
import useRestaurantCollection from "./useRestaurantCollection";

export default function useSalesReport(restaurantId, start, end, cashOnly = false) {
  const startTime = getBusinessStart(start).getTime();
  const endTime = getBusinessStart(end).getTime();
  const validRange = Number.isFinite(startTime) && Number.isFinite(endTime) &&
    getBusinessDate(startTime) === start && getBusinessDate(endTime) === end &&
    endTime >= startTime && endTime - startTime < 366 * 86400000;
  const scope = validRange ? restaurantId : undefined;
  const detailScope = cashOnly ? undefined : scope;
  const payments = useRestaurantCollection(scope, "payments", {
    windowKey: `report:${start}:${end}`,
    start: validRange ? startTime : undefined,
    end: validRange ? getBusinessStart(shiftBusinessDate(end, 2)).getTime() : undefined,
  });
  const voids = useRestaurantCollection(scope, "paymentVoids");
  const expenses = useRestaurantCollection(scope, "expenses");
  const movements = useRestaurantCollection(detailScope, "stockMovements", {
    windowKey: `report:${start}:${end}`,
    start: validRange ? startTime : undefined,
    end: validRange ? endTime + 86400000 : undefined,
  });
  const orders = useRestaurantCollection(detailScope, "orders");
  const products = useRestaurantCollection(detailScope, "products");
  const categories = useRestaurantCollection(detailScope, "categories");
  const report = useMemo(() => validRange ? buildSalesReport({
    payments: excludeVoidedPayments(payments.data, voids.data),
    expenses: expenses.data,
    movements: movements.data,
    orders: orders.data,
    products: products.data,
    categories: categories.data,
    start, end,
  }) : null, [validRange, payments.data, voids.data, expenses.data, movements.data, orders.data, products.data, categories.data, start, end]);
  const sources = cashOnly ? { Payments: payments, Voids: voids, Expenses: expenses }
    : { Payments: payments, Voids: voids, Expenses: expenses, Inventory: movements, Orders: orders, Products: products, Categories: categories };
  return {
    report, validRange,
    loading: validRange && Object.values(sources).some((source) => source.loading),
    fromCache: validRange && Object.values(sources).some((source) => source.fromCache),
    errors: Object.entries(sources).flatMap(([label, source]) => source.error ? [`${label}: ${source.error}`] : []),
  };
}
