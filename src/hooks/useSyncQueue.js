import { useLiveQuery } from "dexie-react-hooks";
import { db } from "../config/firebase";
import { useAuth } from "../context/useAuth";
import { localOrderRecords } from "../services/offlineOrderService";

export default function useSyncQueue({ restaurantWide = false } = {}) {
  const { user, profile } = useAuth();
  const projectId = db.app.options.projectId;
  const restaurantId = profile?.restaurantId;
  const userId = user?.uid;
  const scope = { projectId, restaurantId, userId };
  const result = useLiveQuery(async () => {
    if (!restaurantId || !userId) return { records: [] };
    try {
      const records = await localOrderRecords({ projectId, restaurantId })
        .filter((row) => restaurantWide || row.userId === userId).reverse().sortBy("createdAt");
      return { records, userId, restaurantId };
    } catch {
      return { records: [], userId, restaurantId, error: "The local synchronization queue is unavailable." };
    }
  }, [projectId, restaurantId, userId, restaurantWide]);
  const current = result?.userId === userId && result?.restaurantId === restaurantId ? result : undefined;
  return { scope, records: current?.records ?? [], loading: !current, error: current?.error };
}
