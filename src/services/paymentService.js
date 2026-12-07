import { httpsCallable } from "firebase/functions";
import { doc, getDocFromServer } from "firebase/firestore";
import { completeDirectPayment, paymentResult } from "./directPaymentService";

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
  direct,
  restaurantId,
  userId,
  applyServiceCharge,
  expectedServiceChargeRateBps,
}) {
  if (!orderId) {
    throw new Error(
      "Order ID is required."
    );
  }

  if (direct) {
    return completeDirectPayment({
      orderId, paymentMethod, amountReceived, discountType, discountValue, reference,
      expectedTotal, expectedTicketCount, restaurantId, userId,
      applyServiceCharge, expectedServiceChargeRateBps,
    });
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
  return paymentResult(snapshot.id, snapshot.data(), true);
}
