import { localDB } from "../database/localDB";
import { calculateCartTotal } from "../utils/currency";

export function draftKey({ projectId, restaurantId, userId }) {
  return JSON.stringify(["pos-drafts", projectId, restaurantId, userId]);
}

export function isUnresolved(record) {
  return ["pending", "syncing", "conflict"].includes(record.status);
}

export function localOrderRecords({ projectId, restaurantId }) {
  return localDB.syncQueue.where("restaurantId").equals(restaurantId)
    .filter((record) => record.projectId === projectId && record.kind === "pos-order");
}

function checkoutKey({ projectId, restaurantId }, tableId) {
  return JSON.stringify(["pos-checkout", projectId, restaurantId, tableId]);
}

export async function enqueueOrder(scope, tableId, tableName, expected, targetOrderId) {
  const key = draftKey(scope);
  return localDB.transaction("rw", localDB.settings, localDB.syncQueue, async () => {
    const saved = await localDB.settings.get(key);
    const cart = saved?.carts[tableId];
    if (!cart?.items.length || (cart.pendingId ?? null) !== (expected.pendingId ?? null) ||
        JSON.stringify(cart.items) !== JSON.stringify(expected.items)) {
      throw new Error("This draft changed in another window. Review it and try again.");
    }
    const blocked = await localOrderRecords(scope)
      .filter((record) => record.entityId === tableId && isUnresolved(record)).first();
    if (blocked) throw new Error("Resolve the order already queued for this table or takeaway.");
    const checkout = tableId !== "takeaway" && await localDB.settings.get(checkoutKey(scope, tableId));
    if (checkout?.until > Date.now()) throw new Error("Checkout is in progress for this table on this device.");

    const operationId = cart.pendingId ?? Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    const record = {
      ...scope,
      kind: "pos-order",
      operationId,
      entityId: tableId,
      tableName,
      targetOrderId: cart.pendingId ? cart.targetOrderId ?? null : targetOrderId,
      items: cart.items,
      total: calculateCartTotal(cart.items),
      status: "pending",
      attempts: 0,
      nextAttemptAt: 0,
      createdAt: Date.now(),
    };

    await localDB.syncQueue.add(record);
    const carts = { ...saved.carts };
    delete carts[tableId];
    await localDB.settings.put({ key, carts });
    return record;
  });
}

export function hasUnresolvedOrder(scope, order) {
  return localOrderRecords(scope).filter((record) => isUnresolved(record) && (
    record.targetOrderId === order.id ||
    (order.tableId && record.entityId === order.tableId) ||
    record.operationId === order.id
  )).first().then(Boolean);
}

export async function withCheckoutGuard(scope, order, complete) {
  const key = checkoutKey(scope, order.tableId ?? order.id);
  const lease = await localDB.transaction("rw", localDB.settings, localDB.syncQueue, async () => {
    if (await hasUnresolvedOrder(scope, order)) {
      throw Object.assign(new Error("Resolve queued orders in the synchronization center before taking payment."), {
        code: "functions/failed-precondition",
      });
    }
    const current = await localDB.settings.get(key);
    const now = Date.now();
    if (current?.until > now) {
      throw Object.assign(new Error("Checkout is already in progress on this device."), {
        code: "functions/failed-precondition",
      });
    }
    const until = now + 120000;
    await localDB.settings.put({ key, until });
    return until;
  });
  try {
    return await complete();
  } finally {
    await localDB.transaction("rw", localDB.settings, async () => {
      if ((await localDB.settings.get(key))?.until === lease) await localDB.settings.delete(key);
    }).catch((error) => console.error("Checkout guard cleanup failed:", error.name));
  }
}

export async function retryQueuedOrder(scope, id) {
  return localDB.transaction("rw", localDB.syncQueue, async () => {
    const row = await localDB.syncQueue.get(id);
    if (!row || row.projectId !== scope.projectId || row.restaurantId !== scope.restaurantId ||
        row.userId !== scope.userId || !["pending", "conflict"].includes(row.status)) return;
    await localDB.syncQueue.update(id, { status: "pending", nextAttemptAt: 0, error: "" });
  });
}

export async function archiveConflict(scope, id) {
  return localDB.transaction("rw", localDB.syncQueue, async () => {
    const row = await localDB.syncQueue.get(id);
    if (!row || row.projectId !== scope.projectId || row.restaurantId !== scope.restaurantId ||
        row.userId !== scope.userId || row.status !== "conflict") return;
    await localDB.syncQueue.update(id, { status: "archived", reviewedAt: Date.now() });
  });
}
