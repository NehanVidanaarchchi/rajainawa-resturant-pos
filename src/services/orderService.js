import { httpsCallable } from "firebase/functions";
import { auth, functions } from "../config/firebase";
import { appendOrderItems } from "./activeOrderService";
export { createDirectOrder as submitDirectOrder } from "./directOrderService";
export { appendDirectItems } from "./directAdditionalOrderService";

const createOrder = httpsCallable(functions, "createOrder");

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
