import Dexie from "dexie";

export const localDB = new Dexie("NeeZRestaurantPOS");

localDB.version(1).stores({
  products: "id, restaurantId, categoryId, available",

  categories: "id, restaurantId, name",

  tables: "id, restaurantId, tableNumber, status",

  orders:
    "id, restaurantId, tableId, status, syncStatus, createdAt",

  payments:
    "id, restaurantId, orderId, syncStatus, createdAt",

  syncQueue:
    "++id, &operationId, restaurantId, entityId, status, createdAt",

  settings: "key",
});

localDB.version(2).stores({
  inventory: "id, restaurantId",
  recipes: "id, restaurantId",
  stockMovements: "id, restaurantId",
});

localDB.version(3).stores({
  expenses: "id, restaurantId",
  cashClosings: "id, restaurantId",
});

localDB.version(4).stores({
  paymentVoids: "id, restaurantId",
});

export async function initializeLocalDB() {
  try {
    await localDB.open();

    return true;
  } catch (error) {
    console.error("Local database error:", error);

    return false;
  }
}

export default localDB;
