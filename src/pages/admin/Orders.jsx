import useConfirm from "../../hooks/useConfirm";
import { useState } from "react";

import {
  ReceiptText,
  Search,
  Database,
  LoaderCircle,
  X,
} from "lucide-react";

import toast from "react-hot-toast";

import {
  useAuth,
} from "../../context/useAuth";

import useNetwork from
  "../../hooks/useNetwork";

import useRestaurantCollection from
  "../../hooks/useRestaurantCollection";

import ActiveOrder from
  "../../components/pos/ActiveOrder";

import {
  migrateOrderTickets,
} from "../../services/activeOrderService";

import {
  formatCurrency,
} from "../../utils/currency";

import ManagementDialog from "../../components/ManagementDialog";
import "../../styles/management.css";
import "../../styles/orders.css";

export default function Orders() {
  const confirm = useConfirm();
  const { profile } = useAuth();

  const restaurantId =
    profile.restaurantId;

  const isOnline = useNetwork();

  const {
    data: orders,
    loading,
    error,
    fromCache,
  } = useRestaurantCollection(
    restaurantId,
    "orders"
  );

  const [search, setSearch] =
    useState("");

  const [filter, setFilter] =
    useState("active");

  const [selected, setSelected] =
    useState(null);

  const [migrating, setMigrating] =
    useState(false);

  const activeOrders = orders.filter(
    (order) =>
      order.paymentStatus === "unpaid" &&
      !["cancelled", "completed"].includes(order.status)
  );

  const oldOrders = orders.filter(
    (order) =>
      order.schemaVersion !== 2
  );

  const outstanding =
    activeOrders.reduce(
      (sum, order) =>
        sum + Math.round(order.total * 100),
      0
    ) / 100;

  const filtered = orders
    .filter((order) => {
      const text =
        search.trim().toLowerCase();

      const matchesSearch =
        (order.orderNumber || "")
          .toLowerCase()
          .includes(text) ||
        (order.tableName || "")
          .toLowerCase()
          .includes(text);

      const matchesFilter =
        filter === "all" ||
        (
          filter === "active" &&
          order.paymentStatus === "unpaid" &&
          !["cancelled", "completed"].includes(order.status)
        ) ||
        order.status === filter;

      return (
        matchesSearch &&
        matchesFilter
      );
    });

  async function handleMigration() {
    if (
      !isOnline || fromCache ||
      migrating ||
      profile.isSuperAdmin !== true
    ) return;

    if (
      !await confirm({ title: "Confirm action", message: "Migrate existing orders to kitchen tickets?" })
    ) return;

    try {
      setMigrating(true);

      const result =
        await migrateOrderTickets();

      toast.success(
        `${result.migrated} orders migrated.`
      );

    } catch (err) {
      toast.error(err.message);

    } finally {
      setMigrating(false);
    }
  }

  return (
    <section className="management-page">

      <div className="page-heading">
        <div>
          <span className="page-eyebrow">
            ORDER MANAGEMENT
          </span>

          <h1>Restaurant orders</h1>

          <p>
            Monitor active customer bills
            and order history.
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
          Showing cached order information.
        </div>
      )}

      {profile.role === "admin" && profile.isSuperAdmin === true &&
        oldOrders.length > 0 && (
          <div className="dashboard-panel">
            <h3>Database upgrade required</h3>

            <p className="order-migration-text">
              {oldOrders.length} existing orders
              require kitchen ticket migration.
            </p>

            <button
              className="management-primary"
              disabled={
                migrating || !isOnline || fromCache
              }
              onClick={handleMigration}
            >
              <Database size={18} />

              {migrating
                ? "Migrating..."
                : "Migrate existing orders"}
            </button>
          </div>
        )}

      <div className="dashboard-stats table-stats">

        {[
          ["Total orders", orders.length],
          ["Active orders", activeOrders.length],
          [
            "Outstanding bills",
            formatCurrency(outstanding),
          ],
        ].map(([label, value]) => (
          <article
            className="dashboard-stat"
            key={label}
          >
            <div className="stat-top">
              {label}
            </div>

            <h2>
              {loading || error
                ? "—"
                : value}
            </h2>
          </article>
        ))}

      </div>

      <div className="management-toolbar">

        <div className="management-search">
          <Search size={19} />

          <input
            aria-label="Search restaurant orders"
            placeholder="Search order or table..."
            value={search}
            onChange={(e) =>
              setSearch(e.target.value)
            }
          />
        </div>

        <select
          className="management-select"
          aria-label="Filter by order status"
          value={filter}
          onChange={(e) =>
            setFilter(e.target.value)
          }
        >
          <option value="active">
            Active orders
          </option>

          <option value="all">
            All orders
          </option>

          <option value="pending">
            Pending
          </option>

          <option value="preparing">
            Preparing
          </option>

          <option value="ready">
            Ready
          </option>

          <option value="served">
            Served
          </option>

          <option value="completed">
            Completed
          </option>
        </select>

      </div>

      <article className="dashboard-panel">

        <div className="panel-heading">
          <div>
            <h2>Customer bills</h2>

            <p>
              {filtered.length} orders
            </p>
          </div>

          <ReceiptText size={23} />
        </div>

        {loading ? (
          <div className="module-empty">
            <LoaderCircle
              className="auth-spinner"
              size={32}
            />

            <p>Loading orders...</p>
          </div>
        ) : error ? null : filtered.length === 0 ? (
          <div className="module-empty">
            <ReceiptText size={40} />

            <h3>No orders found</h3>
          </div>
        ) : (
          <div className="management-table-scroll">

            <table className="management-table">

              <thead>
                <tr>
                  <th>Order</th>
                  <th>Table</th>
                  <th>Tickets</th>
                  <th>Total</th>
                  <th>Status</th>
                  <th>Payment</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {filtered.map((order) => (
                  <tr key={order.id}>

                    <td>
                      {order.orderNumber}
                    </td>

                    <td>{order.tableName}</td>

                    <td>
                      {order.ticketCount || 1}
                    </td>

                    <td>
                      {formatCurrency(
                        order.total
                      )}
                    </td>

                    <td>
                      <span
                        className={`order-status ${order.status}`}
                      >
                        {order.status}
                      </span>
                    </td>

                    <td>
                      {order.paymentStatus}
                    </td>

                    <td>
                      <button
                        className="management-secondary"
                        onClick={() =>
                          setSelected(order.id)
                        }
                      >
                        View order
                      </button>
                    </td>

                  </tr>
                ))}
              </tbody>

            </table>

          </div>
        )}

      </article>

      {selected && (
        <ManagementDialog label="Order details" className="order-details-modal" onClose={() => setSelected(null)}>

            <div className="management-modal-header">
              <h2>Order details</h2>

              <button
                className="modal-close"
                aria-label="Close"
                onClick={() =>
                  setSelected(null)
                }
              >
                <X size={21} />
              </button>
            </div>

            <div className="order-details-content">

              <ActiveOrder
                key={selected}
                restaurantId={restaurantId}
                orderId={selected}
                isOnline={isOnline}
              />

            </div>
        </ManagementDialog>
      )}

    </section>
  );
}
