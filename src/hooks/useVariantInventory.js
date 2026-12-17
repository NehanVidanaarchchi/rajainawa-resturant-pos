import { useEffect, useState } from "react";
import { collection, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { db } from "../config/firebase";

export default function useVariantInventory(restaurantId, history = false) {
  const [state, setState] = useState({ records: [], loading: true, error: "" });

  useEffect(() => {
    const ref = collection(db, "restaurants", restaurantId, history ? "variantStockMovements" : "variantStocks");
    const source = history ? query(ref, orderBy("createdAt", "desc"), limit(100)) : ref;

    return onSnapshot(source, (snapshot) => {
      setState({ records: snapshot.docs.map((entry) => ({ ...entry.data(), id: entry.id })), loading: false, error: "" });
    }, (error) => setState({ records: [], loading: false, error: error.message }));
  }, [restaurantId, history]);

  return state;
}
