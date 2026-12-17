import useConfirm from "../../hooks/useConfirm";
import {
  useState,
} from "react";

import {
  ChefHat,
  Plus,
  Trash2,
  Save,
} from "lucide-react";

import toast from "react-hot-toast";

import { useAuth } from "../../context/useAuth";

import useNetwork from "../../hooks/useNetwork";

import useRestaurantCollection from
  "../../hooks/useRestaurantCollection";

import {
  saveProductRecipe,
} from "../../services/inventoryService";

import "../../styles/management.css";
import "../../styles/inventory.css";

export default function Recipes() {
  const confirm = useConfirm();
  const { profile } = useAuth();

  const restaurantId =
    profile?.restaurantId;

  const isOnline = useNetwork();

  const productsResult =
    useRestaurantCollection(
      restaurantId,
      "products"
    );

  const inventoryResult =
    useRestaurantCollection(
      restaurantId,
      "inventory"
    );

  const recipesResult =
    useRestaurantCollection(
      restaurantId,
      "recipes"
    );

  const products = productsResult.data.filter(
    (item) => item.active !== false && item.archived !== true
  );

  const ingredients = inventoryResult.data.filter(
    (item) => item.active === true
  );

  const [productId, setProductId] =
    useState("");

  const [draft, setDraft] =
    useState(null);

  const [saving, setSaving] =
    useState(false);

  const dirty = draft !== null;

  const product = products.find(
    (item) => item.id === productId
  );

  const existing = recipesResult.data.find(
    (item) => item.id === productId
  );
  const recipe = draft ?? existing?.variants ?? {};
  const portions = (product?.variants ?? []).map((variant) => ({
    ...variant,
    id: variant.id ?? variant.name.toLowerCase(),
  }));

  const loading =
    productsResult.loading ||
    inventoryResult.loading ||
    recipesResult.loading;

  const error =
    productsResult.error ||
    inventoryResult.error ||
    recipesResult.error;

  async function changeProduct(id) {
    if (
      dirty &&
      !await confirm({ title: "Confirm action", message: "Discard unsaved recipe changes?" })
    ) return;

    setProductId(id);
    setDraft(null);
  }

  function setRecipe(update) {
    setDraft((previous) => update(previous ?? existing?.variants ?? {}));
  }

  function addIngredient(variantId) {
    setRecipe((previous) => ({
      ...previous,

      [variantId]: [
        ...(previous[variantId] || []),
        {
          ingredientId: "",
          quantity: "",
        },
      ],
    }));
  }

  function updateIngredient(
    variantId,
    index,
    changes
  ) {
    setRecipe((previous) => ({
      ...previous,

      [variantId]:
        previous[variantId].map(
          (item, position) =>
            position === index
              ? { ...item, ...changes }
              : item
        ),
    }));
  }

  function removeIngredient(
    variantId,
    index
  ) {
    setRecipe((previous) => ({
      ...previous,

      [variantId]:
        previous[variantId].filter(
          (_, position) =>
            position !== index
        ),
    }));
  }

  async function handleSave(event) {
    event.preventDefault();

    if (
      !product ||
      !isOnline ||
      saving ||
      loading || recipesResult.fromCache || inventoryResult.fromCache || productsResult.fromCache ||
      error
    ) return;

    const variants = {};

    for (const variant of portions) {
      variants[variant.id] = (
        recipe[variant.id] || []
      ).map((item) => ({
        ingredientId:
          item.ingredientId,

        quantity:
          Number(item.quantity),
      }));

      const used = new Set();

      for (const item of variants[variant.id]) {
        if (
          !item.ingredientId ||
          !Number.isSafeInteger(item.quantity) ||
          item.quantity <= 0 ||
          used.has(item.ingredientId)
        ) {
          return toast.error(
            `Invalid ${variant.name} recipe.`
          );
        }

        used.add(item.ingredientId);
      }
    }

    if (
      Object.values(variants)
        .some((items) => items.length === 0)
    ) {
      const confirmed = await confirm({ title: "Confirm action", message: "Some portions have no recipe. They will not deduct inventory. Continue?" });

      if (!confirmed) return;
    }

    try {
      setSaving(true);

      await saveProductRecipe(
        productId,
        variants
      );

      setDraft(null);

      toast.success("Product recipe saved.");

    } catch (err) {
      toast.error(err.message);

    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="management-page">

      <div className="page-heading">
        <div>
          <span className="page-eyebrow">
            FOOD RECIPES
          </span>

          <h1>Recipe management</h1>

          <p>
            Configure ingredient consumption
            for each food portion.
          </p>
        </div>
      </div>

      {error && (
        <div className="management-error">
          {error}
        </div>
      )}

      {!isOnline && (
        <div className="management-notice">
          Internet connection required
          to save recipes.
        </div>
      )}

      <article className="dashboard-panel">

        <label className="management-field">
          <span>Select food product</span>

          <select
            value={productId}
            disabled={loading || saving}
            onChange={(e) =>
              changeProduct(e.target.value)
            }
          >
            <option value="">
              Select product
            </option>

            {products.map((item) => (
              <option
                key={item.id}
                value={item.id}
              >
                {item.name}
              </option>
            ))}
          </select>
        </label>

      </article>

      {!product ? (
        <article className="dashboard-panel">
          <div className="module-empty">
            <ChefHat size={42} />

            <h3>
              {loading
                ? "Loading recipes..."
                : "Select a food product"}
            </h3>

            <p>
              Configure its ingredient quantities.
            </p>
          </div>
        </article>
      ) : (
        <form onSubmit={handleSave}>

          <div className="recipe-product-heading">

            {product.imageUrl && (
              <img
                src={product.imageUrl}
                alt={product.name}
              />
            )}

            <div>
              <h2>{product.name}</h2>
              <p>
                {portions.length}
                {" "}portion sizes
              </p>
            </div>

          </div>

          {portions.map((variant) => (
            <article
              key={variant.id}
              className="dashboard-panel"
            >

              <div className="panel-heading">

                <div>
                  <h2>{variant.name} portion</h2>

                  <p>
                    Ingredients required for one serving.
                  </p>
                </div>

                <button
                  type="button"
                  className="management-secondary"
                  disabled={
                    saving ||
                    ingredients.length === 0
                  }
                  onClick={() =>
                    addIngredient(variant.id)
                  }
                >
                  <Plus size={17} />
                  Add ingredient
                </button>

              </div>

              {(recipe[variant.id] || []).length === 0 && (
                <div className="management-notice">
                  No ingredients configured.
                  This portion is not inventory-tracked.
                </div>
              )}

              {(recipe[variant.id] || []).map(
                (item, index) => {
                  const ingredient =
                    ingredients.find(
                      (entry) =>
                        entry.id === item.ingredientId
                    );

                  return (
                    <div
                      key={index}
                      className="recipe-ingredient-row"
                    >

                      <label className="management-field">
                        <span>Ingredient</span>

                        <select
                          required
                          value={item.ingredientId}
                          disabled={saving}
                          onChange={(e) =>
                            updateIngredient(
                              variant.id,
                              index,
                              {
                                ingredientId:
                                  e.target.value,
                              }
                            )
                          }
                        >
                          <option value="">
                            Select ingredient
                          </option>

                          {ingredients.map((entry) => (
                            <option
                              key={entry.id}
                              value={entry.id}
                            >
                              {entry.name} ({entry.unit})
                            </option>
                          ))}
                        </select>
                      </label>

                      <label className="management-field">
                        <span>
                          Quantity ({ingredient?.unit || "unit"})
                        </span>

                        <input
                          required
                          type="number"
                          min="1"
                          step="1"
                          value={item.quantity}
                          disabled={saving}
                          onChange={(e) =>
                            updateIngredient(
                              variant.id,
                              index,
                              {
                                quantity:
                                  e.target.value,
                              }
                            )
                          }
                        />
                      </label>

                      <button
                        type="button"
                        className="inventory-icon-button danger"
                        disabled={saving}
                        aria-label="Remove ingredient"
                        onClick={() =>
                          removeIngredient(
                            variant.id,
                            index
                          )
                        }
                      >
                        <Trash2 size={18} />
                      </button>

                    </div>
                  );
                }
              )}

            </article>
          ))}

          <button
            type="submit"
            className="management-primary"
            disabled={
              !isOnline ||
              saving ||
              loading ||
              Boolean(error)
            }
          >
            <Save size={18} />

            {saving
              ? "Saving recipe..."
              : "Save product recipe"}
          </button>

        </form>
      )}

    </section>
  );
}
