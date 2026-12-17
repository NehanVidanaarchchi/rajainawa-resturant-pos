import { useLiveQuery } from "dexie-react-hooks";
import { localDB } from "../database/localDB";
import { draftKey } from "../services/offlineOrderService";
import { ORDER_BATCH_SIZE } from "../services/orderService";

const empty = { carts: {} };

export default function usePOSCart(projectId, restaurantId, userId) {
  const key = draftKey({ projectId, restaurantId, userId });
  const stored = useLiveQuery(async () => {
    try {
      return (await localDB.settings.get(key)) ?? empty;
    } catch {
      return { ...empty, storageError: "Local draft storage is unavailable." };
    }
  }, [key]);

  async function update(tableId, change) {
    return localDB.transaction("rw", localDB.settings, async () => {
      const carts = { ...(await localDB.settings.get(key))?.carts };
      const current = carts[tableId] ?? { items: [], pendingId: null };
      const next = change(current);

      if (next.items.length || next.pendingId) carts[tableId] = next;
      else delete carts[tableId];

      await localDB.settings.put({ key, carts });
      return next;
    });
  }

  function setItems(tableId, change) {
    return update(tableId, (cart) => cart.pendingId ? cart : { ...cart, items: change(cart.items) });
  }

  function addItem(tableId, product, variant, quantity) {
    const item = {
      key: `${product.id}:${variant.id}`,
      productId: product.id, productName: product.name,
      variantId: variant.id, variantName: variant.name,
      unitPrice: variant.price, quantity,
      serviceChargeEligible: product.serviceChargeEligible === true,
    };

    return setItems(tableId, (items) => {
      const existing = items.find((line) => line.key === item.key);
      if (existing) {
        return items.map((line) => line.key === item.key
          ? { ...item, quantity: Math.min(99, line.quantity + quantity) }
          : line);
      }
      if (items.length >= 100) throw new Error("An order can have up to 100 different portions.");
      return [...items, item];
    });
  }

  return {
    carts: stored?.carts ?? empty.carts,
    storageError: stored?.storageError,
    draftsLoading: !stored,
    addItem,
    setItems,
    prepareSubmission(tableId, expectedItems, targetOrderId, skipKitchen) {
      return update(tableId, (cart) => {
        if (JSON.stringify(cart.items) !== JSON.stringify(expectedItems)) {
          throw new Error("This draft changed in another window. Review it before sending.");
        }
        if (cart.pendingId) return cart;
        // The first ticket on a new bill must establish a positive total.
        const paidLine = targetOrderId ? -1 : cart.items.findIndex(({ unitPrice }) => unitPrice > 0);
        const items = paidLine > 0
          ? [cart.items[paidLine], ...cart.items.filter((_, index) => index !== paidLine)]
          : cart.items;
        return { ...cart, items, pendingId: crypto.randomUUID(), targetOrderId, batchSize: ORDER_BATCH_SIZE, skipKitchen };
      });
    },
    finishSubmission(tableId, pendingId, discardItems) {
      return update(tableId, (cart) => cart.pendingId !== pendingId ? cart
        : discardItems ? { items: [] } : { items: cart.items, pendingId: null });
    },
  };
}
