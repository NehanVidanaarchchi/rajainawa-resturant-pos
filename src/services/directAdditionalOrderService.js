import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db, firestoreDebug } from "../config/firebase";
import { requireCashier } from "./permissionService";
import { MAX_LINES, priceDirectItems } from "./directOrderService";
import { aggregateTicketStatus, ticketCounts } from "./orderTicketState";
import { calculateEligibleCents } from "./serviceChargeService";
import { prepareVariantSale, writeVariantSale } from "./variantStockService";

export async function appendDirectItems({ restaurantId, userId, orderId, requestId, items, skipKitchen = false }) {
  let step = "staff profile read";
  function reportFailure(error) {
    if (firestoreDebug) {
      console.error("Additional kitchen ticket failed", { step, code: error.code, message: error.message });
    }
    if (step === "atomic bill and ticket commit" && error.code === "permission-denied") {
      error.message = "Firestore denied the added items. Check that the latest multiple-ticket rules are published and reload the bill.";
    }
    throw error;
  }
  const staff = await requireCashier().catch(reportFailure);
  const validId = (id) => typeof id === "string" && /^[a-zA-Z0-9_-]{16,80}$/.test(id);
  if (staff.restaurantId !== restaurantId || staff.uid !== userId || !validId(orderId) || !validId(requestId)) {
    throw new Error("Invalid order or staff session.");
  }
  if (!Array.isArray(items) || !items.length || items.length > MAX_LINES || items.some((item) =>
    typeof item.productId !== "string" || !/^[A-Za-z0-9_-]{1,128}$/.test(item.productId) ||
    !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 99)) {
    throw new Error("Add between one and four valid food selections.");
  }

  const restaurant = doc(db, "restaurants", restaurantId);
  const bill = doc(restaurant, "orders", orderId);
  const ticket = doc(restaurant, "kitchenTickets", requestId);
  const lines = items.map(({ productId, variantId, unitPrice, quantity }) =>
    [productId, variantId, unitPrice, quantity]);
  const fingerprint = JSON.stringify(skipKitchen ? { lines, skipKitchen } : lines);

  return runTransaction(db, async (tx) => {
    step = "existing kitchen ticket read";
    const previous = (await tx.get(ticket)).data();
    if (previous) {
      if (previous.orderId !== orderId || previous.requestFingerprint !== fingerprint || previous.createdBy !== userId) {
        throw new Error("This request ID already belongs to a different ticket.");
      }
      return { orderNumber: previous.orderNumber, ticketNumber: previous.ticketNumber };
    }
    step = "customer bill read";
    const order = (await tx.get(bill)).data();
    step = "validate customer bill";
    if (!order?.requestFingerprint || order.paymentStatus !== "unpaid" || order.ticketCount >= 200) {
      throw new Error("Select an open direct bill with room for more kitchen tickets.");
    }
    if (!Array.isArray(order.items) || !Number.isSafeInteger(order.totalCents) ||
        !Number.isInteger(order.ticketCount) || order.restaurantId !== restaurantId) {
      throw new Error("This bill needs migration before more items can be added.");
    }
    const counts = { ...ticketCounts(order) };
    const status = skipKitchen ? "served" : "pending";
    counts[status]++;
    step = "read catalog and validate prices";
    const additions = await priceDirectItems(restaurant, items, requestId, tx);
    const stockSale = await prepareVariantSale(tx, restaurant, requestId, additions, userId);
    const extra = additions.reduce((sum, item) => sum + item.lineTotalCents, 0);
    if (extra < 0) throw new Error("The additional ticket total cannot be negative.");
    const totalCents = order.totalCents + extra;
    const ticketNumber = order.ticketCount + 1;
    tx.set(ticket, {
      orderId, orderNumber: order.orderNumber, restaurantId, orderType: order.orderType,
      tableId: order.tableId, tableName: order.tableName, ticketNumber, items: additions,
      status, cashierName: Object.hasOwn(staff, "name") ? staff.name : staff.username, createdBy: userId,
      requestFingerprint: fingerprint, createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    writeVariantSale(tx, stockSale);
    tx.update(bill, {
      items: [...order.items, ...additions], subtotal: totalCents / 100, total: totalCents / 100, totalCents,
      serviceEligibleCents: (order.serviceEligibleCents ?? 0) + calculateEligibleCents(additions),
      ticketCount: ticketNumber, ticketCounts: counts, lastTicketId: requestId,
      status: aggregateTicketStatus(counts), updatedAt: serverTimestamp(),
    });
    step = "atomic bill and ticket commit";
    return { orderNumber: order.orderNumber, ticketNumber };
  }).catch(reportFailure);
}
