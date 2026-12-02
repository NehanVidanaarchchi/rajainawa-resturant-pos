import { httpsCallable } from "firebase/functions";
import { functions } from "../config/firebase";
import { updateKitchenStatus } from "./kitchenService";

const addItems = httpsCallable(functions, "addOrderItems");
const migrate = httpsCallable(functions, "migrateOrderTickets", { timeout: 120000 });

export async function appendOrderItems(payload) {
  const { data } = await addItems(payload);
  return data;
}

export function markTicketServed(ticketId) {
  return updateKitchenStatus(ticketId, "served");
}

export async function migrateOrderTickets() {
  const { data } = await migrate();
  return data;
}
