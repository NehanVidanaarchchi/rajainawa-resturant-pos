import { httpsCallable } from "firebase/functions";

import {
  functions,
} from "../config/firebase";
import { localDB } from "../database/localDB";

function adjustmentKey(scope, ingredientId) {
  return JSON.stringify(["stock-adjustment", scope.projectId, scope.restaurantId, scope.userId, ingredientId]);
}

export async function readPendingAdjustment(scope, ingredientId) {
  return (await localDB.settings.get(adjustmentKey(scope, ingredientId)))?.payload;
}

export function stageStockAdjustment(scope, input) {
  const key = adjustmentKey(scope, input.ingredientId);
  return localDB.transaction("rw", localDB.settings, async () => {
    const { payload: existing } = (await localDB.settings.get(key)) ?? {};
    if (existing) {
      const { requestId: _id, ...snapshot } = existing;
      if (JSON.stringify(snapshot) !== JSON.stringify(input)) {
        throw new Error("An earlier adjustment is saved. Close and reopen this ingredient to retry it.");
      }
      return existing;
    }
    const requestId = Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    const payload = { ...input, requestId };
    await localDB.settings.put({ key, payload });
    return payload;
  });
}

export function clearStockAdjustment(scope, payload) {
  const key = adjustmentKey(scope, payload.ingredientId);
  return localDB.transaction("rw", localDB.settings, async () => {
    if ((await localDB.settings.get(key))?.payload.requestId === payload.requestId) {
      await localDB.settings.delete(key);
    }
  });
}

const saveIngredientFunction =
  httpsCallable(
    functions,
    "saveIngredient"
  );

const adjustStockFunction =
  httpsCallable(
    functions,
    "adjustInventoryStock"
  );

const saveRecipeFunction =
  httpsCallable(
    functions,
    "saveProductRecipe"
  );

export async function saveIngredient(data) {
  const result =
    await saveIngredientFunction(data);

  return result.data;
}

export async function adjustInventoryStock(data) {
  const result =
    await adjustStockFunction(data);

  return result.data;
}

export async function saveProductRecipe(
  productId,
  variants
) {
  const result =
    await saveRecipeFunction({
      productId,
      variants,
    });

  return result.data;
}

export function formatStock(quantity, unit) {
  const value = Number(quantity || 0);

  if (unit === "g" && value >= 1000) {
    return `${(value / 1000).toLocaleString(
      "en-LK",
      { maximumFractionDigits: 3 }
    )} kg`;
  }

  if (unit === "ml" && value >= 1000) {
    return `${(value / 1000).toLocaleString(
      "en-LK",
      { maximumFractionDigits: 3 }
    )} L`;
  }

  return `${value.toLocaleString("en-LK")} ${unit}`;
}
