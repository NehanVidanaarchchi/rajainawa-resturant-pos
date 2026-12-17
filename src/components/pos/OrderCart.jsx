import { useState } from "react";
import ManagementDialog from "../ManagementDialog";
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
  additional,
  existingTotal,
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
  skipKitchen,
  onSkipKitchen,
}) {
  const [confirmClear, setConfirmClear] = useState(false);
  const total = calculateCartTotal(items);
  const showCombined = additional && items.length > 0 && !occupied && !pending && !submitting &&
    Number.isFinite(existingTotal);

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
          This table or bill cannot accept items right now.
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
                  <small className="pos-service-eligibility">
                    {item.serviceChargeEligible ? "Service charge eligible" : "Service charge exempt"}
                  </small>
                </div>

                <button
                  type="button"
                  className="pos-remove"
                  disabled={locked}
                  aria-label={`Remove ${item.productName}, ${item.variantName}`}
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
                    aria-label={`Decrease quantity of ${item.productName}, ${item.variantName}`}
                    onClick={() =>
                      onQuantity(item.key, -1)
                    }
                  >
                    <Minus size={20} aria-hidden="true" />
                  </button>

                  <span>{item.quantity}</span>

                  <button
                    type="button"
                    disabled={
                      locked ||
                      item.quantity >= 99
                    }
                    aria-label={`Increase quantity of ${item.productName}, ${item.variantName}`}
                    onClick={() =>
                      onQuantity(item.key, 1)
                    }
                  >
                    <Plus size={20} aria-hidden="true" />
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

        {showCombined && (
          <div className="pos-summary-row">
            <span>Existing bill</span>
            <strong>{formatCurrency(existingTotal)}</strong>
          </div>
        )}

        <div className="pos-total-row">
          <span>{showCombined ? "Combined total" : additional ? "New items total" : "Total"}</span>

          <strong>
            {formatCurrency(showCombined ? (toCents(existingTotal) + toCents(total)) / 100 : total)}
          </strong>
        </div>

        {!isOnline && (
          <p className="pos-offline-message">
            Connect to the internet to send this order.
          </p>
        )}

        <label className="management-check">
          <input type="checkbox" checked={skipKitchen} disabled={locked}
            onChange={(event) => onSkipKitchen(event.target.checked)} />
          Do not send to kitchen
        </label>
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
            : !isOnline ? "Internet connection required" : pending ? "Check or retry order"
              : skipKitchen ? "Save as served" : additional ? "Add to bill" : "Place order"}
        </button>

        <button
          type="button"
          className="management-secondary pos-full-button"
          disabled={!items.length || locked}
          onClick={() => setConfirmClear(true)}
        >
          <Trash2 size={17} />
          Clear order
        </button>

      </div>
      {confirmClear && (
        <ManagementDialog label="Clear draft" onClose={() => setConfirmClear(false)}>
          <header className="management-modal-header"><h2>Clear draft?</h2></header>
          <div className="management-modal-body">
            <p>Remove the unsent items for {tableName}?</p>
          </div>
          <footer className="management-modal-footer">
            <button type="button" className="management-secondary" autoFocus onClick={() => setConfirmClear(false)}>Cancel</button>
            <button type="button" className="management-primary" disabled={locked || !items.length} onClick={() => {
              setConfirmClear(false);
              onClear();
            }}>Clear draft</button>
          </footer>
        </ManagementDialog>
      )}
    </aside>
  );
}
