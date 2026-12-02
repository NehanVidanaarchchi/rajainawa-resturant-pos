import { doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../config/firebase";
import { requireAdmin } from "./permissionService";

const maxTables = 100;
const tableNumberPattern = /^table_(0[1-9]|[1-9][0-9]|100)$/;
const idFor = (number) => `table_${String(number).padStart(2, "0")}`;
const canDisable = (table) => table.status === "available" && !table.activeOrderId;

function validateDetails({ name = "", area = "", capacity = 4 }, creating) {
  if (typeof name !== "string" || (!creating && !name.trim()) || name.trim().length > 60 ||
      typeof area !== "string" || area.trim().length > 80 ||
      !Number.isInteger(capacity) || capacity < 1 || capacity > 100) {
    throw new Error("Enter a valid table name, seating capacity, and dining area.");
  }
  return { name: name.trim(), capacity, area: area.trim() || "Ground Floor" };
}

function tableRef(restaurant, id) {
  if (typeof id !== "string" || !tableNumberPattern.test(id)) throw new Error("Invalid table ID.");
  return doc(restaurant, "tables", id);
}

function createTable(restaurantId, number, { name, capacity = 4, area = "Ground Floor" } = {}) {
  return {
    id: idFor(number), restaurantId, tableNumber: number,
    name: name || `Table ${String(number).padStart(2, "0")}`,
    capacity, area, active: true, status: "available", activeOrderId: null,
    createdAt: serverTimestamp(), updatedAt: serverTimestamp(),
  };
}

async function manageTables(scope, action) {
  const admin = await requireAdmin(scope);
  const restaurant = doc(db, "restaurants", admin.restaurantId);
  return runTransaction(db, async (transaction) => {
    const settings = await transaction.get(doc(restaurant, "settings", "general"));
    if (settings.data()?.initialized !== true) {
      throw new Error("Initialize the restaurant from the dashboard first.");
    }
    return action(transaction, restaurant, admin);
  });
}

async function readTables(transaction, restaurant) {
  return Promise.all(Array.from({ length: maxTables }, (_, index) =>
    transaction.get(tableRef(restaurant, idFor(index + 1))),
  ));
}

async function hash(value) {
  const encoded = new TextEncoder().encode(JSON.stringify(value));
  const bytes = await crypto.subtle.digest("SHA-256", encoded);
  return Array.from(new Uint8Array(bytes), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function addRestaurantTable(data) {
  const details = validateDetails(data, true);
  if (typeof data.requestId !== "string" || !/^[A-Za-z0-9_-]{16,80}$/.test(data.requestId)) {
    throw new Error("Invalid table creation request.");
  }
  return manageTables(data, async (transaction, restaurant, admin) => {
    const [creationKey, creationHash] = await Promise.all([
      hash([admin.uid, data.requestId]),
      hash([details.name, details.capacity, details.area]),
    ]);
    const tables = await readTables(transaction, restaurant);
    const previous = tables.find((snapshot) => snapshot.data()?.creationKey === creationKey);
    if (previous) {
      if (previous.data().creationHash !== creationHash) {
        throw new Error("This request already created a table with different details.");
      }
      return { tableId: previous.id, tableNumber: Number(previous.id.slice(6)) };
    }
    const number = tables.findLastIndex((snapshot) => snapshot.exists()) + 2;
    if (number > maxTables) throw new Error("The restaurant already reached the 100-table limit.");
    const table = createTable(restaurant.id, number, details);
    transaction.set(tableRef(restaurant, table.id), { ...table, creationKey, creationHash });
    return { tableId: table.id, tableNumber: number };
  });
}

export function updateRestaurantTable(data) {
  const details = validateDetails(data, false);
  return manageTables(data, async (transaction, restaurant) => {
    const ref = tableRef(restaurant, data.tableId);
    if (!(await transaction.get(ref)).exists()) throw new Error("Table not found.");
    transaction.update(ref, { ...details, updatedAt: serverTimestamp() });
  });
}

export function setRestaurantTableActive(data) {
  if (typeof data.active !== "boolean") throw new Error("Invalid table status.");
  return manageTables(data, async (transaction, restaurant) => {
    const ref = tableRef(restaurant, data.tableId);
    const snapshot = await transaction.get(ref);
    const table = snapshot.data();
    if (!table) throw new Error("Table not found.");
    if (!data.active && !canDisable(table)) throw new Error(`${table.name || ref.id} is occupied or reserved.`);
    if (table.active !== data.active) transaction.update(ref, { active: data.active, updatedAt: serverTimestamp() });
  });
}

export function configureRestaurantTables(data) {
  const count = Number(data.count);
  if (!Number.isInteger(count) || count < 1 || count > maxTables) throw new Error("Select between 1 and 100 tables.");
  return manageTables(data, async (transaction, restaurant) => {
    const tables = await readTables(transaction, restaurant);
    for (const snapshot of tables.slice(count)) {
      const table = snapshot.data();
      if (table && !canDisable(table)) throw new Error(`${table.name || snapshot.id} is occupied or reserved.`);
    }

    let createdTables = 0;
    tables.forEach((snapshot, index) => {
      const number = index + 1;
      const active = number <= count;
      if (!snapshot.exists()) {
        if (active) {
          transaction.set(snapshot.ref, createTable(restaurant.id, number));
          createdTables++;
        }
      } else if (snapshot.data().active !== active) {
        transaction.update(snapshot.ref, { active, updatedAt: serverTimestamp() });
      }
    });
    return { activeTableCount: count, createdTables };
  });
}
