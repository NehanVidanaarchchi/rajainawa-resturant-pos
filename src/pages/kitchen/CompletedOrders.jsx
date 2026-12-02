import { useState } from "react";
import {
  CheckCircle2,
  Search,
  LoaderCircle,
} from "lucide-react";

import useKitchenOrders from "../../hooks/useKitchenOrders";

import {
  useAuth,
} from "../../context/useAuth";

import {
  elapsedSeconds,
  formatElapsed,
  formatOrderTime,
} from "../../utils/timeUtils";

import "../../styles/management.css";
import "../../styles/kitchen.css";

export default function CompletedOrders() {
  const { profile } = useAuth();

  const { orders, loading, error, fromCache } = useKitchenOrders(profile?.restaurantId, true);
  const [search, setSearch] = useState("");

  const filteredOrders = orders.filter(
    (order) => {
      const text =
        search.trim().toLowerCase();

      return (
        (order.orderNumber || "")
          .toLowerCase()
          .includes(text) ||

        (order.tableName || "")
          .toLowerCase()
          .includes(text)
      );
    }
  );

  return (
    <section className="management-page">

      <div className="page-heading">

        <div>
          <span className="page-eyebrow">
            KITCHEN HISTORY
          </span>

          <h1>Completed kitchen orders</h1>

          <p>
            View the latest 50 prepared orders.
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
          Showing cached kitchen history.
        </div>
      )}

      <div className="management-toolbar">

        <div className="management-search">
          <Search size={19} />

          <input
            aria-label="Search completed kitchen orders"
            placeholder="Search order or table..."
            value={search}
            onChange={(event) =>
              setSearch(event.target.value)
            }
          />
        </div>

      </div>

      <article className="dashboard-panel">

        <div className="panel-heading">

          <div>
            <h2>Prepared orders</h2>

            <p>
              {filteredOrders.length}
              {" "}orders loaded
            </p>
          </div>

          <CheckCircle2 size={22} />

        </div>

        {loading ? (
          <div className="module-empty">
            <LoaderCircle
              size={34}
              className="auth-spinner"
            />

            <p>Loading order history...</p>
          </div>
        ) : error ? null : filteredOrders.length === 0 ? (
          <div className="module-empty">
            <CheckCircle2 size={40} />

            <h3>No prepared orders</h3>

            <p>
              Completed food preparation
              records will appear here.
            </p>
          </div>
        ) : (
          <div className="management-table-scroll">

            <table className="management-table">

              <thead>
                <tr>
                  <th>Order</th>
                  <th>Table</th>
                  <th>Items</th>
                  <th>Cooking time</th>
                  <th>Ready at</th>
                  <th>Staff</th>
                  <th>Status</th>
                </tr>
              </thead>

              <tbody>

                {filteredOrders.map(
                  (order) => (
                    <tr key={order.id}>

                      <td>
                        {order.orderNumber} · Ticket #{order.ticketNumber}
                      </td>

                      <td>
                        {order.tableName}
                      </td>

                      <td>
                        {order.items?.reduce(
                          (sum, item) =>
                            sum + item.quantity,
                          0
                        )}
                      </td>

                      <td>
                        {order.preparingAt &&
                        order.readyAt
                          ? formatElapsed(
                              elapsedSeconds(
                                order.preparingAt,
                                order.readyAt
                              )
                            )
                          : "—"}
                      </td>

                      <td>
                        {formatOrderTime(
                          order.readyAt
                        )}
                      </td>

                      <td>
                        {order.kitchenStaffName ||
                          "—"}
                      </td>

                      <td>
                        <span className="management-status available">
                          {order.status}
                        </span>
                      </td>

                    </tr>
                  )
                )}

              </tbody>

            </table>

          </div>
        )}

      </article>

    </section>
  );
}
