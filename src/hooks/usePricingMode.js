import { useEffect, useMemo, useState } from "react";
import { doc, onSnapshot } from "firebase/firestore";
import { db } from "../config/firebase";
import { pricingRef, pricingState } from "../services/pricingService";

export default function usePricingMode(restaurantId) {
  const ref = useMemo(() => pricingRef(doc(db, "restaurants", restaurantId)), [restaurantId]);
  const [settings, setSettings] = useState(null);
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState("");

  useEffect(() => onSnapshot(ref, (snapshot) => {
    setSettings(snapshot.data());
    setError("");
  }, (failure) => setError(failure.message)), [ref]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  return { ...pricingState(now, settings), ref, loading: settings === null, error };
}
