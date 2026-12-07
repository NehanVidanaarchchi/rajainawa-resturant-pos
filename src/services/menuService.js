import { addDoc, collection, doc, serverTimestamp, updateDoc } from "firebase/firestore";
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

export function saveProduct(restaurantId, data, id) {
  const fields = menuFields(data, "product");
  if (!data.categoryId) throw new Error("Select a food category.");
  if (!data.variants.some(({ enabled }) => enabled)) throw new Error("Enable at least one portion size.");

  const variants = data.variants.map(({ name, price, enabled }) => {
    if (!enabled) return { name, price: 0, enabled: false };
    const amount = Number(price);
    if (String(price).trim() === "" || !Number.isFinite(amount) || amount < 0 || amount > 1000000) {
      throw new Error(`Enter a valid ${name} price.`);
    }
    return { name, price: Math.round(amount * 100) / 100, enabled: true };
  });

  return saveItem(menuCollection(restaurantId, "products"), {
    ...fields,
    categoryId: data.categoryId,
    imageUrl: data.imageUrl || "",
    variants,
    available: data.available === true,
    serviceChargeEligible: data.serviceChargeEligible === true,
  }, id);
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
