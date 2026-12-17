import { pricingRef, pricingState, variantPrice } from "./pricingService";
import {
  doc,
  getDocFromServer,
  runTransaction,
  serverTimestamp,
} from "firebase/firestore";

import { db, firestoreDebug } from "../config/firebase";
import { calculateEligibleCents } from "./serviceChargeService";
import { prepareVariantSale, writeVariantSale } from "./variantStockService";

import {
  requireCashier,
} from "./permissionService";

export const MAX_LINES = 4;

function toCents(value) {
  const number = Number(value);

  if (!Number.isFinite(number) || number < 0) {
    throw new Error("Invalid product price.");
  }

  const cents = Math.round(number * 100);

  if (!Number.isSafeInteger(cents)) {
    throw new Error("Invalid amount.");
  }

  return cents;
}

function validateId(value) {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= 128 &&
    !value.includes("/")
  );
}

export async function createDirectOrder({
  skipKitchen = false,
  restaurantId,
  userId,
  tableId,
  items,
  requestId,
}) {
  if (!navigator.onLine) {
    throw new Error(
      "Internet connection required to place an order."
    );
  }

  let step = "staff profile";
  function reportFailure(error) {
    if (firestoreDebug) {
      console.error("ORDER SUBMISSION FAILED", {
        step,
        restaurantId,
        tableId,
        requestId,
        code: error.code,
        message: error.message,
        stack: error.stack,
      });
    }
    throw error;
  }

  const cashier = await requireCashier().catch(reportFailure);

  if (
    cashier.uid !== userId ||
    cashier.restaurantId !== restaurantId
  ) {
    throw new Error("Invalid staff session.");
  }

  if (
    !/^[a-zA-Z0-9_-]{16,80}$/.test(requestId || "")
  ) {
    throw new Error("Invalid order request ID.");
  }

  if (
    !Array.isArray(items) ||
    items.length === 0 ||
    items.length > MAX_LINES
  ) {
    throw new Error(
      "An order must contain between 1 and 4 different food selections."
    );
  }

  const takeaway = tableId === "takeaway";

  if (
    !takeaway &&
    !/^table_(0[1-9]|[1-9][0-9]|100)$/.test(tableId)
  ) {
    throw new Error("Select a valid table.");
  }

  for (const item of items) {
    if (
      !validateId(item.productId) ||
      !validateId(item.variantId) ||
      !Number.isInteger(item.quantity) ||
      item.quantity < 1 ||
      item.quantity > 99
    ) {
      throw new Error("Invalid order item.");
    }
  }

  const restaurantRef = doc(
    db,
    "restaurants",
    restaurantId
  );

  const orderRef = doc(
    restaurantRef,
    "orders",
    requestId
  );

  const ticketRef = doc(
    restaurantRef,
    "kitchenTickets",
    requestId
  );

  const settingsRef = doc(
    restaurantRef,
    "settings",
    "general"
  );

  const tableRef = takeaway
    ? null
    : doc(
        restaurantRef,
        "tables",
        tableId
      );

  const productRefs = items.map(
    (item) =>
      doc(
        restaurantRef,
        "products",
        item.productId
      )
  );

  const fingerprint = JSON.stringify({
    ...(skipKitchen && { skipKitchen: true }),
    restaurantId,
    userId,
    tableId,
    items: items.map((item) => ({
      productId: item.productId,
      variantId: item.variantId,
      quantity: item.quantity,
      unitPrice: item.unitPrice,
    })),
  });

  return runTransaction(
    db,
    async (transaction) => {
      step = "existing order read";
      const existingOrder =
        await transaction.get(orderRef);

      // Reuse the same request ID when retrying.
      // This prevents duplicate order creation.

      if (existingOrder.exists()) {
        const existing = existingOrder.data();

        if (
          existing.createdBy !== cashier.uid ||
          existing.requestFingerprint !== fingerprint
        ) {
          throw new Error(
            "This request ID belongs to a different order."
          );
        }

        return {
          success: true,
          alreadyExists: true,
          orderId: requestId,
          orderNumber: existing.orderNumber,
          total: existing.total,
        };
      }

      // Complete every read before writing.

      step = "kitchen ticket read";
      const existingTicket =
        await getDocFromServer(ticketRef);

      step = "restaurant settings read";
      const settingsSnapshot =
        await getDocFromServer(settingsRef);

      if (tableRef) step = "table read";
      const tableSnapshot = tableRef
        ? await transaction.get(tableRef)
        : null;

      step = "product reads";
      const productSnapshots =
        await Promise.all(
          productRefs.map((reference) =>
            transaction.get(reference)
          )
        );

      step = "validate restaurant settings and order";
      if (existingTicket.exists()) {
        throw new Error(
          "An existing kitchen ticket uses this request ID."
        );
      }

      if (!settingsSnapshot.exists()) {
        throw new Error(
          "Restaurant settings are missing."
        );
      }

      const settings = settingsSnapshot.data();

      if (
        settings.initialized !== true ||
        settings.taxEnabled !== false ||
        settings.serviceChargeEnabled !== false
      ) {
        throw new Error(
          "This order version requires initialized settings with tax and service charge disabled."
        );
      }

      let tableName = "Takeaway";

      if (!takeaway) {
        if (!tableSnapshot.exists()) {
          throw new Error("Table not found.");
        }

        const table = tableSnapshot.data();

        if (
          table.active !== true ||
          table.status !== "available" ||
          table.activeOrderId !== null
        ) {
          throw new Error(
            "This table is unavailable or already occupied."
          );
        }

        tableName = table.name;
      }

      step = "validate order lines";
      const orderItems = await priceDirectItems(restaurantRef, items, requestId, transaction, productSnapshots);
      const stockSale = await prepareVariantSale(transaction, restaurantRef, requestId, orderItems, cashier.uid);

      const totalCents = orderItems.reduce(
        (sum, item) =>
          sum + item.lineTotalCents,
        0
      );

      const total = totalCents / 100;

      if (totalCents <= 0) {
        throw new Error("Invalid order total.");
      }

      const orderNumber =
        `RAJ-${requestId.slice(0, 12).toUpperCase()}`;

      const order = {
        orderNumber,

        restaurantId,

        orderType: takeaway
          ? "takeaway"
          : "dine_in",

        tableId: takeaway
          ? null
          : tableId,

        tableName,

        items: orderItems,

        subtotal: total,

        total,

        totalCents,

        tax: 0,

        serviceCharge: 0,

        currency: "LKR",

        status: skipKitchen ? "served" : "pending",

        paymentStatus: "unpaid",

        createdBy: cashier.uid,

        cashierName: Object.hasOwn(cashier, "name") ? cashier.name : cashier.username,

        ticketCount: 1,
        serviceEligibleCents: calculateEligibleCents(orderItems),

        requestFingerprint: fingerprint,

        schemaVersion: 2,

        createdAt: serverTimestamp(),

        updatedAt: serverTimestamp(),
      };

      const ticket = {
        orderId: requestId,

        orderNumber,

        restaurantId,

        orderType: order.orderType,

        tableId: order.tableId,

        tableName,

        ticketNumber: 1,

        items: orderItems,

        status: order.status,

        cashierName: order.cashierName,

        createdBy: cashier.uid,

        createdAt: serverTimestamp(),

        updatedAt: serverTimestamp(),
      };

      step = tableRef ? "atomic order, ticket, and table commit" : "atomic order and ticket commit";
      if (firestoreDebug) {
        console.groupCollapsed("RAJAINAWA ORDER DEBUG");
        console.log("Restaurant ID:", restaurantId);
        console.log("Table ID:", tableId);
        console.log("Table document:", tableSnapshot?.data() ?? null);
        console.log("Order document:", order);
        console.log("Kitchen ticket:", ticket);
        console.groupEnd();
      }
      transaction.set(orderRef, order);
      writeVariantSale(transaction, stockSale);

      transaction.set(ticketRef, ticket);

      if (tableRef) {
        transaction.update(tableRef, {
          status: "occupied",

          activeOrderId: requestId,

          updatedAt: serverTimestamp(),
        });
      }

      return {
        success: true,
        orderId: requestId,
        orderNumber,
        total,
      };
    }
  ).catch(reportFailure);
}

export async function priceDirectItems(restaurantRef, items, requestId, transaction, productSnapshots) {
  productSnapshots ??= await Promise.all(items.map((item) =>
    transaction.get(doc(restaurantRef, "products", item.productId)),
  ));
  const scheduled = productSnapshots.some((snapshot) => snapshot.data()?.variants?.some(
    (size) => variantPrice(size, false) !== variantPrice(size, true),
  ));
  const pricing = scheduled ? await transaction.get(pricingRef(restaurantRef)) : null;
  const { lunch } = pricingState(Date.now(), pricing?.data());

  const categories = await Promise.all(productSnapshots.map((snapshot) => {
    const categoryId = snapshot.data()?.categoryId;
    if (!validateId(categoryId)) throw new Error("A selected product has no valid category.");
    return getDocFromServer(doc(restaurantRef, "categories", categoryId));
  }));


  return items.map(
    (item, index) => {
      const snapshot =
        productSnapshots[index];

      if (!snapshot.exists()) {
        throw new Error(
          "A selected product no longer exists."
        );
      }

      const product = snapshot.data();
      const category = categories[index].data();
      if (category?.active !== true || category.archived === true) {
        throw new Error("A selected food category is unavailable.");
      }

      if (
        product.active === false || product.archived === true ||
        product.available !== true
      ) {
        throw new Error(
          `${product.name} is unavailable.`
        );
      }

      const variants = Array.isArray(
        product.variants
      )
        ? product.variants
        : [];

      const variantIndex =
        variants.findIndex(
          (variant) =>
            (variant.id ?? variant.name?.toLowerCase()) === item.variantId && variant.enabled !== false
        );

      if (variantIndex < 0) {
        throw new Error(
          "Selected food size is unavailable."
        );
      }

      const variant = variants[variantIndex];

      const unitPriceCents =
        toCents(variantPrice(variant, lunch));

      if (
        toCents(item.unitPrice) !==
        unitPriceCents
      ) {
        throw new Error(
          `${product.name} price has changed. Refresh the cart.`
        );
      }

      const lineTotalCents =
        unitPriceCents * item.quantity;

      return {
        productId: item.productId,

        productName: product.name, categoryId: product.categoryId,

        variantId: item.variantId,

        variantName: variant.name,

        variantIndex,

        unitPrice: unitPriceCents / 100,

        quantity: item.quantity,

        lineTotal: lineTotalCents / 100,

        unitPriceCents,

        lineTotalCents,

        ticketId: requestId,
        serviceChargeEligible: product.serviceChargeEligible === true,
      };
    }
  );
}
