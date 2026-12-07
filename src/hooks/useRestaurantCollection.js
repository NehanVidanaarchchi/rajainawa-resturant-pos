import { useEffect, useState } from "react";
import { collection, onSnapshot, query, Timestamp, where } from "firebase/firestore";
import { db } from "../config/firebase";
import { useAuth } from "../context/useAuth";
import { localDB } from "../database/localDB";
import { toMilliseconds } from "../utils/timeUtils";

const initialState = { data: [], loading: true, error: "", fromCache: true };

function sortItems(items, collectionName) {
  return ["orders", "payments", "stockMovements", "expenses", "cashClosings"].includes(collectionName)
    ? items.sort((a, b) => (toMilliseconds(b.createdAt) ?? 0) - (toMilliseconds(a.createdAt) ?? 0))
    : items.sort((a, b) => (a.name ?? a.id).localeCompare(b.name ?? b.id));
}

export default function useRestaurantCollection(restaurantId, collectionName, { start, end, windowKey = "business-window", orderType } = {}) {
  const { user } = useAuth();
  const uid = user?.uid;
  const bounded = start !== undefined && end !== undefined;
  const cacheScope = JSON.stringify([db.app.options.projectId, uid, restaurantId, collectionName,
    ...(bounded ? [windowKey] : []), ...(orderType ? [orderType] : [])]);
  const scope = bounded ? JSON.stringify([cacheScope, start, end]) : cacheScope;
  const [state, setState] = useState(initialState);
  const label = { tables: "dining tables", orders: "orders", payments: "payments",
    inventory: "inventory", recipes: "recipes", stockMovements: "stock movements",
    expenses: "expenses", cashClosings: "cash closings" }[collectionName] ?? "menu";

  useEffect(() => {
    if (!uid || !restaurantId) return;

    let active = true;
    let settled = false;
    const table = localDB.table(collectionName);
    const scopedRows = () => table.where("restaurantId").equals(restaurantId)
      .filter((item) => item.cacheScope === cacheScope);
    const publish = (data, fromCache, error = "") =>
      setState({ scope, data, fromCache, error, loading: false });

    scopedRows().toArray().then((rows) => {
      if (!active || settled) return;
      const items = rows.filter((row) => !bounded || (row.createdAt >= start && row.createdAt < end))
        .map(({ cacheScope: _scope, documentId, ...row }) => ({ ...row, id: documentId }));
      publish(sortItems(items, collectionName), true);
    }).catch((error) => {
      if (active && !settled) publish([], true, `Unable to read the local cache for the ${label}.`);
      console.error("Menu cache read failed:", error);
    });

    const restaurantCollection = collection(db, "restaurants", restaurantId, collectionName);
    const filters = [
      ...(orderType ? [where("orderType", "==", orderType)] : []),
      ...(bounded ? [where("createdAt", ">=", Timestamp.fromMillis(start)),
        where("createdAt", "<", Timestamp.fromMillis(end))] : []),
    ];
    const source = filters.length ? query(restaurantCollection, ...filters) : restaurantCollection;
    const unsubscribe = onSnapshot(
      source,
      { includeMetadataChanges: true },
      (snapshot) => {
        // Firestore's disk cache can survive a sign-out. Use the staff-scoped menu copy offline.
        if (!active) return;
        if (snapshot.metadata.fromCache) {
          setState((previous) => previous.scope === scope
            ? { ...previous, fromCache: true }
            : previous);
          return;
        }
        if (snapshot.metadata.hasPendingWrites) return;
        settled = true;
        const items = sortItems(snapshot.docs.map((entry) => ({
          ...entry.data(),
          id: entry.id,
          restaurantId,
        })), collectionName);
        publish(items, false);

        const rows = items.map((item) => ({
          ...item,
          id: JSON.stringify([cacheScope, item.id]),
          documentId: item.id,
          cacheScope,
          createdAt: item.createdAt?.toMillis?.() ?? null,
          updatedAt: item.updatedAt?.toMillis?.() ?? null,
        }));
        localDB.transaction("rw", table, async () => {
          await scopedRows().delete();
          if (rows.length) await table.bulkPut(rows);
        }).catch((error) => console.error("Menu cache write failed:", error));
      },
      (error) => {
        if (!active) return;
        settled = true;
        if (error.code === "permission-denied" || error.code === "unauthenticated") {
          publish([], true, `You do not have permission to view the ${label}.`);
          scopedRows().delete().catch((err) => console.error("Menu cache cleanup failed:", err));
          return;
        }

        setState((previous) => ({
          ...(previous.scope === scope ? previous : initialState),
          scope,
          loading: false,
          fromCache: true,
          error: `Unable to load the ${label} from Firestore.`,
        }));
      },
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [uid, restaurantId, collectionName, scope, cacheScope, label, bounded, start, end, orderType]);

  if (!uid || !restaurantId) return { ...initialState, loading: false };
  return state.scope === scope ? state : initialState;
}
