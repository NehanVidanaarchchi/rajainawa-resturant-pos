import { httpsCallable } from "firebase/functions";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db, functions } from "../config/firebase";
import { requireAdmin } from "./permissionService";

import { toCents } from "../utils/currency";

import {
  getBusinessDate,
  shiftBusinessDate,
} from "../utils/businessDate";

const closeCashDayFunction = httpsCallable(
  functions,
  "closeCashDay"
);

export async function createExpense(data, editingId = null) {
  const staff = await requireAdmin();
  const { requestId, businessDate, category, paymentMethod } = data;
  if (staff.uid !== data.expectedUserId || staff.restaurantId !== data.expectedRestaurantId ||
      (editingId ? !/^[A-Za-z0-9_-]{16,80}$/.test(editingId) : !/^[a-f0-9]{32}$/.test(requestId ?? ""))) {
    throw new Error("Your staff session or expense request changed.");
  }
  const title = String(data.title ?? "").trim();
  const notes = String(data.notes ?? "").trim();
  const cents = toCents(data.amount);
  if (!title || title.length > 150 || notes.length > 500 ||
      !Number.isSafeInteger(cents) || cents <= 0 || cents > 100000000000 ||
      !["electricity", "water", "gas", "salary", "rent", "transport", "maintenance", "cleaning", "other"].includes(category) ||
      !["cash", "card", "transfer"].includes(paymentMethod) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(businessDate ?? "") || businessDate > getBusinessDate()) {
    throw Object.assign(new Error("Enter valid expense details."), { code: "invalid-argument" });
  }
  const restaurant = doc(db, "restaurants", staff.restaurantId);
  const ref = doc(restaurant, "expenses", editingId ?? requestId);
  const expense = { title, notes, category, paymentMethod, businessDate, amount: cents / 100, createdBy: staff.uid };
  return runTransaction(db, async (transaction) => {
    const existing = await transaction.get(ref);
    if (editingId) {
      if (!existing.exists() || existing.data().status !== "recorded") throw new Error("This expense is unavailable.");
      const closing = await transaction.get(doc(restaurant, "cashClosings", existing.data().businessDate));
      const newClosing = businessDate === existing.data().businessDate ? closing
        : await transaction.get(doc(restaurant, "cashClosings", businessDate));
      if (closing.exists() || newClosing.exists()) throw new Error("This business day has been closed.");
      const { createdBy: _createdBy, ...changes } = expense;
      transaction.update(ref, { ...changes, updatedAt: serverTimestamp(), updatedBy: staff.uid });
      return { success: true, expenseId: editingId };
    }
    if (existing.exists()) {
      if (!Object.entries(expense).every(([key, value]) => existing.data()[key] === value)) {
        throw Object.assign(new Error("This expense request ID has already been used."), { code: "already-exists" });
      }
    } else {
      const closing = await transaction.get(doc(restaurant, "cashClosings", businessDate));
      if (closing.exists()) throw Object.assign(new Error("This business day has been closed."), { code: "failed-precondition" });
      transaction.set(ref, {
        ...expense, staffName: staff.name || staff.username, status: "recorded", createdAt: serverTimestamp(),
      });
    }
    return { success: true, expenseId: requestId };
  });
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
      const productId = item.productId || item.productName;
      const variantName = item.variantName || "Normal";
      const key = JSON.stringify([productId, item.variantId || variantName]);
      const quantity = item.quantity;
      if (!productId || !Number.isSafeInteger(quantity) || quantity <= 0) continue;

      const food = foodMap.get(key) || {
        id: key,
        name: item.productName || item.productId,
        variantName,
        quantity: 0,
        grossCents: 0,
      };

      food.quantity += quantity;
      food.grossCents += item.lineTotalCents ?? toCents(item.lineTotal ?? (item.unitPrice || 0) * quantity);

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
