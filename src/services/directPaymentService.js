import { doc, getDocFromServer, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../config/firebase";
import { getBusinessDate } from "../utils/businessDate";
import { toCents } from "../utils/currency";
import { requireCashier } from "./permissionService";

function rejectPayment(message) {
  throw Object.assign(new Error(message), { code: "functions/failed-precondition" });
}

export function paymentResult(id, payment, alreadyPaid = false) {
  const { receiptNumber, total, changeAmount, paymentMethod, amountReceived, tableId } = payment;
  return { paymentId: id, alreadyPaid, receiptNumber, total, changeAmount, paymentMethod, amountReceived, tableReleased: Boolean(tableId) };
}

export async function completeDirectPayment(input) {
  const staff = await requireCashier();
  if (input.restaurantId !== staff.restaurantId || input.userId !== staff.uid) {
    rejectPayment("Your staff session changed. Reopen checkout.");
  }
  const { orderId, paymentMethod, discountType, discountValue, expectedTotal, expectedTicketCount } = input;
  if (typeof orderId !== "string" || !/^[a-zA-Z0-9_-]{16,80}$/.test(orderId) ||
      !["cash", "card", "transfer"].includes(paymentMethod) ||
      !["none", "fixed", "percentage"].includes(discountType)) {
    rejectPayment("Invalid payment information.");
  }
  if (discountType !== "none" && staff.role !== "admin") rejectPayment("Administrator approval is required for discounts.");

  const restaurant = doc(db, "restaurants", staff.restaurantId);
  const orderRef = doc(restaurant, "orders", orderId);
  const paymentRef = doc(restaurant, "payments", orderId);
  const ticketRef = doc(restaurant, "kitchenTickets", orderId);
  const receiptRef = doc(restaurant, "settings", "receipt");

  return runTransaction(db, async (transaction) => {
    const existing = await transaction.get(paymentRef);
    if (existing.exists()) return paymentResult(orderId, existing.data(), true);

    const order = (await transaction.get(orderRef)).data();
    if (!order?.requestFingerprint || order.paymentStatus !== "unpaid" || order.status !== "served" ||
        order.ticketCount !== 1 || expectedTicketCount !== order.ticketCount ||
        !Number.isSafeInteger(order.totalCents) || order.totalCents !== toCents(expectedTotal)) {
      rejectPayment("This bill changed or has not been served. Reopen checkout.");
    }

    // The rules revalidate the served ticket and receipt settings against the commit.
    const [ticket, receipt] = await Promise.all([getDocFromServer(ticketRef), getDocFromServer(receiptRef)]);
    if (ticket.data()?.status !== "served") rejectPayment("Mark the kitchen ticket as served first.");

    const tableRef = order.tableId ? doc(restaurant, "tables", order.tableId) : null;
    if (tableRef) {
      const table = (await transaction.get(tableRef)).data();
      if (table?.status !== "occupied" || table.activeOrderId !== orderId) rejectPayment("The table assignment changed.");
    }

    const originalCents = order.totalCents;
    const discountInput = discountType === "none" ? 0 : toCents(discountValue);
    if (!Number.isSafeInteger(discountInput) || discountInput < 0 ||
        (discountType === "fixed" && discountInput >= originalCents) ||
        (discountType === "percentage" && discountInput >= 10000)) {
      rejectPayment("Enter a valid discount that leaves a balance to pay.");
    }
    const discountCents = discountType === "fixed" ? discountInput
      : discountType === "percentage" ? Math.floor((originalCents * discountInput + 5000) / 10000) : 0;
    const totalCents = originalCents - discountCents;
    const receivedCents = paymentMethod === "cash" ? toCents(input.amountReceived) : totalCents;
    const reference = paymentMethod === "cash" ? "" : String(input.reference ?? "").trim();
    if (totalCents <= 0 || !Number.isSafeInteger(receivedCents) || receivedCents < totalCents ||
        receivedCents > 100000000000 || reference.length > 120 || (paymentMethod !== "cash" && !reference)) {
      rejectPayment("Check the amount received and payment reference.");
    }

    const changeCents = receivedCents - totalCents;
    const payment = {
      orderId, receiptNumber: "RCPT-" + orderId, restaurantId: staff.restaurantId, businessDate: getBusinessDate(),
      orderNumber: order.orderNumber, orderType: order.orderType, tableId: order.tableId, tableName: order.tableName,
      items: order.items, ...(receipt.exists() && { receiptSettings: receipt.data() }),
      subtotal: originalCents / 100, originalTotal: originalCents / 100, total: totalCents / 100,
      totalCents, discountType, discountInput, discountValue: discountInput / 100,
      discountCents, discountAmount: discountCents / 100,
      paymentMethod, receivedCents, changeCents, amountReceived: receivedCents / 100, changeAmount: changeCents / 100,
      reference, currency: "LKR", status: "completed", cashierName: staff.name ?? staff.username,
      processedBy: staff.uid, discountApprovedBy: discountCents > 0 ? staff.uid : null, createdAt: serverTimestamp(),
    };
    transaction.set(paymentRef, payment);
    transaction.update(orderRef, {
      status: "completed", paymentStatus: "paid", paymentId: orderId, paidTotal: payment.total,
      paidAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    if (tableRef) transaction.update(tableRef, { status: "available", activeOrderId: null, updatedAt: serverTimestamp() });
    return paymentResult(orderId, payment);
  });
}
