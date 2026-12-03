import {
  httpsCallable,
} from "firebase/functions";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";

import {
  db, functions,
} from "../config/firebase";
import { requireCashier, requireKitchen } from "./permissionService";

const updateKitchenStatusFunction =
  httpsCallable(
    functions,
    "updateKitchenOrderStatus"
  );

export async function updateKitchenStatus(
  orderId,
  status
) {
  const transitions = { preparing: "pending", ready: "preparing", served: "ready" };
  if (!orderId || !Object.hasOwn(transitions, status)) {
    throw new Error(
      "Order ID is required."
    );
  }

  const operator = await (status === "served" ? requireCashier() : requireKitchen());
  const restaurant = doc(db, "restaurants", operator.restaurantId);
  const ticketRef = doc(restaurant, "kitchenTickets", orderId);
  const result = await runTransaction(db, async (transaction) => {
    const ticket = (await transaction.get(ticketRef)).data();
    if (!ticket) throw new Error("Kitchen ticket not found.");
    // Direct orders store the catalog variant index on each ticket line.
    if (ticket.orderId !== orderId || !Number.isInteger(ticket.items?.[0]?.variantIndex)) return null;
    if (ticket.status === status) return { success: true, ticketId: orderId, status };
    if (ticket.status !== transitions[status]) throw new Error("The ticket has already moved to another status.");

    const event = {
      preparing: { preparingAt: serverTimestamp(), preparedBy: operator.uid },
      ready: { readyAt: serverTimestamp(), readyBy: operator.uid },
      served: { servedAt: serverTimestamp(), servedBy: operator.uid },
    }[status];
    transaction.update(ticketRef, {
      status, updatedAt: serverTimestamp(), updatedBy: operator.uid, ...event,
    });
    transaction.update(doc(restaurant, "orders", orderId), { status, updatedAt: serverTimestamp() });
    return { success: true, ticketId: orderId, status };
  });
  if (result) return result;

  const response =
    await updateKitchenStatusFunction({
      orderId,
      status,
    });

  return response.data;
}
