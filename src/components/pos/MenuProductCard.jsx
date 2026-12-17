import { useState } from "react";
import { Plus, UtensilsCrossed } from "lucide-react";
import { formatCurrency } from "../../utils/currency";

export default function MenuProductCard({ product, quantity, disabled, onSelect }) {
  const { name, imageUrl, variants } = product;
  const staffName = product.staffName?.trim();
  const displayStaffName = staffName && staffName !== name;
  const [failedImage, setFailedImage] = useState(null);
  const fromPrice = Math.min(...variants.map(({ price }) => price));
  const price = `${variants.some((variant) => variant.price !== fromPrice) ? "From " : ""}${formatCurrency(fromPrice)}`;
  const label = `${name}${displayStaffName ? `, ${staffName}` : ""}, ${price}${quantity > 0 ? `, ${quantity} in draft` : ""}${disabled ? ", selection unavailable" : ""}`;

  return (
    <button type="button" className="pw-product" data-selected={quantity > 0}
      disabled={disabled} aria-label={label} onClick={() => onSelect(product.id)}>
      <span className="pw-product-image">
        {imageUrl && failedImage !== imageUrl ? (
          <img src={imageUrl} alt="" loading="lazy" onError={() => setFailedImage(imageUrl)} />
        ) : <UtensilsCrossed size={29} aria-hidden="true" />}
        {quantity > 0 && <span className="pw-product-quantity" aria-hidden="true">{quantity}</span>}
      </span>
      <span className="pw-product-content">
        <strong>{name}</strong>
        {displayStaffName && <span className="pw-product-staff-name">{staffName}</span>}
        <span className="pw-product-price">
          <span>{price}</span>
          <Plus size={17} aria-hidden="true" />
        </span>
      </span>
    </button>
  );
}
