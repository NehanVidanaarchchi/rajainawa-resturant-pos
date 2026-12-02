import {
  ShoppingCart,
  Plus,
  Minus,
  Trash2,
  ChefHat,
  LoaderCircle,
} from "lucide-react";

import {
  formatCurrency,
  calculateCartTotal,
  toCents,
} from "../../utils/currency";

export default function OrderCart({
  items,
  tableName,
  heading,
  occupied,
  isOnline,
  canSubmit,
  locked,
  pending,
  submitting,
  onQuantity,
  onRemove,
  onClear,
  onSubmit,
}) {
  const total = calculateCartTotal(items);

  return (
    <aside className="pos-cart">

      <div className="pos-cart-header">
        <div>
          <h2>{heading || "Current order"}</h2>
          <p>{tableName}</p>
        </div>

        <ShoppingCart size={24} />
      </div>

      {occupied && (
        <div className="management-notice">
          This table is currently unavailable for a new order.
        </div>
      )}

      <div className="pos-cart-items">

        {items.length === 0 ? (
          <div className="module-empty">
            <ShoppingCart size={38} />

            <h3>No items added</h3>

            <p>
              Select a food item from the menu.
            </p>
          </div>
        ) : (
          items.map((item) => (
            <article
              key={item.key}
              className="pos-cart-item"
            >
              <div className="pos-cart-item-top">
                <div>
                  <h3>{item.productName}</h3>

                  <p>
                    {item.variantName}
                    {" · "}
                    {formatCurrency(item.unitPrice)}
                  </p>
                </div>

                <button
                  type="button"
                  className="pos-remove"
                  disabled={locked}
                  aria-label="Remove item"
                  onClick={() => onRemove(item.key)}
                >
                  <Trash2 size={17} />
                </button>
              </div>

              <div className="pos-cart-item-bottom">

                <div className="pos-quantity">
                  <button
                    type="button"
                    disabled={locked}
                    aria-label="Decrease quantity"
                    onClick={() =>
                      onQuantity(item.key, -1)
                    }
                  >
                    <Minus size={15} />
                  </button>

                  <span>{item.quantity}</span>

                  <button
                    type="button"
                    disabled={
                      locked ||
                      item.quantity >= 99
                    }
                    aria-label="Increase quantity"
                    onClick={() =>
                      onQuantity(item.key, 1)
                    }
                  >
                    <Plus size={15} />
                  </button>
                </div>

                <strong>
                  {formatCurrency(
                    (
                      toCents(item.unitPrice) *
                      item.quantity
                    ) / 100
                  )}
                </strong>

              </div>
            </article>
          ))
        )}

      </div>

      <div className="pos-cart-summary">

        <div className="pos-summary-row">
          <span>Total items</span>

          <strong>
            {items.reduce(
              (sum, item) =>
                sum + item.quantity,
              0
            )}
          </strong>
        </div>

        <div className="pos-summary-row">
          <span>Subtotal</span>

          <strong>
            {formatCurrency(total)}
          </strong>
        </div>

        <div className="pos-total-row">
          <span>Total</span>

          <strong>
            {formatCurrency(total)}
          </strong>
        </div>

        {!isOnline && (
          <p className="pos-offline-message">
            Connect to the internet to send this order.
          </p>
        )}

        <button
          type="button"
          className="management-primary pos-full-button"
          disabled={
            !isOnline || !items.length ||
            submitting ||
            !canSubmit
          }
          onClick={onSubmit}
        >
          {submitting ? (
            <LoaderCircle
              size={20}
              className="auth-spinner"
            />
          ) : (
            <ChefHat size={20} />
          )}

          {submitting
            ? "Submitting order..."
            : !isOnline ? "Internet connection required" : pending ? "Check or retry order" : "Place order"}
        </button>

        <button
          type="button"
          className="management-secondary pos-full-button"
          disabled={!items.length || locked}
          onClick={() => {
            if (window.confirm("Clear this order?")) {
              onClear();
            }
          }}
        >
          <Trash2 size={17} />
          Clear order
        </button>

      </div>
    </aside>
  );
}
