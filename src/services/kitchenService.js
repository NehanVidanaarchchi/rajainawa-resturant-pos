import {
  httpsCallable,
} from "firebase/functions";
import { doc, runTransaction, serverTimestamp } from "firebase/firestore";

import {
  db, functions,
} from "../config/firebase";
import { requireCashier, requireKitchen } from "./permissionService";
import { aggregateTicketStatus, ticketCounts } from "./orderTicketState";

const updateKitchenStatusFunction =
  httpsCallable(
    functions,
    "updateKitchenOrderStatus"
  );

export async function updateKitchenStatus(
  orderId,
  status,
  fromKitchen = false
) {
  const transitions = { preparing: "pending", ready: "preparing", served: "ready" };
  if (!orderId || !Object.hasOwn(transitions, status)) {
    throw new Error(
      "Order ID is required."
    );
  }

  const operator = await (status === "served" && !fromKitchen ? requireCashier() : requireKitchen());
  const restaurant = doc(db, "restaurants", operator.restaurantId);
  const ticketRef = doc(restaurant, "kitchenTickets", orderId);
  const result = await runTransaction(db, async (transaction) => {
    const ticket = (await transaction.get(ticketRef)).data();
    if (!ticket) throw new Error("Kitchen ticket not found.");
    // Direct orders store the catalog variant index on each ticket line.
    if (!Number.isInteger(ticket.items?.[0]?.variantIndex)) return null;
    if (ticket.status === status) return { success: true, ticketId: orderId, status };
    const canComplete = fromKitchen && status === "served" && ["pending", "preparing", "ready"].includes(ticket.status);
    if (!canComplete && ticket.status !== transitions[status]) throw new Error("The ticket has already moved to another status.");
    const orderRef = doc(restaurant, "orders", ticket.orderId);
    const order = (await transaction.get(orderRef)).data();
    if (order?.paymentStatus !== "unpaid" && !(order?.orderType === "takeaway" && order.paymentStatus === "paid")) {
      throw new Error("The bill is already closed.");
    }
    const counts = { ...ticketCounts(order) };
    counts[ticket.status]--;
    counts[status]++;
    if (counts[ticket.status] < 0) throw new Error("The ticket totals need review.");

    const event = {
      preparing: { preparingAt: serverTimestamp(), preparedBy: operator.uid },
      ready: { readyAt: serverTimestamp(), readyBy: operator.uid },
      served: { servedAt: serverTimestamp(), servedBy: operator.uid },
    }[status];
    transaction.update(ticketRef, {
      status, updatedAt: serverTimestamp(), updatedBy: operator.uid, ...event,
      ...(canComplete && !ticket.readyAt && { readyAt: serverTimestamp() }),
    });
    const aggregate = aggregateTicketStatus(counts);
    transaction.update(orderRef, {
      status: order.paymentStatus === "paid" && aggregate === "served" ? "completed" : aggregate,
      ticketCounts: counts, lastTicketId: orderId, updatedAt: serverTimestamp(),
    });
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
