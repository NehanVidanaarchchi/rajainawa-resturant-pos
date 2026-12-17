import VariantInventory from "../../components/admin/VariantInventory";
import { useState, useRef } from "react";

import {
  Package,
  Plus,
  Search,
  Pencil,
  PackagePlus,
  AlertTriangle,
  PackageX,
  Wallet,
  X,
  LoaderCircle,
} from "lucide-react";

import toast from "react-hot-toast";

import { useAuth } from "../../context/useAuth";
import { db } from "../../config/firebase";
import { clearStockAdjustment, readPendingAdjustment, stageStockAdjustment } from "../../services/inventoryService";
import useNetwork from "../../hooks/useNetwork";

import useRestaurantCollection from
  "../../hooks/useRestaurantCollection";

import {
  saveIngredient,
  adjustInventoryStock,
  formatStock,
} from "../../services/inventoryService";

import {
  formatCurrency,
} from "../../utils/currency";

import ManagementDialog from "../../components/ManagementDialog";
import "../../styles/management.css";
import "../../styles/inventory.css";

const emptyIngredient = {
  name: "",
  supplier: "",
  unit: "g",
  minimumStock: "",
};

const emptyAdjustment = {
  type: "purchase",
  quantity: "",
  purchaseCost: "",
  reason: "",
};

export default function Inventory() {
  const { profile, user } = useAuth();
  const scope = { projectId: db.app.options.projectId, restaurantId: profile.restaurantId, userId: user.uid };

  const isOnline = useNetwork();

  const {
    data: ingredients,
    loading,
    error,
    fromCache,
  } = useRestaurantCollection(
    profile?.restaurantId,
    "inventory"
  );

  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");

  const [modal, setModal] = useState(null);
  const [selected, setSelected] = useState(null);

  const [form, setForm] =
    useState({ ...emptyIngredient });

  const [adjustment, setAdjustment] =
    useState({ ...emptyAdjustment });

  const [saving, setSaving] = useState(false);

  const [uncertain, setUncertain] =
    useState(false);

  const busy = useRef(false);

  const active = ingredients.filter(
    (item) => item.active === true
  );

  const lowStock = active.filter(
    (item) =>
      item.quantity > 0 &&
      item.quantity <= item.minimumStock
  );

  const outOfStock = active.filter(
    (item) => item.quantity === 0
  );

  const stockValue = active.reduce(
    (sum, item) =>
      sum +
      item.quantity * (item.unitCost || 0),
    0
  );

  const filtered = active.filter((item) => {
    const term = search.toLowerCase();

    const matchesSearch =
      item.name.toLowerCase().includes(term) ||
      (item.supplier || "")
        .toLowerCase()
        .includes(term);

    const matchesFilter =
      filter === "all" ||
      (
        filter === "low" &&
        item.quantity > 0 &&
        item.quantity <= item.minimumStock
      ) ||
      (
        filter === "out" &&
        item.quantity === 0
      );

    return matchesSearch && matchesFilter;
  });

  function openCreate() {
    setSelected(null);
    setForm({ ...emptyIngredient });
    setModal("ingredient");
  }

  function openEdit(item) {
    setSelected(item);

    setForm({
      name: item.name,
      supplier: item.supplier || "",
      unit: item.unit,
      minimumStock: item.minimumStock,
    });

    setModal("ingredient");
  }

  async function openAdjustment(item) {
    try {
      const saved = await readPendingAdjustment(scope, item.id);
      setSelected(item);
      setAdjustment(saved ?? { ...emptyAdjustment });
      setUncertain(Boolean(saved));
      setModal("adjustment");
    } catch {
      toast.error("Unable to open local stock adjustment storage.");
    }
  }

  function closeModal() {
    if (saving) return;

    setModal(null);
    setSelected(null);
  }

  async function handleSave(event) {
    event.preventDefault();

    if (!isOnline || fromCache || busy.current) return;

    busy.current = true;
    setSaving(true);

    let payload;
    try {
      if (modal === "ingredient") {
        await saveIngredient({
          ...form,

          minimumStock:
            Number(form.minimumStock),

          ingredientId:
            selected?.id || null,
        });

        toast.success("Ingredient saved.");

      } else {
        payload = await stageStockAdjustment(scope, {
          ingredientId: selected.id,
          expectedRestaurantId: scope.restaurantId,
          expectedUserId: scope.userId,

          type: adjustment.type,

          quantity:
            Number(adjustment.quantity),

          purchaseCost:
            adjustment.type === "purchase"
              ? Number(adjustment.purchaseCost)
              : 0,

          reason: adjustment.reason,
        });
        await adjustInventoryStock(payload);
        await clearStockAdjustment(scope, payload);

        toast.success("Stock updated.");
      }

      setUncertain(false);
      setModal(null);
      setSelected(null);

    } catch (err) {
      const rejected = [
        "functions/invalid-argument",
        "functions/permission-denied",
        "functions/failed-precondition",
        "functions/not-found",
        "functions/unauthenticated",
      ].includes(err.code);

      if (payload) {
        if (rejected && !uncertain) {
          await clearStockAdjustment(scope, payload).catch(() => {});
        }
        setUncertain(!rejected || uncertain);
      }

      toast.error(
        rejected || !payload
          ? err.message
          : "Result uncertain. Check stock history before creating another adjustment."
      );

    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const stats = [
    {
      label: "Stock items",
      value: active.length,
      icon: Package,
    },
    {
      label: "Low stock",
      value: lowStock.length,
      icon: AlertTriangle,
    },
    {
      label: "Out of stock",
      value: outOfStock.length,
      icon: PackageX,
    },
    {
      label: "Stock value",
      value: formatCurrency(stockValue),
      icon: Wallet,
    },
  ];

  return (
    <section className="management-page">
      <VariantInventory key={scope.restaurantId} restaurantId={scope.restaurantId} uid={user.uid} online={isOnline} />

      <div className="page-heading">
        <div>
          <span className="page-eyebrow">
            STOCK MANAGEMENT
          </span>

          <h1>Inventory</h1>

          <p>
            Manage ingredients, purchases
            and stock levels.
          </p>
        </div>

        <button
          className="management-primary"
          disabled={!isOnline}
          onClick={openCreate}
        >
          <Plus size={18} />
          Add ingredient
        </button>
      </div>

      {fromCache && (
        <div className="management-notice">
          Showing cached inventory.
          Stock quantities may not be current.
        </div>
      )}

      {error && (
        <div className="management-error">
          {error}
        </div>
      )}

      <div className="dashboard-stats">
        {stats.map((stat) => (
          <article
            className="dashboard-stat"
            key={stat.label}
          >
            <div className="stat-top">
              {stat.label}
              <stat.icon size={21} />
            </div>

            <h2 className="inventory-stat-value">
              {loading || error
                ? "—"
                : stat.value}
            </h2>
          </article>
        ))}
      </div>

      <div className="management-toolbar">
        <div className="management-search">
          <Search size={19} />

          <input
            placeholder="Search ingredient or supplier..."
            value={search}
            onChange={(e) =>
              setSearch(e.target.value)
            }
          />
        </div>

        <select
          value={filter}
          onChange={(e) =>
            setFilter(e.target.value)
          }
        >
          <option value="all">All stock</option>
          <option value="low">Low stock</option>
          <option value="out">Out of stock</option>
        </select>
      </div>

      <article className="dashboard-panel">

        <div className="panel-heading">
          <div>
            <h2>Ingredient inventory</h2>
            <p>{filtered.length} ingredients</p>
          </div>

          <Package size={22} />
        </div>

        {loading ? (
          <div className="module-empty">
            <LoaderCircle
              className="auth-spinner"
              size={32}
            />
            <p>Loading inventory...</p>
          </div>
        ) : error ? null :
          filtered.length === 0 ? (
            <div className="module-empty">
              <Package size={40} />
              <h3>No ingredients found</h3>
              <p>
                Add ingredients to manage stock.
              </p>
            </div>
          ) : (
            <div className="management-table-wrapper">

              <table className="management-table inventory-table">

                <thead>
                  <tr>
                    <th>Ingredient</th>
                    <th>Supplier</th>
                    <th>Available stock</th>
                    <th>Minimum stock</th>
                    <th>Stock value</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>

                <tbody>
                  {filtered.map((item) => {
                    const status =
                      item.quantity === 0
                        ? "out"
                        : item.quantity <= item.minimumStock
                        ? "low"
                        : "available";

                    return (
                      <tr key={item.id}>

                        <td>
                          <div className="inventory-name">
                            <Package size={20} />
                            <strong>{item.name}</strong>
                          </div>
                        </td>

                        <td>
                          {item.supplier || "—"}
                        </td>

                        <td>
                          {formatStock(
                            item.quantity,
                            item.unit
                          )}
                        </td>

                        <td>
                          {formatStock(
                            item.minimumStock,
                            item.unit
                          )}
                        </td>

                        <td>
                          {formatCurrency(
                            item.quantity *
                            (item.unitCost || 0)
                          )}
                        </td>

                        <td>
                          <span className={`inventory-status ${status}`}>
                            {status === "out"
                              ? "Out of stock"
                              : status === "low"
                              ? "Low stock"
                              : "In stock"}
                          </span>
                        </td>

                        <td>
                          <div className="management-actions">

                            <button
                              className="inventory-icon-button"
                              disabled={!isOnline}
                              aria-label="Edit ingredient"
                              onClick={() =>
                                openEdit(item)
                              }
                            >
                              <Pencil size={17} />
                            </button>

                            <button
                              className="management-secondary"
                              disabled={!isOnline}
                              onClick={() =>
                                openAdjustment(item)
                              }
                            >
                              <PackagePlus size={17} />
                              Adjust stock
                            </button>

                          </div>
                        </td>

                      </tr>
                    );
                  })}
                </tbody>

              </table>
            </div>
          )}

      </article>

      {modal && (
        <ManagementDialog label="Inventory editor" busy={saving} onClose={closeModal}>

            <div className="management-modal-header">

              <div>
                <h2>
                  {modal === "ingredient"
                    ? selected
                      ? "Edit ingredient"
                      : "Add ingredient"
                    : "Adjust inventory stock"}
                </h2>

                <p>
                  {selected?.name ||
                    "Create an inventory item"}
                </p>
              </div>

              <button
                className="inventory-icon-button"
                disabled={saving}
                onClick={closeModal}
                aria-label="Close"
              >
                <X size={21} />
              </button>

            </div>

            <form
              className="inventory-form"
              onSubmit={handleSave}
            >

              {modal === "ingredient" ? (
                <>
                  <label className="management-field">
                    <span>Ingredient name</span>

                    <input
                      required
                      maxLength={100}
                      placeholder="e.g. Chicken"
                      value={form.name}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          name: e.target.value,
                        })
                      }
                    />
                  </label>

                  <label className="management-field">
                    <span>Supplier name</span>

                    <input
                      maxLength={150}
                      value={form.supplier}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          supplier: e.target.value,
                        })
                      }
                    />
                  </label>

                  <label className="management-field">
                    <span>Measurement unit</span>

                    <select
                      disabled={Boolean(selected)}
                      value={form.unit}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          unit: e.target.value,
                        })
                      }
                    >
                      <option value="g">Grams (g)</option>
                      <option value="ml">Millilitres (ml)</option>
                      <option value="pcs">Pieces (pcs)</option>
                    </select>
                  </label>

                  <label className="management-field">
                    <span>
                      Minimum stock ({form.unit})
                    </span>

                    <input
                      required
                      type="number"
                      min="0"
                      step="1"
                      value={form.minimumStock}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          minimumStock: e.target.value,
                        })
                      }
                    />
                  </label>
                </>
              ) : (
                <>
                  <div className="inventory-current-stock">
                    <span>Current stock</span>

                    <h2>
                      {formatStock(
                        selected.quantity,
                        selected.unit
                      )}
                    </h2>
                  </div>

                  {uncertain && (
                    <div className="management-error">
                      Adjustment result uncertain.
                      Retry the same request.
                      Do not create another adjustment.
                    </div>
                  )}

                  <label className="management-field">
                    <span>Adjustment type</span>

                    <select
                      disabled={saving || uncertain}
                      value={adjustment.type}
                      onChange={(e) =>
                        setAdjustment({
                          ...adjustment,
                          type: e.target.value,
                        })
                      }
                    >
                      <option value="purchase">
                        Stock purchase
                      </option>

                      <option value="waste">
                        Wastage
                      </option>

                      <option value="increase">
                        Opening stock / correction
                      </option>

                      <option value="decrease">
                        Stock correction
                      </option>
                    </select>
                  </label>

                  <label className="management-field">
                    <span>
                      Quantity ({selected.unit})
                    </span>

                    <input
                      required
                      type="number"
                      min="1"
                      step="1"
                      disabled={saving || uncertain}
                      value={adjustment.quantity}
                      onChange={(e) =>
                        setAdjustment({
                          ...adjustment,
                          quantity: e.target.value,
                        })
                      }
                    />
                  </label>

                  {adjustment.type === "purchase" && (
                    <label className="management-field">
                      <span>
                        Total purchase cost (LKR)
                      </span>

                      <input
                        required
                        type="number"
                        min="0"
                        step="0.01"
                        disabled={saving || uncertain}
                        value={adjustment.purchaseCost}
                        onChange={(e) =>
                          setAdjustment({
                            ...adjustment,
                            purchaseCost: e.target.value,
                          })
                        }
                      />
                    </label>
                  )}

                  <label className="management-field">
                    <span>Reason / notes</span>

                    <textarea
                      rows={3}
                      required={
                        adjustment.type !== "purchase"
                      }
                      maxLength={300}
                      disabled={saving || uncertain}
                      value={adjustment.reason}
                      onChange={(e) =>
                        setAdjustment({
                          ...adjustment,
                          reason: e.target.value,
                        })
                      }
                    />
                  </label>
                </>
              )}

              <div className="management-modal-footer">

                <button
                  type="button"
                  className="management-secondary"
                  disabled={saving}
                  onClick={closeModal}
                >
                  Cancel
                </button>

                <button
                  type="submit"
                  className="management-primary"
                  disabled={saving || !isOnline || fromCache}
                >
                  {saving
                    ? "Saving..."
                    : uncertain
                    ? "Retry same adjustment"
                    : "Save changes"}
                </button>

              </div>

            </form>
        </ManagementDialog>
      )}

    </section>
  );
}
