import { doc, getDocFromServer, runTransaction, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../config/firebase";
import { getBusinessDate } from "../utils/businessDate";
import { toMilliseconds } from "../utils/timeUtils";

export const bankFields = [
  ["bankName", "Bank name", 100],
  ["accountNumber", "Account number", 64],
  ["accountHolderName", "Account holder name", 150],
  ["branch", "Branch", 100],
];

function bankRef(restaurantId) {
  return doc(db, "restaurants", restaurantId, "settings", "onlinePayment");
}

export async function loadBankDetails(restaurantId) {
  const snapshot = await getDocFromServer(bankRef(restaurantId));
  return snapshot.exists() ? snapshot.data() : null;
}

export async function saveBankDetails(restaurantId, form) {
  const details = {};
  for (const [key, label, limit] of bankFields) {
    const value = form[key]?.trim();
    if (!value || value.length > limit) throw new Error(`Enter a valid ${label.toLowerCase()}.`);
    details[key] = value;
  }
  await setDoc(bankRef(restaurantId), { ...details, updatedAt: serverTimestamp() });
}

function openingRef(restaurantId, day) {
  return doc(db, "restaurants", restaurantId, "cashOpenings", day);
}

export async function loadOpeningBalance(restaurantId, day) {
  const snapshot = await getDocFromServer(openingRef(restaurantId, day));
  return snapshot.exists() ? snapshot.data() : null;
}

export function saveOpeningBalance(restaurantId, uid, day, amount) {
  const value = String(amount).trim();
  const amountCents = Math.round(Number(value) * 100);
  if (!/^\d+(\.\d{1,2})?$/.test(value) || !Number.isSafeInteger(amountCents) ||
      amountCents < 0 || amountCents > 100000000000 || day !== getBusinessDate()) {
    throw new Error("Enter a valid opening balance for today.");
  }
  const ref = openingRef(restaurantId, day);
  return runTransaction(db, async (transaction) => {
    const existing = await transaction.get(ref);
    if (existing.exists()) return existing.data();
    const opening = { businessDate: day, amountCents, openedBy: uid, createdAt: serverTimestamp() };
    transaction.set(ref, opening);
    return opening;
  });
}

export function deletePayment(restaurantId, uid, paymentId, reason) {
  const note = reason.trim();
  if (!note || note.length > 500) throw new Error("Enter a correction reason of up to 500 characters.");
  const paymentRef = doc(db, "restaurants", restaurantId, "payments", paymentId);
  const marker = doc(db, "restaurants", restaurantId, "paymentDeletions", paymentId);
  return runTransaction(db, async (transaction) => {
    if ((await transaction.get(marker)).exists()) return;
    const payment = (await transaction.get(paymentRef)).data();
    if (payment?.status !== "completed") throw new Error("This payment is unavailable.");
    const time = toMilliseconds(payment.createdAt);
    const businessDate = payment.businessDate || (time === null ? "" : getBusinessDate(time));
    if (!businessDate) throw new Error("This payment has no business date.");
    const closing = doc(db, "restaurants", restaurantId, "cashClosings", businessDate);
    if ((await transaction.get(closing)).exists()) throw new Error("This business day is already closed.");
    transaction.set(marker, {
      paymentId, businessDate, receiptNumber: payment.receiptNumber ?? null,
      reason: note, deletedBy: uid, deletedAt: serverTimestamp(),
    });
    transaction.delete(paymentRef);
  });
}

export function excludeVoidedPayments(payments, voids) {
  const ids = new Set(voids.map((entry) => entry.id));
  return payments.filter((payment) => !ids.has(payment.id ?? payment.orderId));
}
