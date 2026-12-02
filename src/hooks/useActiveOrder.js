import { useEffect, useState } from "react";
import { collection, doc, onSnapshot, query, where } from "firebase/firestore";
import { db } from "../config/firebase";
import { useAuth } from "../context/useAuth";
import { localDB } from "../database/localDB";

const initial = { order: null, tickets: [], orderReady: false, ticketsReady: false,
  orderCached: true, ticketsCached: true, error: "" };

export default function useActiveOrder(restaurantId, orderId) {
  const { user } = useAuth();
  const uid = user?.uid;
  const scope = JSON.stringify(["active-order", db.app.options.projectId, uid, restaurantId, orderId]);
  const [state, setState] = useState(initial);

  useEffect(() => {
    if (!uid || !restaurantId || !orderId) return;
    let alive = true;
    let orderConfirmed = false;
    let ticketsConfirmed = false;
    const options = { includeMetadataChanges: true };

    function publish(patch) {
      if (alive) setState((previous) => ({
        ...(previous.scope === scope ? previous : initial),
        ...patch,
        scope,
      }));
    }

    const orderPath = doc(db, "restaurants", restaurantId, "orders", orderId);
    const ticketsQuery = query(
      collection(db, "restaurants", restaurantId, "kitchenTickets"),
      where("orderId", "==", orderId),
    );

    const cache = (key, data) => localDB.settings.put({ key, data })
      .catch((error) => console.error("Active order cache failed:", error.name));
    const orderCacheKey = scope + ":bill";
    const ticketCacheKey = scope + ":tickets";
    localDB.settings.get(orderCacheKey).then((entry) => {
      if (!orderConfirmed && entry) publish({ order: entry.data, orderReady: true });
    }).catch(() => {});
    localDB.settings.get(ticketCacheKey).then((entry) => {
      if (!ticketsConfirmed && entry) publish({ tickets: entry.data, ticketsReady: true });
    }).catch(() => {});

    const stopOrder = onSnapshot(orderPath, options, (snapshot) => {
      if (snapshot.metadata.fromCache) {
        publish({ orderCached: true });
      } else {
        orderConfirmed = true;
        const order = snapshot.exists() ? { ...snapshot.data(), id: snapshot.id } : null;
        publish({
          order,
          orderReady: true,
          orderCached: false,
        });
        cache(orderCacheKey, order);
      }
    }, (error) => {
      orderConfirmed = true;
      publish({ order: null, orderReady: true, error: error.message });
      if (error.code === "permission-denied") localDB.settings.delete(orderCacheKey).catch(() => {});
    });

    const stopTickets = onSnapshot(ticketsQuery, options, (snapshot) => {
      if (snapshot.metadata.fromCache) {
        publish({ ticketsCached: true });
      } else {
        ticketsConfirmed = true;
        const tickets = snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id }))
          .sort((a, b) => a.ticketNumber - b.ticketNumber);
        publish({
          tickets,
          ticketsReady: true,
          ticketsCached: false,
        });
        cache(ticketCacheKey, tickets);
      }
    }, (error) => {
      ticketsConfirmed = true;
      publish({ tickets: [], ticketsReady: true, error: error.message });
      if (error.code === "permission-denied") localDB.settings.delete(ticketCacheKey).catch(() => {});
    });

    return () => {
      alive = false;
      stopOrder();
      stopTickets();
    };
  }, [uid, restaurantId, orderId, scope]);

  const result = state.scope === scope ? state : initial;
  return {
    order: result.order,
    tickets: result.tickets,
    loading: Boolean(orderId && !result.error && (!result.orderReady || !result.ticketsReady)),
    error: result.error,
    fromCache: result.orderCached || result.ticketsCached,
  };
}
