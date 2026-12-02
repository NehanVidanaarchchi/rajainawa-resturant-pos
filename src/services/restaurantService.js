import { doc, getDocFromServer, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../config/firebase";

const tableCount = 15;
const defaults = { name: "Rajainawa Restaurant", currency: "LKR", timezone: "Asia/Colombo" };

export async function checkRestaurantSetup(restaurantId) {
  const settings = await getDocFromServer(doc(db, "restaurants", restaurantId, "settings", "general"));
  return settings.data()?.initialized === true;
}

export function initializeRestaurant(restaurantId, adminUid) {
  const restaurantRef = doc(db, "restaurants", restaurantId);
  const settingsRef = doc(restaurantRef, "settings", "general");
  const tableRefs = Array.from({ length: tableCount }, (_, index) =>
    doc(restaurantRef, "tables", `table_${String(index + 1).padStart(2, "0")}`),
  );

  return runTransaction(db, async (transaction) => {
    const settings = await transaction.get(settingsRef);
    if (settings.data()?.initialized === true) return { createdTables: 0, alreadyInitialized: true };

    const [restaurant, ...tables] = await Promise.all(
      [restaurantRef, ...tableRefs].map((ref) => transaction.get(ref)),
    );

    if (!restaurant.exists()) {
      transaction.set(restaurantRef, {
        ...defaults,
        active: true,
        totalTables: tableCount,
        createdBy: adminUid,
        createdAt: serverTimestamp(),
      });
    }

    const existing = restaurant.data();
    if (!settings.exists()) {
      transaction.set(settingsRef, {
        restaurantName: existing?.name || defaults.name,
        currency: existing?.currency || defaults.currency,
        currencySymbol: (existing?.currency || defaults.currency) === "LKR" ? "Rs." : existing.currency,
        timezone: existing?.timezone || defaults.timezone,
        totalTables: tableCount,
        taxEnabled: false,
        taxPercentage: 0,
        serviceChargeEnabled: false,
        serviceChargePercentage: 0,
        receiptPrefix: "RAJ",
        initialized: true,
        schemaVersion: 1,
        createdBy: adminUid,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else if (settings.data().initialized !== true) {
      transaction.update(settingsRef, { initialized: true, updatedAt: serverTimestamp() });
    }

    let createdTables = 0;
    tables.forEach((snapshot, index) => {
      if (snapshot.exists()) return;
      const ref = tableRefs[index];
      transaction.set(ref, {
        id: ref.id,
        name: `Table ${String(index + 1).padStart(2, "0")}`,
        tableNumber: index + 1,
        restaurantId,
        capacity: 4,
        area: "Ground Floor",
        status: "available",
        activeOrderId: null,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      createdTables++;
    });

    return { createdTables };
  });
}
