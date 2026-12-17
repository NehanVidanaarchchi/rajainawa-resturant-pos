import { httpsCallable } from "firebase/functions";
import { auth, functions } from "../config/firebase";
import { appendOrderItems } from "./activeOrderService";
import { createDirectOrder } from "./directOrderService";
import { appendDirectItems } from "./directAdditionalOrderService";
export { createDirectOrder as submitDirectOrder } from "./directOrderService";
export { appendDirectItems } from "./directAdditionalOrderService";

// Keep each validated transaction small enough for Firestore rule reads.
export const ORDER_BATCH_SIZE = 1;

export async function submitDirectOrderBatches({ restaurantId, userId, tableId, orderId, requestId, items, batchSize, skipKitchen }) {
  if (!items.length) throw new Error("The order is empty.");

  let result;
  for (let offset = 0; offset < items.length; offset += batchSize) {
    const batchId = offset === 0 ? requestId : `${requestId}_${offset}`;
    const batch = {
      restaurantId, userId, requestId: batchId, skipKitchen,
      items: items.slice(offset, offset + batchSize),
    };
    try {
      result = orderId || offset > 0
        ? await appendDirectItems({ ...batch, orderId: orderId || requestId })
        : await createDirectOrder({ ...batch, tableId });
    } catch (error) {
      if (offset === 0) throw error;
      throw Object.assign(new Error(
        `${offset} of ${items.length} selections were confirmed. Check or retry this draft to send the rest. ${error.message}`,
        { cause: error },
      ), { partialSubmission: true });
    }
  }

  return result;
}

const createOrder = httpsCallable(functions, "createOrder");
const cancelUnpaidOrder = httpsCallable(functions, "cancelUnpaidOrder");

export async function cancelOrder({ orderId, reason, restaurantId, userId }) {
  if (auth.currentUser?.uid !== userId) throw new Error("Your staff session changed. Sign in again.");
  const { data } = await cancelUnpaidOrder({
    orderId, reason, expectedRestaurantId: restaurantId, expectedUserId: userId,
  });
  return data;
}

export async function submitOrder(tableId, { pendingId, targetOrderId, items }, restaurantId, userId) {
  if (auth.currentUser?.uid !== userId) {
    throw Object.assign(new Error("Sign in again to synchronize orders."), { code: "functions/unauthenticated" });
  }
  const payload = {
    requestId: pendingId,
    expectedRestaurantId: restaurantId,
    expectedUserId: userId,
    items: items.map(({ productId, variantId, unitPrice, quantity }) => ({
      productId, variantId, unitPrice, quantity,
    })),
  };
  if (targetOrderId) return appendOrderItems({ ...payload, orderId: targetOrderId });
  const { data } = await createOrder({ ...payload, tableId });
  return data;
}
