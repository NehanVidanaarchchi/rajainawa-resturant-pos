import {
  toCents,
} from "../utils/currency";

import {
  getBusinessDate,
  getRecentBusinessDays,
  formatBusinessDay,
} from "../utils/businessDate";
import { toMilliseconds } from "../utils/timeUtils";

function sumMoney(records, field) {
  return records.reduce(
    (sum, item) =>
      sum + toCents(item[field] || 0),
    0
  ) / 100;
}

export function buildDashboardData({
  payments = [],
  orders = [],
  tables = [],
  tickets = [],
  inventory = [],
  today = getBusinessDate(),
}) {
  const completedPayments = payments.filter(
    (payment) =>
      payment.status === "completed"
  );

  const todayPayments =
    completedPayments.filter(
      (payment) =>
        (payment.businessDate || getBusinessDate(payment.createdAt)) === today
    );

  const revenue = sumMoney(
    todayPayments,
    "total"
  );

  const discountTotal = sumMoney(
    todayPayments,
    "discountAmount"
  );

  const completedOrders =
    todayPayments.length;

  const averageBill =
    completedOrders > 0
      ? Math.round(
          revenue * 100 /
          completedOrders
        ) / 100
      : 0;

  /* ===============================
     FOOD ITEMS SOLD
  =============================== */

  const orderMap = new Map(
    orders.map((order) => [
      order.id,
      order,
    ])
  );

  const productSales = new Map();

  let itemsSold = 0;

  let missingItemRecords = 0;

  for (const payment of todayPayments) {
    const legacyOrder = orderMap.get(payment.orderId ?? payment.id);
    const items = Array.isArray(payment.items)
      ? payment.items
      : legacyOrder?.paymentStatus === "paid" ? legacyOrder.items : undefined;

    if (!Array.isArray(items)) {
      missingItemRecords++;
      continue;
    }

    for (const item of items) {
      const key =
        item.productId || item.productName;

      const quantity = item.quantity;
      if (!key || !Number.isSafeInteger(quantity) || quantity <= 0) continue;

      itemsSold += quantity;

      const previous =
        productSales.get(key) || {
          id: key,
          name: item.productName || item.productId,
          quantity: 0,
          grossRevenueCents: 0,
        };

      previous.quantity += quantity;

      previous.grossRevenueCents +=
        toCents(item.lineTotal || 0);

      productSales.set(key, previous);
    }
  }

  const topProducts = Array.from(
    productSales.values()
  )
    .map((item) => ({
      ...item,

      grossRevenue:
        item.grossRevenueCents / 100,
    }))
    .sort(
      (a, b) =>
        b.quantity - a.quantity
    )
    .slice(0, 5);

  /* ===============================
     DAILY REVENUE
  =============================== */

  const revenueByDate = new Map();
  for (const payment of completedPayments) {
    const dateKey = payment.businessDate || getBusinessDate(payment.createdAt);
    if (!dateKey) continue;
    revenueByDate.set(dateKey, (revenueByDate.get(dateKey) ?? 0) + toCents(payment.total));
  }

  function createRevenueSeries(days) {
    const dateKeys =
      getRecentBusinessDays(
        days,
        today
      );

    return dateKeys.map((dateKey) => ({
      date: dateKey,

      label: formatBusinessDay(dateKey),

      revenue:
        (revenueByDate.get(dateKey) || 0) /
        100,
    }));
  }

  const weeklyRevenue =
    createRevenueSeries(7);

  const monthlyRevenue =
    createRevenueSeries(30);

  /* ===============================
     PAYMENT METHODS
  =============================== */

  const paymentMethods = [
    {
      id: "cash",
      name: "Cash",
      color: "#a8d9b7",
    },

    {
      id: "card",
      name: "Card",
      color: "#8fb6e3",
    },

    {
      id: "transfer",
      name: "Transfer",
      color: "#e0b66b",
    },
  ].map((method) => {
    const records = todayPayments.filter(
      (payment) =>
        payment.paymentMethod === method.id
    );

    const value = sumMoney(
      records,
      "total"
    );

    return {
      ...method,

      value,

      count: records.length,

      percentage:
        revenue > 0
          ? value / revenue * 100
          : 0,
    };
  });

  /* ===============================
     TABLE OCCUPANCY
  =============================== */

  const activeTables = tables.filter(
    (table) => table.active === true
  );

  const occupiedTables = activeTables.filter(
    (table) => table.status === "occupied"
  ).length;

  const availableTables = activeTables.filter(
    (table) => table.status === "available"
  ).length;

  const otherTables =
    activeTables.length -
    occupiedTables -
    availableTables;

  const occupancy =
    activeTables.length > 0
      ? occupiedTables /
        activeTables.length * 100
      : 0;

  /* ===============================
     ACTIVE ORDERS
  =============================== */

  const activeOrders = orders.filter(
    (order) =>
      order.paymentStatus === "unpaid" &&
      !["cancelled", "completed"].includes(
        order.status
      )
  );

  const outstanding = sumMoney(
    activeOrders,
    "total"
  );

  /* ===============================
     KITCHEN ACTIVITY
  =============================== */

  const kitchen = {
    pending: tickets.filter(
      (ticket) =>
        ticket.status === "pending"
    ).length,

    preparing: tickets.filter(
      (ticket) =>
        ticket.status === "preparing"
    ).length,

    ready: tickets.filter(
      (ticket) =>
        ticket.status === "ready"
    ).length,
  };

  /* ===============================
     INVENTORY ALERTS
  =============================== */

  const activeInventory = inventory.filter(
    (item) => item.active === true
  );

  const lowStock = activeInventory
    .filter(
      (item) =>
        item.quantity <= item.minimumStock
    )
    .sort(
      (a, b) =>
        a.quantity /
          Math.max(a.minimumStock, 1) -
        b.quantity /
          Math.max(b.minimumStock, 1)
    );

  const outOfStock =
    activeInventory.filter(
      (item) => item.quantity === 0
    ).length;

  const stockValue = activeInventory.reduce(
    (sum, item) =>
      sum +
      item.quantity * (item.unitCost || 0),
    0
  );

  /* ===============================
     RECENT PAYMENTS
  =============================== */

  const recentTransactions =
    completedPayments.filter((payment) => (payment.businessDate || getBusinessDate(payment.createdAt)) <= today)
      .sort(
        (a, b) =>
          (toMilliseconds(b.createdAt) ?? 0) -
          (toMilliseconds(a.createdAt) ?? 0)
      )
      .slice(0, 8);

  return {
    revenue,
    completedOrders,
    itemsSold,
    averageBill,
    discountTotal,

    missingItemRecords,

    weeklyRevenue,
    monthlyRevenue,

    topProducts,
    paymentMethods,

    totalTables: activeTables.length,
    occupiedTables,
    availableTables,
    otherTables,
    occupancy,

    activeOrders: activeOrders.length,
    outstanding,

    kitchen,

    lowStock,
    outOfStock,
    stockValue,

    recentTransactions,
  };
}
