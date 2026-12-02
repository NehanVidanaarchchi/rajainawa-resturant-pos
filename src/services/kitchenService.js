import {
  httpsCallable,
} from "firebase/functions";

import {
  functions,
} from "../config/firebase";

const updateKitchenStatusFunction =
  httpsCallable(
    functions,
    "updateKitchenOrderStatus"
  );

export async function updateKitchenStatus(
  orderId,
  status
) {
  if (!orderId) {
    throw new Error(
      "Order ID is required."
    );
  }

  const result =
    await updateKitchenStatusFunction({
      orderId,
      status,
    });

  return result.data;
}
