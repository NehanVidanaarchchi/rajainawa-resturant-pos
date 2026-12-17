import { doc, getDocFromServer, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../config/firebase";
import { getBusinessDate } from "../utils/businessDate";
import { toCents } from "../utils/currency";
import { requireCashier } from "./permissionService";
import { ticketCounts } from "./orderTicketState";
import { calculateServiceCharge, serviceChargeRef } from "./serviceChargeService";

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
  const counterRef = doc(restaurant, "counters", "receipts");

  return runTransaction(db, async (transaction) => {
    const existing = await transaction.get(paymentRef);
    if (existing.exists()) return paymentResult(orderId, existing.data(), true);

    const order = (await transaction.get(orderRef)).data();
    const takeaway = order?.orderType === "takeaway";
    if (!order?.requestFingerprint || order.paymentStatus !== "unpaid" ||
        !["pending", "preparing", "ready", "served"].includes(order.status) ||
        (!takeaway && (order.status !== "served" || ticketCounts(order).served !== order.ticketCount)) ||
        expectedTicketCount !== order.ticketCount ||
        !Number.isSafeInteger(order.totalCents) || order.totalCents !== toCents(expectedTotal)) {
      rejectPayment("This bill changed or has not been served. Reopen checkout.");
    }

    // The rules revalidate the served ticket and receipt settings against the commit.
    const [ticket, receipt] = await Promise.all([getDocFromServer(ticketRef), getDocFromServer(receiptRef)]);
    if (ticket.data()?.orderId !== orderId || (!takeaway && ticket.data().status !== "served")) {
      rejectPayment("Check the kitchen ticket before taking payment.");
    }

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
    let serviceChargeRateBps = 0;
    let serviceChargeCents = 0;
    if (input.applyServiceCharge === true) {
      const settings = (await transaction.get(serviceChargeRef(staff.restaurantId))).data();
      if (settings?.enabled !== true || !Number.isInteger(settings.rateBps) ||
          settings.rateBps <= 0 || settings.rateBps > 10000 || order.serviceEligibleCents <= 0 ||
          !Number.isSafeInteger(order.serviceEligibleCents) ||
          settings.rateBps !== input.expectedServiceChargeRateBps) {
        rejectPayment("Service charge settings changed or this bill is exempt. Reopen checkout.");
      }
      serviceChargeRateBps = settings.rateBps;
      serviceChargeCents = calculateServiceCharge(order.serviceEligibleCents, serviceChargeRateBps);
    }
    const totalCents = originalCents - discountCents + serviceChargeCents;
    const receivedCents = paymentMethod === "cash" ? toCents(input.amountReceived) : totalCents;
    const reference = paymentMethod === "cash" ? "" : String(input.reference ?? "").trim();
    if (totalCents <= 0 || !Number.isSafeInteger(receivedCents) || receivedCents < totalCents ||
        receivedCents > 100000000000 || reference.length > 120 || (paymentMethod !== "cash" && !reference)) {
      rejectPayment("Check the amount received and payment reference.");
    }

    const changeCents = receivedCents - totalCents;
    const counter = await transaction.get(counterRef);
    const lastNumber = counter.exists() ? counter.data().lastNumber : 0;
    if (!Number.isSafeInteger(lastNumber) || lastNumber < 0 || lastNumber >= Number.MAX_SAFE_INTEGER) {
      rejectPayment("The receipt counter is invalid. Contact an administrator.");
    }
    const nextNumber = lastNumber + 1;
    const payment = {
      orderId, receiptNumber: String(nextNumber).padStart(2, "0"), restaurantId: staff.restaurantId, businessDate: getBusinessDate(),
      orderNumber: order.orderNumber, orderType: order.orderType, tableId: order.tableId, tableName: order.tableName,
      items: order.items, ...(receipt.exists() && { receiptSettings: receipt.data() }),
      subtotal: originalCents / 100, originalTotal: originalCents / 100, total: totalCents / 100,
      totalCents, discountType, discountInput, discountValue: discountInput / 100,
      discountCents, discountAmount: discountCents / 100,
      serviceChargeRateBps, serviceChargeCents, serviceCharge: serviceChargeCents / 100,
      paymentMethod, receivedCents, changeCents, amountReceived: receivedCents / 100, changeAmount: changeCents / 100,
      reference, currency: "LKR", status: "completed", cashierName: Object.hasOwn(staff, "name") ? staff.name : staff.username,
      processedBy: staff.uid, discountApprovedBy: discountCents > 0 ? staff.uid : null, createdAt: serverTimestamp(),
    };
    transaction.set(paymentRef, payment);
    transaction.set(counterRef, { lastNumber: nextNumber, lastPaymentId: orderId, updatedAt: serverTimestamp() });
    transaction.update(orderRef, {
      status: !takeaway || order.status === "served" ? "completed" : order.status,
      paymentStatus: "paid", paymentId: orderId, paidTotal: payment.total,
      paidAt: serverTimestamp(), updatedAt: serverTimestamp(),
    });
    if (tableRef) transaction.update(tableRef, { status: "available", activeOrderId: null, updatedAt: serverTimestamp() });
    return paymentResult(orderId, payment);
  });
}
