import { useState } from "react";

import {
  ReceiptText,
  ChefHat,
  CheckCircle2,
  LoaderCircle,
  Utensils,
} from "lucide-react";

import toast from "react-hot-toast";
import "../../styles/management.css";

import useActiveOrder from
  "../../hooks/useActiveOrder";

import {
  markTicketServed,
} from "../../services/activeOrderService";

import {
  formatCurrency,
} from "../../utils/currency";

import "../../styles/orders.css";

export default function ActiveOrder({
  restaurantId,
  orderId,
  isOnline,
}) {
  const orderState = useActiveOrder(restaurantId, orderId);
  return (
    <ActiveOrderDetails key={orderId} orderState={orderState} isOnline={isOnline} />
  );
}

export function ActiveOrderDetails({ orderState, isOnline, onCheckout, onPrintBill, onCancelOrder, checkoutBlocked = false }) {
  const {
    order,
    tickets,
    loading,
    error,
    fromCache,
  } = orderState;

  const [busy, setBusy] =
    useState(null);

  const paidTakeaway = order?.orderType === "takeaway" && order.paymentStatus === "paid";
  const readyForCheckout = order?.schemaVersion === 2 && order.paymentStatus === "unpaid" &&
    ((order.orderType === "takeaway" && order.requestFingerprint) || (order.status === "served" &&
    tickets.length > 0 && tickets.length === order.ticketCount &&
    tickets.every(({ status }) => status === "served")));

  async function handleServed(ticketId) {
    if (
      busy ||
      !isOnline ||
      fromCache
    ) return;

    try {
      setBusy(ticketId);

      await markTicketServed(ticketId);

      toast.success(
        "Food marked as served."
      );

    } catch (err) {
      toast.error(err.message);

    } finally {
      setBusy(null);
    }
  }

  if (loading) {
    return (
      <div className="dashboard-panel">
        <div className="module-empty">
          <LoaderCircle
            className="auth-spinner"
            size={30}
          />

          <p>Loading active order...</p>
        </div>
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="management-error" role="alert">
        {error || "Active order not found."}
      </div>
    );
  }

  return (
    <article className="dashboard-panel active-order">

      <div className="panel-heading">
        <div>
          <h2>{order.tableName}</h2>

          <p>
            {order.orderNumber} · {order.paymentStatus === "unpaid" ? "Unpaid bill" : order.paymentStatus}
          </p>
        </div>

        <ReceiptText size={24} />
      </div>

      {fromCache && (
        <div className="management-notice">
          Showing cached order information.
        </div>
      )}

      {order.schemaVersion !== 2 && (
        <div className="management-error">
          This order requires ticket migration.
        </div>
      )}

      {onCheckout && order.paymentStatus === "unpaid" && order.status !== "cancelled" && (
        <>
          <div className="active-order-billing-actions">
          {onPrintBill && (
            <button type="button" className="management-secondary" disabled={!isOnline || fromCache}
              onClick={() => onPrintBill(order.id)}>Preview unpaid bill</button>
          )}
          <button type="button" className="management-primary checkout-submit"
            disabled={!readyForCheckout || !isOnline || fromCache || Boolean(busy) || checkoutBlocked}
            onClick={() => onCheckout(order)}>
            <ReceiptText size={18} /> Proceed to checkout
          </button>
          {onCancelOrder && (
            <button type="button" className="management-danger"
              disabled={!isOnline || fromCache || Boolean(busy) || checkoutBlocked}
              onClick={() => onCancelOrder(order)}>Cancel order</button>
          )}
          </div>
          <p className="payment-help">
            {!readyForCheckout ? "Mark all kitchen tickets as served before checkout."
              : checkoutBlocked ? "Send or clear the additional-food draft before checkout."
              : (!isOnline || fromCache) ? "Connect to confirm payment." : ""}
          </p>
        </>
      )}

      <div className="active-order-tickets">

        {tickets.map((ticket) => (
          <section
            key={ticket.id}
            className="active-ticket"
          >

            <div className="active-ticket-header">

              <div className="active-ticket-title">
                <ChefHat size={19} />

                <strong>
                  Kitchen ticket #{ticket.ticketNumber}
                </strong>
              </div>

              <span
                className={`order-status ${ticket.status}`}
              >
                {ticket.status}
              </span>

            </div>

            {ticket.items?.map((item, index) => (
              <div
                className="active-order-line"
                key={index}
              >

                <div className="active-order-quantity">
                  {item.quantity}×
                </div>

                <div className="active-order-name">
                  <strong>
                    {item.productName}
                  </strong>

                  <span>
                    {item.variantName}
                  </span>
                </div>

                <strong>
                  {formatCurrency(
                    item.lineTotal
                  )}
                </strong>

              </div>
            ))}

            {ticket.status === "ready" && (order.paymentStatus === "unpaid" || paidTakeaway) &&
              !["completed", "cancelled"].includes(order.status) && (
              <button
                className="management-primary"
                disabled={
                  !isOnline ||
                  fromCache ||
                  Boolean(busy)
                }
                onClick={() =>
                  handleServed(ticket.id)
                }
              >
                {busy === ticket.id ? (
                  <LoaderCircle
                    className="auth-spinner"
                    size={18}
                  />
                ) : (
                  <Utensils size={18} />
                )}

                Mark as served
              </button>
            )}

            {ticket.status === "served" && (
              <div className="active-served">
                <CheckCircle2 size={17} />

                Food served
              </div>
            )}

          </section>
        ))}

      </div>

      <div className="active-bill-total">

        <div>
          <span>Current bill total</span>

          <p>
            {order.paymentStatus === "paid"
              ? "Paid"
              : "Payment outstanding"}
          </p>
        </div>

        <h2>
          {formatCurrency(order.paymentStatus === "paid" ? order.paidTotal ?? order.total : order.total)}
        </h2>

      </div>

    </article>
  );
}
