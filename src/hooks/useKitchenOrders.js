import { useEffect, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { db } from "../config/firebase";
import { useAuth } from "../context/useAuth";
import { localDB } from "../database/localDB";
import { toMilliseconds } from "../utils/timeUtils";

const activeStatuses = ["pending", "preparing", "ready"];
const historyStatuses = ["ready", "served", "completed"];
const initial = { orders: [], loading: true, error: "", fromCache: false };

export default function useKitchenOrders(restaurantId, history = false) {
  const { user } = useAuth();
  const uid = user?.uid;
  const scope = JSON.stringify(["kitchen-tickets", db.app.options.projectId, restaurantId, uid, history]);
  const [state, setState] = useState(initial);

  useEffect(() => {
    if (!restaurantId || !uid) return;
    let active = true;
    let confirmed = false;
    const publish = (orders, fromCache, error = "") =>
      setState({ scope, orders, fromCache, error, loading: false });

    localDB.settings.get(scope).then((cached) => {
      if (active && !confirmed) publish(cached?.orders ?? [], true);
    }).catch(() => {
      if (active && !confirmed) publish([], true);
    });

    const ordersRef = collection(db, "restaurants", restaurantId, "kitchenTickets");
    const statusQuery = query(ordersRef, where("status", "in", history ? historyStatuses : activeStatuses));
    const ordersQuery = history ? query(statusQuery, orderBy("readyAt", "desc"), limit(50)) : statusQuery;
    let unsubscribe;

    function subscribe(ordersQuery, usingFallback = false) {
      return onSnapshot(ordersQuery, { includeMetadataChanges: true }, (snapshot) => {
        if (!active) return;
        if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
          setState((previous) => previous.scope === scope && !previous.fromCache
            ? { ...previous, fromCache: true } : previous);
          return;
        }

        confirmed = true;
        const orders = snapshot.docs.map((entry) => {
          const { createdAt, preparingAt, readyAt, updatedAt, ...data } = entry.data();
          return {
            ...data,
            id: entry.id,
            createdAt: toMilliseconds(createdAt),
            preparingAt: toMilliseconds(preparingAt),
            readyAt: toMilliseconds(readyAt),
            updatedAt: toMilliseconds(updatedAt),
          };
        });
        if (!history) orders.sort((a, b) => (a.createdAt ?? 0) - (b.createdAt ?? 0));
        if (usingFallback) {
          orders.sort((a, b) => (b.readyAt ?? b.createdAt ?? 0) - (a.readyAt ?? a.createdAt ?? 0));
          orders.length = Math.min(orders.length, 50);
        }

        publish(orders, false);
        localDB.settings.put({ key: scope, orders })
          .catch((err) => console.error("Kitchen order cache write failed:", err));
      }, (error) => {
        if (!active) return;
        console.error("Kitchen order listener failed:", error.code, error.message);
        if (history && !usingFallback && error.code === "failed-precondition" && /index/i.test(error.message)) {
          unsubscribe = subscribe(statusQuery, true);
          return;
        }
        confirmed = true;
        if (error.code === "permission-denied" || error.code === "unauthenticated") {
          publish([], true, "You do not have permission to see these kitchen orders.");
          localDB.settings.delete(scope).catch((err) => console.error("Kitchen order cache cleanup failed:", err));
        } else {
          setState((previous) => ({
            ...(previous.scope === scope ? previous : initial),
            scope,
            fromCache: true,
            loading: false,
            error: "Unable to load kitchen orders from Firestore.",
          }));
        }
      });
    }

    unsubscribe = subscribe(ordersQuery);

    return () => {
      active = false;
      unsubscribe();
    };
  }, [restaurantId, uid, scope, history]);

  if (!restaurantId || !uid) return { ...initial, loading: false };
  return state.scope === scope ? state : initial;
}
