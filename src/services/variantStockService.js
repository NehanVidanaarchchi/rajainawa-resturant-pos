import { collection, doc, runTransaction, serverTimestamp } from "firebase/firestore";
import { db } from "../config/firebase";

export function variantStockId(productId, variantId) {
  return `${productId}:${variantId}`;
}

export async function prepareVariantSale(transaction, restaurant, ticketId, items, uid) {
  let sale;
  for (const item of items) {
    const stockId = variantStockId(item.productId, item.variantId);
    const stock = doc(restaurant, "variantStocks", stockId);
    const snapshot = await transaction.get(stock);
    if (!snapshot.exists()) continue;
    if (items.length !== 1) throw new Error("Send stock-tracked items one selection at a time.");
    const previous = snapshot.data().quantity;
    const quantity = previous - item.quantity;
    if (!Number.isSafeInteger(previous) || quantity < 0) {
      throw new Error(`Insufficient stock for ${item.productName} (${item.variantName}). Available: ${previous}.`);
    }
    const movement = doc(restaurant, "variantStockMovements", `sale_${ticketId}`);
    sale = {
      stock, movement,
      stockData: { productId: item.productId, variantId: item.variantId, quantity,
        movementId: movement.id, updatedAt: serverTimestamp() },
      movementData: { stockId, ticketId, type: "sale", productId: item.productId, variantId: item.variantId,
        productName: item.productName, variantName: item.variantName, variantIndex: item.variantIndex,
        previous, quantity, delta: -item.quantity, reason: "Order stock deduction", uid, createdAt: serverTimestamp() },
    };
  }
  return sale;
}

export function writeVariantSale(transaction, sale) {
  if (!sale) return;
  transaction.set(sale.stock, sale.stockData);
  transaction.set(sale.movement, sale.movementData);
}

export function adjustVariantStock({ restaurantId, product, variant, delta, reason, uid }) {
  if (!Number.isSafeInteger(delta) || !delta || !reason.trim() || reason.trim().length > 200) {
    throw new Error("Enter a nonzero whole-unit change and a reason of up to 200 characters.");
  }

  const restaurant = doc(db, "restaurants", restaurantId);
  const variantId = variant.id ?? variant.name.toLowerCase();
  const stockId = variantStockId(product.id, variantId);
  const stock = doc(restaurant, "variantStocks", stockId);
  const movements = collection(restaurant, "variantStockMovements");
  const movement = doc(movements);

  return runTransaction(db, async (transaction) => {
    const productSnapshot = await transaction.get(doc(restaurant, "products", product.id));
    const current = productSnapshot.data();
    const variantIndex = current?.variants?.findIndex((size) =>
      (size.id ?? size.name.toLowerCase()) === variantId,
    ) ?? -1;
    if (variantIndex < 0 || current.archived) throw new Error("This product size is no longer available.");
    const snapshot = await transaction.get(stock);
    const previous = snapshot.data()?.quantity ?? 0;
    const quantity = previous + delta;
    if (quantity < 0 || quantity > 100000000) throw new Error("The new balance must be between 0 and 100,000,000 units.");

    transaction.set(stock, {
      productId: product.id, variantId, quantity, movementId: movement.id, updatedAt: serverTimestamp(),
    });
    transaction.set(movement, {
      stockId, productId: product.id, variantId, variantIndex,
      productName: current.name, variantName: current.variants[variantIndex].name,
      previous, quantity, delta, reason: reason.trim(), uid, createdAt: serverTimestamp(),
    });
  });
}
