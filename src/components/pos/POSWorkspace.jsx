import { Armchair, ArrowLeft, ShoppingBag, Wifi, WifiOff } from "lucide-react";
import { useRef } from "react";
import { ShoppingCart } from "lucide-react";
import { Badge, EmptyState, IconButton, LoadingSpinner, SearchBar } from "../ui";
import CategorySidebar from "./CategorySidebar";
import MenuProductCard from "./MenuProductCard";
import "../../styles/pos-workspace.css";

export default function POSWorkspace({
  tableName, takeaway, activeOrder, online, busy, onBack, notices,
  products, categories, selectedCategory, onCategoryChange,
  search, onSearchChange, menuLoading, menuDisabled, onProductSelect,
  items, children,
}) {
  const orderPanel = useRef(null);
  const quantities = new Map();
  for (const item of items) {
    quantities.set(item.productId, (quantities.get(item.productId) ?? 0) + item.quantity);
  }

  const paid = activeOrder?.paymentStatus === "paid";
  const OrderIcon = takeaway ? ShoppingBag : Armchair;
  const ConnectionIcon = online ? Wifi : WifiOff;
  const draftQuantity = items.reduce((count, item) => count + item.quantity, 0);
  const categoryName = categories.find(({ id }) => id === selectedCategory)?.name ?? "All menu";

  return (
    <section className="pw-workspace" aria-label="Cashier workspace">
      <header className="pw-toolbar">
        <IconButton icon={ArrowLeft} onClick={onBack} disabled={busy}
          label={takeaway ? "Back to takeaway orders" : "Back to tables"} />
        <div className="pw-context">
          <OrderIcon size={21} aria-hidden="true" />
          <div>
            <h1>{tableName}</h1>
            <p>{activeOrder?.orderNumber ?? (takeaway ? "New takeaway order" : "Dine-in")}</p>
          </div>
        </div>
        {!paid && <SearchBar className="pw-search" value={search} onChange={onSearchChange} placeholder="Search in English, Sinhala or Singlish" />}
        <div className="pw-connection" role="status">
          <Badge variant={online ? "success" : "danger"} dot={false}>
            <ConnectionIcon size={15} aria-hidden="true" /> {online ? "Online" : "Offline"}
          </Badge>
        </div>
        {!paid && (
          <button type="button" className="pw-order-jump" onClick={() => orderPanel.current?.focus()}
            aria-label={`View order, ${draftQuantity} items in draft`}>
            <ShoppingCart size={18} aria-hidden="true" />
            <span>Order</span>
            <strong>{draftQuantity}</strong>
          </button>
        )}
      </header>
      {notices}
      <div className={paid ? "pw-body pw-paid" : "pw-body"}>
        {!paid && (
          <>
            <CategorySidebar categories={categories} selected={selectedCategory} onChange={onCategoryChange} />
            <section className="pw-menu" aria-label="Food menu">
              <div className="pw-menu-heading">
                <h2>{categoryName}</h2>
                <span role="status">{menuLoading ? "Loading menu" : `${products.length} ${products.length === 1 ? "item" : "items"}`}</span>
              </div>
              {menuLoading ? <LoadingSpinner message="Loading food menu…" />
                : products.length === 0 ? <EmptyState title="No matching products" description="Try another category or search term." />
                : (
                  <div className="pw-product-grid">
                    {products.map((product) => (
                      <MenuProductCard key={product.id} product={product} quantity={quantities.get(product.id) ?? 0}
                        disabled={menuDisabled} onSelect={onProductSelect} />
                    ))}
                  </div>
                )}
            </section>
          </>
        )}
        <section ref={orderPanel} tabIndex={-1} className="pw-order-panel" aria-label="Order details">{children}</section>
      </div>
    </section>
  );
}
