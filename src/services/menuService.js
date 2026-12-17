import { addDoc, collection, doc, getDocFromServer, serverTimestamp, updateDoc, writeBatch } from "firebase/firestore";
import { db } from "../config/firebase";

function menuCollection(restaurantId, name) {
  return collection(db, "restaurants", restaurantId, name);
}

function menuFields(data, kind) {
  const name = data.name.trim();
  const description = data.description?.trim() || "";
  if (!name || name.length > 100) throw new Error(`Enter a valid ${kind} name.`);
  if (description.length > 500) throw new Error("The description must be 500 characters or fewer.");
  return { name, description };
}

async function saveItem(ref, data, id) {
  if (id) {
    await updateDoc(doc(ref, id), { ...data, updatedAt: serverTimestamp() });
    return id;
  }

  const result = await addDoc(ref, {
    ...data,
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return result.id;
}

function updateItem(restaurantId, name, id, fields) {
  return updateDoc(doc(menuCollection(restaurantId, name), id), {
    ...fields,
    updatedAt: serverTimestamp(),
  });
}

export function saveCategory(restaurantId, data, id) {
  return saveItem(menuCollection(restaurantId, "categories"), {
    ...menuFields(data, "category"),
    active: data.active === true,
  }, id);
}

export function setCategoryStatus(restaurantId, id, active) {
  return updateItem(restaurantId, "categories", id, { active });
}

export function archiveCategory(restaurantId, id) {
  return updateItem(restaurantId, "categories", id, { active: false, archived: true });
}

export function restoreCategory(restaurantId, id) {
  return updateItem(restaurantId, "categories", id, { active: true, archived: false });
}

export const MAX_PRODUCT_VARIANTS = 8;

function productCostsRef(restaurantId, productId) {
  return doc(menuCollection(restaurantId, "productCosts"), productId);
}

export async function getProductCosts(restaurantId, productId) {
  const snapshot = await getDocFromServer(productCostsRef(restaurantId, productId));
  return new Map(snapshot.data()?.variants.map(({ id, costCents }) => [id, costCents / 100]) ?? []);
}

export function saveProduct(restaurantId, data, id) {
  const fields = menuFields(data, "product");
  const staffName = String(data.staffName ?? "").trim();
  const searchAliases = String(data.searchAliases ?? "").trim();
  if (staffName.length > 100 || searchAliases.length > 500) {
    throw new Error("Use up to 100 characters for the staff name and 500 for search keywords.");
  }
  if (!data.categoryId) throw new Error("Select a food category.");
  if (!data.variants.some(({ enabled }) => enabled)) throw new Error("Enable at least one portion size.");

  if (data.variants.length > MAX_PRODUCT_VARIANTS) {
    throw new Error(`Add no more than ${MAX_PRODUCT_VARIANTS} sizes per product.`);
  }
  const variantIds = new Set();
  const variants = data.variants.map((variant) => {
    const name = variant.name.trim();
    const { price, enabled } = variant;
    const variantId = variant.id ?? name.toLowerCase();
    if (!name || name.length > 60 || !/^[a-z0-9_-]{1,60}$/.test(variantId) || variantIds.has(variantId)) {
      throw new Error("Enter a valid name and identifier for each size.");
    }
    variantIds.add(variantId);
    const amount = Number(price);
    if ((enabled && String(price).trim() === "") || !Number.isFinite(amount) || amount < 0 || amount > 1000000) {
      throw new Error(`Enter a valid ${name} price.`);
    }
    const result = { id: variantId, name, price: Math.round(amount * 100) / 100, enabled };
    for (const field of ["morningPrice", "lunchPrice"]) {
      const raw = variant[field];
      if (raw == null || String(raw).trim() === "") continue;
      const scheduled = Number(raw);
      if (!Number.isFinite(scheduled) || scheduled < 0 || scheduled > 1000000) {
        throw new Error(`Enter a valid ${field === "morningPrice" ? "morning" : "lunch"} price for ${name}.`);
      }
      result[field] = Math.round(scheduled * 100) / 100;
    }
    return result;
  });

  const legacyNames = ["Normal", "Medium", "Large"];
  const legacySizes = variants.length === legacyNames.length &&
    variants.every(({ id, name, morningPrice, lunchPrice }, index) =>
      name === legacyNames[index] && id === name.toLowerCase() && morningPrice == null && lunchPrice == null);

  const product = {
    ...fields,
    ...(id || staffName ? { staffName } : {}),
    ...(id || searchAliases ? { searchAliases } : {}),
    categoryId: data.categoryId,
    imageUrl: data.imageUrl || "",
    variants: legacySizes ? variants.map(({ name, price, enabled }) => ({ name, price, enabled })) : variants,
    available: data.available === true,
    serviceChargeEligible: data.serviceChargeEligible === true,
  };
  const costs = data.variants.flatMap(({ id: variantId, name, costPrice }) => {
    if (costPrice == null || String(costPrice).trim() === "") return [];
    const cost = Number(costPrice);
    if (!Number.isFinite(cost) || cost < 0 || cost > 1000000) {
      throw new Error(`Enter a valid cost price for ${name}.`);
    }
    return [{ id: variantId ?? name.trim().toLowerCase(), costCents: Math.round(cost * 100) }];
  });

  if (!costs.length && !data.hasStoredCosts) {
    return saveItem(menuCollection(restaurantId, "products"), product, id);
  }

  const products = menuCollection(restaurantId, "products");
  const productRef = id ? doc(products, id) : doc(products);
  const timestamp = serverTimestamp();
  const batch = writeBatch(db);
  if (id) batch.update(productRef, { ...product, updatedAt: timestamp });
  else batch.set(productRef, { ...product, archived: false, createdAt: timestamp, updatedAt: timestamp });
  batch.set(productCostsRef(restaurantId, productRef.id), { variants: costs, updatedAt: timestamp });
  return batch.commit().then(() => productRef.id);
}

export function setProductServiceChargeEligibility(restaurantId, id, serviceChargeEligible) {
  return updateItem(restaurantId, "products", id, { serviceChargeEligible });
}

export function setProductAvailability(restaurantId, id, available) {
  return updateItem(restaurantId, "products", id, { available });
}

export function archiveProduct(restaurantId, id) {
  return updateItem(restaurantId, "products", id, { available: false, archived: true });
}

export function restoreProduct(restaurantId, id) {
  return updateItem(restaurantId, "products", id, { available: false, archived: false });
}
