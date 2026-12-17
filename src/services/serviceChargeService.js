import { doc, getDocFromServer, serverTimestamp, setDoc } from "firebase/firestore";
import { db } from "../config/firebase";
import { requireAdmin } from "./permissionService";

export function serviceChargeRef(restaurantId) {
  return doc(db, "restaurants", restaurantId, "settings", "serviceCharge");
}

export async function getServiceChargeSettings(restaurantId) {
  const snapshot = await getDocFromServer(serviceChargeRef(restaurantId));
  return snapshot.data() ?? { enabled: false, rateBps: 0 };
}

export async function saveServiceChargeSettings(restaurantId, enabled, percentage) {
  const admin = await requireAdmin();
  const rate = Number(percentage);
  if (admin.restaurantId !== restaurantId || typeof enabled !== "boolean" || percentage == null ||
      String(percentage).trim() === "" || !Number.isFinite(rate) || rate < 0 || rate > 100 ||
      (enabled && Math.round(rate * 100) === 0)) {
    throw new Error(enabled ? "Enter a service charge percentage between 0.01 and 100." :
      "Enter a service charge percentage between 0 and 100.");
  }
  await setDoc(serviceChargeRef(restaurantId), { enabled, rateBps: Math.round(rate * 100), updatedAt: serverTimestamp() });
}

export function calculateEligibleCents(items) {
  return items.reduce((sum, item) => sum + (item.serviceChargeEligible === true ? item.lineTotalCents : 0), 0);
}

export function calculateServiceCharge(eligibleCents, rateBps) {
  return Math.floor((eligibleCents * rateBps + 5000000) / 10000000) * 1000;
}
