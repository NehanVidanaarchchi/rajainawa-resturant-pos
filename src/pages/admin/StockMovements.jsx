import VariantStockHistory from "../../components/admin/VariantStockHistory";
import { useState } from "react";

import {
  History,
  Search,
  LoaderCircle,
} from "lucide-react";

import {
  useAuth,
} from "../../context/useAuth";

import useRestaurantCollection from
  "../../hooks/useRestaurantCollection";

import {
  formatStock,
} from "../../services/inventoryService";

import "../../styles/management.css";
import "../../styles/inventory.css";
import { toMilliseconds } from "../../utils/timeUtils";

export default function StockMovements() {
  const { profile } = useAuth();

  const {
    data: movements,
    loading,
    error,
    fromCache,
  } = useRestaurantCollection(
    profile?.restaurantId,
    "stockMovements"
  );

  const [search, setSearch] =
    useState("");

  const [filter, setFilter] =
    useState("all");

  const filtered = movements
    .filter((item) => {
      const term = search.toLowerCase();

      const matchesSearch = [
        item.ingredientName,
        item.staffName,
        item.reference,
        item.reason,
      ].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(term)
      );

      return (
        matchesSearch &&
        (
          filter === "all" ||
          item.type === filter
        )
      );
    });

  return (
    <section className="management-page">
      <VariantStockHistory key={profile.restaurantId} restaurantId={profile.restaurantId} />

      <div className="page-heading">
        <div>
          <span className="page-eyebrow">
            INVENTORY HISTORY
          </span>

          <h1>Stock movements</h1>

          <p>
            Monitor inventory purchases,
            consumption and adjustments.
          </p>
        </div>
      </div>

      {error && (
        <div className="management-error">
          {error}
        </div>
      )}

      {fromCache && (
        <div className="management-notice">
          Showing cached movement history.
        </div>
      )}

      <div className="management-toolbar">

        <div className="management-search">
          <Search size={18} />

          <input
            placeholder="Search stock movements..."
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
          <option value="all">
            All movements
          </option>
          <option value="purchase">Purchases</option>
          <option value="sale">Food consumption</option>
          <option value="waste">Wastage</option>
          <option value="increase">Stock increase</option>
          <option value="decrease">Stock decrease</option>
        </select>

      </div>

      <article className="dashboard-panel">

        <div className="panel-heading">
          <div>
            <h2>Movement history</h2>
            <p>{filtered.length} records</p>
          </div>

          <History size={23} />
        </div>

        {loading ? (
          <div className="module-empty">
            <LoaderCircle
              className="auth-spinner"
              size={32}
            />

            <p>Loading movements...</p>
          </div>
        ) : error ? null :
          filtered.length === 0 ? (
            <div className="module-empty">
              <History size={40} />

              <h3>No stock movements</h3>

              <p>
                Inventory changes will appear here.
              </p>
            </div>
          ) : (
            <div className="management-table-wrapper">

              <table className="management-table inventory-table">

                <thead>
                  <tr>
                    <th>Ingredient</th>
                    <th>Type</th>
                    <th>Quantity</th>
                    <th>Previous stock</th>
                    <th>New stock</th>
                    <th>Staff</th>
                    <th>Reason</th>
                    <th>Date</th>
                  </tr>
                </thead>

                <tbody>
                  {filtered.map((item) => (
                    <tr key={item.id}>

                      <td>
                        {item.ingredientName}
                      </td>

                      <td>
                        <span className="movement-type">
                          {item.type}
                        </span>
                      </td>

                      <td>
                        <strong
                          className={
                            item.quantity > 0
                              ? "stock-positive"
                              : "stock-negative"
                          }
                        >
                          {item.quantity > 0
                            ? "+"
                            : "−"}

                          {formatStock(
                            Math.abs(item.quantity),
                            item.unit
                          )}
                        </strong>
                      </td>

                      <td>
                        {formatStock(
                          item.previousStock,
                          item.unit
                        )}
                      </td>

                      <td>
                        {formatStock(
                          item.newStock,
                          item.unit
                        )}
                      </td>

                      <td>
                        {item.staffName || "—"}
                      </td>

                      <td>
                        {item.reason || "—"}
                      </td>

                      <td>
                        {toMilliseconds(item.createdAt) === null ? "—" : new Date(toMilliseconds(item.createdAt))
                          .toLocaleString("en-GB", { timeZone: "Asia/Colombo" })}
                      </td>

                    </tr>
                  ))}
                </tbody>

              </table>

            </div>
          )}

      </article>

    </section>
  );
}
