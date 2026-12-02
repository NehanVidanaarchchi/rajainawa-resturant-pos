import { localDB } from "../database/localDB";
import { localOrderRecords } from "./offlineOrderService";
import { submitOrder } from "./orderService";

const runs = new Map();
const leaseMs = 120000;
const conflicts = new Set([
  "functions/invalid-argument", "functions/failed-precondition", "functions/already-exists",
  "functions/not-found", "functions/permission-denied",
]);

function claimNext(scope) {
  return localDB.transaction("rw", localDB.syncQueue, async () => {
    const now = Date.now();
    const rows = await localOrderRecords(scope).filter((row) => row.userId === scope.userId && (
      (row.status === "pending" && row.nextAttemptAt <= now) ||
      (row.status === "syncing" && row.leaseUntil <= now)
    )).sortBy("createdAt");
    const row = rows[0];
    if (!row) return null;
    const attempt = row.attempts + 1;
    await localDB.syncQueue.update(row.id, { status: "syncing", attempts: attempt, leaseUntil: now + leaseMs });
    return { ...row, attempts: attempt };
  });
}

function settle(row, changes) {
  return localDB.transaction("rw", localDB.syncQueue, async () => {
    const current = await localDB.syncQueue.get(row.id);
    if (current?.status === "syncing" && current.attempts === row.attempts) {
      await localDB.syncQueue.update(row.id, { ...changes, leaseUntil: 0 });
    }
  });
}

async function drain(scope, canSync) {
  for (let count = 0; count < 25 && canSync(); count++) {
    const row = await claimNext(scope);
    if (!row) return;
    if (!canSync()) {
      await settle(row, { status: "pending", nextAttemptAt: 0 });
      return;
    }
    let result;
    try {
      result = await submitOrder(row.entityId, {
        pendingId: row.operationId, targetOrderId: row.targetOrderId, items: row.items,
      }, scope.restaurantId, scope.userId);
    } catch (error) {
      const conflict = conflicts.has(error.code);
      await settle(row, {
        status: conflict ? "conflict" : "pending",
        nextAttemptAt: conflict ? 0 : Date.now() + Math.min(120000, 5000 * 2 ** Math.min(row.attempts - 1, 5)),
        error: conflict ? error.message : "Synchronization interrupted. The same request will be retried.",
      });
      continue;
    }
    await settle(row, { status: "synced", result, error: "", syncedAt: Date.now() });
  }
}

export function synchronizeOrders(scope, canSync) {
  const key = JSON.stringify([scope.projectId, scope.restaurantId, scope.userId]);
  if (runs.has(key)) return runs.get(key);
  const run = drain(scope, canSync).finally(() => runs.delete(key));
  runs.set(key, run);
  return run;
}
