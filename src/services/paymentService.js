import { httpsCallable } from "firebase/functions";
import { doc, getDocFromServer } from "firebase/firestore";

import {
  db, functions,
} from "../config/firebase";

const completePaymentFunction =
  httpsCallable(
    functions,
    "completePayment"
  );

export async function completePayment({
  orderId,
  paymentMethod,
  amountReceived,
  discountType,
  discountValue,
  reference,
  expectedTotal,
  expectedTicketCount,
}) {
  if (!orderId) {
    throw new Error(
      "Order ID is required."
    );
  }

  const result =
    await completePaymentFunction({
      orderId,
      paymentMethod,
      amountReceived,
      discountType,
      discountValue,
      reference,
      expectedTotal,
      expectedTicketCount,
    });

  return result.data;
}

export async function findPayment(restaurantId, orderId) {
  const snapshot = await getDocFromServer(doc(db, "restaurants", restaurantId, "payments", orderId));
  if (!snapshot.exists()) return null;
  const { receiptNumber, total, changeAmount, paymentMethod, amountReceived, tableId } = snapshot.data();
  return { paymentId: snapshot.id, alreadyPaid: true, receiptNumber, total, changeAmount, paymentMethod, amountReceived, tableReleased: Boolean(tableId) };
}
