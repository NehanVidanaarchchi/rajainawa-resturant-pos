import { httpsCallable } from "firebase/functions";
import { functions } from "../config/firebase";

import { toCents } from "../utils/currency";

import {
  getBusinessDate,
  shiftBusinessDate,
} from "../utils/businessDate";

const createExpenseFunction = httpsCallable(
  functions,
  "createExpense"
);

const closeCashDayFunction = httpsCallable(
  functions,
  "closeCashDay"
);

export async function createExpense(data) {
  const result = await createExpenseFunction(data);
  return result.data;
}

export async function closeCashDay(data) {
  const result = await closeCashDayFunction(data);
  return result.data;
}

export function getReportRange(
  period,
  today = getBusinessDate()
) {
  switch (period) {
    case "yesterday": {
      const yesterday = shiftBusinessDate(today, -1);

      return {
        start: yesterday,
        end: yesterday,
      };
    }

    case "week":
      return {
        start: shiftBusinessDate(today, -6),
        end: today,
      };

    case "month":
      return {
        start: `${today.slice(0, 7)}-01`,
        end: today,
      };

    default:
      return {
        start: today,
        end: today,
      };
  }
}

function sumMoney(records, selector) {
  return records.reduce(
    (sum, record) =>
      sum + toCents(selector(record) || 0),
    0
  ) / 100;
}

export function buildSalesReport({
  payments = [],
  expenses = [],
  movements = [],
  orders = [],
  products = [],
  categories = [],
  start,
  end,
}) {
  const inRange = (day) => Boolean(day && day >= start && day <= end);
  const paymentDay = (item) => item.businessDate || getBusinessDate(item.createdAt);
  const completed = payments.filter(
    (item) => item.status === "completed" && inRange(paymentDay(item))
  );

  const recordedExpenses = expenses.filter(
    (item) => item.status === "recorded" && inRange(item.businessDate)
  );

  const consumption = movements.filter(
    (item) => item.type === "sale" && inRange(getBusinessDate(item.createdAt))
  );

  const grossSales = sumMoney(
    completed,
    (item) => item.originalTotal ?? item.subtotal ?? (item.total + (item.discountAmount || 0))
  );

  const discounts = sumMoney(
    completed,
    (item) => item.discountAmount
  );

  const netSales = sumMoney(
    completed,
    (item) => item.total
  );

  const ingredientCosts = sumMoney(
    consumption,
    (item) => item.consumptionCost
  );

  const operatingExpenses = sumMoney(
    recordedExpenses,
    (item) => item.amount
  );
  const cashExpenses = sumMoney(recordedExpenses.filter((item) => item.paymentMethod === "cash"), (item) => item.amount);

  const estimatedEarnings = (
    toCents(netSales) -
    toCents(ingredientCosts) -
    toCents(operatingExpenses)
  ) / 100;

  const averageBill = completed.length
    ? Math.round(toCents(netSales) / completed.length) / 100
    : 0;

  const paymentMethods = [
    "cash",
    "card",
    "transfer",
  ].map((method) => {
    const records = completed.filter(
      (item) => item.paymentMethod === method
    );

    return {
      method,
      count: records.length,
      total: sumMoney(records, (item) => item.total),
    };
  });

  const staffMap = new Map();
  const foodMap = new Map();
  const categoryMap = new Map();

  const orderMap = new Map(
    orders.map((item) => [item.id, item])
  );

  const productMap = new Map(
    products.map((item) => [item.id, item])
  );

  const categoryNames = new Map(
    categories.map((item) => [item.id, item.name])
  );

  let missingItemRecords = 0;

  for (const payment of completed) {
    const staffId =
      payment.processedBy ||
      payment.cashierName ||
      "unknown";

    const staff = staffMap.get(staffId) || {
      id: staffId,
      name: payment.cashierName || "Unknown",
      count: 0,
      revenueCents: 0,
    };

    staff.count++;
    staff.revenueCents += toCents(payment.total);

    staffMap.set(staffId, staff);

    const legacyOrder = orderMap.get(payment.orderId ?? payment.id);
    const items = Array.isArray(payment.items) ? payment.items :
      legacyOrder?.paymentStatus === "paid" ? legacyOrder.items : undefined;

    if (!Array.isArray(items)) {
      missingItemRecords++;
      continue;
    }

    for (const item of items) {
      const key = item.productId || item.productName;
      const quantity = item.quantity;
      if (!key || !Number.isSafeInteger(quantity) || quantity <= 0) continue;

      const food = foodMap.get(key) || {
        id: key,
        name: item.productName || item.productId,
        quantity: 0,
        grossCents: 0,
      };

      food.quantity += quantity;
      food.grossCents += toCents(item.lineTotal || 0);

      foodMap.set(key, food);

      const categoryId =
        productMap.get(item.productId)?.categoryId ||
        "unknown";

      const category = categoryMap.get(categoryId) || {
        id: categoryId,

        name:
          categoryNames.get(categoryId) ||
          "Unclassified",

        quantity: 0,
        grossCents: 0,
      };

      category.quantity += quantity;
      category.grossCents += toCents(item.lineTotal || 0);

      categoryMap.set(categoryId, category);
    }
  }

  const dailyMap = new Map();

  for (
    let date = start, offset = 0;
    date && date <= end && offset < 366;
    date = shiftBusinessDate(date, 1), offset++
  ) {
    dailyMap.set(date, {
      date,
      revenue: 0,
      ingredientCosts: 0,
      expenses: 0,
    });
  }

  for (const payment of completed) {
    const day = dailyMap.get(
      paymentDay(payment)
    );

    if (day) {
      day.revenue += toCents(payment.total);
    }
  }

  for (const movement of consumption) {
    const day = dailyMap.get(
      getBusinessDate(movement.createdAt)
    );

    if (day) {
      day.ingredientCosts +=
        toCents(movement.consumptionCost || 0);
    }
  }

  for (const expense of recordedExpenses) {
    const day = dailyMap.get(
      expense.businessDate
    );

    if (day) {
      day.expenses += toCents(expense.amount);
    }
  }

  return {
    grossSales,
    discounts,
    netSales,
    ingredientCosts,
    operatingExpenses,
    cashExpenses,
    estimatedEarnings,
    averageBill,

    completedOrders: completed.length,

    missingItemRecords,

    missingCostRecords: consumption.filter(
      (item) =>
        !Number.isFinite(item.consumptionCost)
    ).length,

    paymentMethods,

    staffSales: Array.from(staffMap.values())
      .map((item) => ({
        ...item,
        revenue: item.revenueCents / 100,
      }))
      .sort((a, b) => b.revenue - a.revenue),

    foodSales: Array.from(foodMap.values())
      .map((item) => ({
        ...item,
        grossSales: item.grossCents / 100,
      }))
      .sort((a, b) => b.quantity - a.quantity),

    categorySales: Array.from(categoryMap.values())
      .map((item) => ({
        ...item,
        grossSales: item.grossCents / 100,
      }))
      .sort((a, b) => b.grossSales - a.grossSales),

    dailySales: Array.from(dailyMap.values(), ({date, revenue, ingredientCosts, expenses}) =>
      ({ date, revenue: revenue / 100, ingredientCosts: ingredientCosts / 100, expenses: expenses / 100 })),
  };
}
