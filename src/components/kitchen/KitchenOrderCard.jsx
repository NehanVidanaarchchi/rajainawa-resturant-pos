import {
  Clock3,
  Flame,
  CheckCircle2,
  Armchair,
  ShoppingBag,
  LoaderCircle,
  Timer,
} from "lucide-react";

import {
  elapsedSeconds,
  formatElapsed,
  formatOrderTime,
} from "../../utils/timeUtils";

export default function KitchenOrderCard({
  order,
  now,
  isOnline,
  updating,
  onUpdate,
}) {
  const direct = Number.isInteger(order.items?.[0]?.variantIndex);
  const isPending =
    order.status === "pending";

  const isPreparing =
    order.status === "preparing";

  const isReady =
    order.status === "ready";

  const isTakeaway =
    order.orderType === "takeaway";

  let seconds = 0;

  if (isPending) {
    seconds = elapsedSeconds(
      order.createdAt,
      now
    );
  }

  if (isPreparing) {
    seconds = elapsedSeconds(
      order.preparingAt ||
      order.createdAt,
      now
    );
  }

  if (isReady) {
    seconds = elapsedSeconds(
      order.createdAt,
      order.readyAt ?? order.updatedAt ?? order.createdAt
    );
  }

  const delayed =
    !isReady &&
    elapsedSeconds(
      order.createdAt,
      now
    ) >= 15 * 60;

  const totalItems =
    order.items?.reduce(
      (sum, item) =>
        sum + item.quantity,
      0
    ) || 0;

  return (
    <article
      className={`kds-order-card ${
        order.status
      } ${delayed ? "delayed" : ""}`}
    >

      <div className="kds-ticket-header">

        <div className="kds-ticket-table">

          <div className="kds-table-icon">
            {isTakeaway ? (
              <ShoppingBag size={21} />
            ) : (
              <Armchair size={21} />
            )}
          </div>

          <div>
            <h3>{order.tableName}</h3>

            <p>{order.orderNumber} · Ticket #{order.ticketNumber}</p>
          </div>

        </div>

        <span className="kds-order-type">
          {isTakeaway
            ? "Takeaway"
            : "Dine in"}
        </span>

      </div>

      <div className="kds-ticket-meta">

        <span>
          <Clock3 size={14} />

          {formatOrderTime(
            order.createdAt
          )}
        </span>

        <span>
          {totalItems} items
        </span>

      </div>

      <div
        className={`kds-timer ${
          delayed ? "warning" : ""
        }`}
      >
        <div>
          <Timer size={19} />

          <span>
            {isPending
              ? "Waiting time"
              : isPreparing
              ? "Cooking time"
              : "Total elapsed"}
          </span>
        </div>

        <strong>
          {formatElapsed(seconds)}
        </strong>
      </div>

      {delayed && (
        <div className="kds-delay-label">
          Order waiting over 15 minutes
        </div>
      )}

      <details>
        <summary>Open ticket</summary>
      <div className="kds-ticket-items">

        {order.items?.map(
          (item, index) => (
            <div
              className="kds-ticket-item"
              key={
                `${item.productId}-${item.variantId}-${index}`
              }
            >

              <div className="kds-item-quantity">
                {item.quantity}×
              </div>

              <div className="kds-item-description">

                <h4>
                  {item.productName}
                </h4>

                <span>
                  {item.variantName}
                </span>

                {item.notes && (
                  <p className="kds-item-note">
                    {item.notes}
                  </p>
                )}

              </div>

            </div>
          )
        )}

      </div>

      <div className="kds-ticket-footer">

        <span className="kds-cashier-name">
          Cashier: {order.cashierName || "—"}
        </span>

        {direct && (
          <button type="button" className="kds-action pending" disabled={!isOnline || updating}
            onClick={() => onUpdate(order.id, "served")}>
            {updating ? "Completing…" : "Ready to Serve"}
          </button>
        )}
        {!direct && isPending && (
          <button
            type="button"
            className="kds-action pending"
            disabled={!isOnline || updating}
            onClick={() =>
              onUpdate(
                order.id,
                "preparing"
              )
            }
          >
            {updating ? (
              <LoaderCircle
                className="auth-spinner"
                size={19}
              />
            ) : (
              <Flame size={19} />
            )}

            Start preparing
          </button>
        )}

        {!direct && isPreparing && (
          <button
            type="button"
            className="kds-action preparing"
            disabled={!isOnline || updating}
            onClick={() =>
              onUpdate(
                order.id,
                "ready"
              )
            }
          >
            {updating ? (
              <LoaderCircle
                className="auth-spinner"
                size={19}
              />
            ) : (
              <CheckCircle2 size={19} />
            )}

            Mark as ready
          </button>
        )}

        {!direct && isReady && (
          <div className="kds-ready-label">
            <CheckCircle2 size={19} />
            Ready to serve
          </div>
        )}

      </div>

    </details>
    </article>
  );
}
