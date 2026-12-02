import { useState } from "react";

import {
  X,
  Plus,
  Minus,
  UtensilsCrossed,
} from "lucide-react";

import {
  formatCurrency,
  toCents,
} from "../../utils/currency";
import ManagementDialog from "../ManagementDialog";

export default function ProductModal({
  product,
  onClose,
  onAdd,
  busy,
}) {
  const [variantId, setVariantId] =
    useState(product.variants?.[0]?.id || "");

  const [quantity, setQuantity] =
    useState(1);

  const variant = product.variants?.find(
    (item) => item.id === variantId
  );

  const total = variant
    ? (toCents(variant.price) * quantity) / 100
    : 0;

  function handleAdd() {
    if (!variant) return;

    onAdd(product, variant, quantity);
  }

  return (
    <ManagementDialog label={product.name} className="pos-product-modal" busy={busy} onClose={onClose}>
        <div className="management-modal-header">
          <div>
            <h2 id="pos-product-title">
              {product.name}
            </h2>

            <p>Select portion and quantity</p>
          </div>

          <button
            type="button"
            className="modal-close"
            disabled={busy}
            onClick={onClose}
            aria-label="Close"
          >
            <X size={21} />
          </button>
        </div>

        <div className="pos-modal-content">

          <div className="pos-modal-image">
            {product.imageUrl ? (
              <img
                src={product.imageUrl}
                alt={product.name}
              />
            ) : (
              <UtensilsCrossed size={45} />
            )}
          </div>

          {product.description && (
            <p className="pos-description">
              {product.description}
            </p>
          )}

          <h3>Select portion size</h3>

          <div className="pos-variants">
            {product.variants?.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-pressed={variantId === item.id}
                disabled={busy}
                className={`pos-variant ${
                  variantId === item.id
                    ? "selected"
                    : ""
                }`}
                onClick={() =>
                  setVariantId(item.id)
                }
              >
                <span>{item.name}</span>

                <strong>
                  {formatCurrency(item.price)}
                </strong>
              </button>
            ))}
          </div>

          <div className="pos-quantity-row">
            <strong>Quantity</strong>

            <div className="pos-quantity">
              <button
                type="button"
                disabled={quantity <= 1}
                aria-label="Decrease quantity"
                onClick={() =>
                  setQuantity((value) =>
                    Math.max(1, value - 1)
                  )
                }
              >
                <Minus size={18} />
              </button>

              <span>{quantity}</span>

              <button
                type="button"
                disabled={quantity >= 99}
                aria-label="Increase quantity"
                onClick={() =>
                  setQuantity((value) =>
                    Math.min(99, value + 1)
                  )
                }
              >
                <Plus size={18} />
              </button>
            </div>
          </div>

          <button
            type="button"
            className="management-primary pos-full-button"
            disabled={!variant || busy}
            onClick={handleAdd}
          >
            <Plus size={19} />

            Add to order — {formatCurrency(total)}
          </button>

        </div>
    </ManagementDialog>
  );
}
