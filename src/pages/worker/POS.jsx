import { useRef, useState } from "react";
import { ArrowLeft, Search, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import toast from "react-hot-toast";
import DiningTables from "../../components/common/DiningTables";
import ProductModal from "../../components/pos/ProductModal";
import OrderCart from "../../components/pos/OrderCart";
import CheckoutModal from "../../components/pos/CheckoutModal";
import ReceiptModal from "../../components/pos/ReceiptModal";
import ManagementDialog from "../../components/ManagementDialog";
import { ActiveOrderDetails } from "../../components/pos/ActiveOrder";
import { useAuth } from "../../context/useAuth";
import { db } from "../../config/firebase";
import useNetwork from "../../hooks/useNetwork";
import useActiveOrder from "../../hooks/useActiveOrder";
import usePOSCart from "../../hooks/usePOSCart";
import useRestaurantCollection from "../../hooks/useRestaurantCollection";
import useTables from "../../hooks/useTables";
import { submitDirectOrder } from "../../services/orderService";
import { MAX_LINES } from "../../services/directOrderService";
import { calculateCartTotal, formatCurrency, toCents } from "../../utils/currency";
import "../../styles/management.css";
import "../../styles/pos.css";

const supportedSizes = ["normal", "medium", "large"];
const emptyDraft = { items: [] };

function orderableProducts(products, categoryIds) {
  return products.flatMap((product) => {
    if (product.available !== true || product.archived === true || product.active === false ||
        !categoryIds.has(product.categoryId)) return [];

    const variants = (product.variants ?? []).flatMap((variant) => {
      const id = variant.id ?? variant.name?.toLowerCase();
      return supportedSizes.includes(id) && variant.enabled !== false &&
        Number.isFinite(variant.price) && variant.price >= 0 && variant.price <= 1000000
        ? [{ ...variant, id }]
        : [];
    });

    return variants.length ? [{ ...product, variants }] : [];
  });
}

export default function POS() {
  const { profile, user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const takeaway = pathname.replace(/\/+$/, "") === "/pos/takeaway";

  return (
    <POSWorkspace
      key={JSON.stringify([profile.restaurantId, user.uid, takeaway])}
      restaurantId={profile.restaurantId}
      userId={user.uid}
      takeaway={takeaway}
      onLeaveTakeaway={() => navigate("/pos")}
    />
  );
}

function POSWorkspace({ restaurantId, userId, takeaway, onLeaveTakeaway }) {
  const online = useNetwork();
  const tableState = useTables(restaurantId);
  const products = useRestaurantCollection(restaurantId, "products");
  const categories = useRestaurantCollection(restaurantId, "categories");
  const takeawayOrders = useRestaurantCollection(takeaway ? restaurantId : null, "orders");
  const drafts = usePOSCart(db.app.options.projectId, restaurantId, userId);
  const [tableId, setTableId] = useState(null);
  const [takeawayOrderId, setTakeawayOrderId] = useState("");
  const [productId, setProductId] = useState(null);
  const [categoryId, setCategoryId] = useState("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [checkout, setCheckout] = useState(null);
  const [billId, setBillId] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const inFlight = useRef(false);

  const selectedId = takeaway ? "takeaway" : tableId;
  const table = tableState.tables.find(({ id }) => id === tableId);
  const tableName = takeaway ? "Takeaway" : table?.name ?? "Dining table";
  const activeOrderId = takeaway ? takeawayOrderId
    : table?.status === "occupied" ? table.activeOrderId : null;
  const orderState = useActiveOrder(restaurantId, activeOrderId);
  const unavailable = !takeaway && (table?.status !== "available" || Boolean(table.activeOrderId));
  const draft = drafts.carts[selectedId] ?? emptyDraft;
  const pending = Boolean(draft.pendingId);
  const locked = pending || busy || drafts.draftsLoading || Boolean(drafts.storageError);
  const overTicketLimit = draft.items.length > MAX_LINES;
  const activeCategories = categories.data.filter(({ active, archived }) => active && !archived);
  const categoryIds = new Set(activeCategories.map(({ id }) => id));
  const availableProducts = orderableProducts(products.data, categoryIds);
  const selectedProduct = availableProducts.find(({ id }) => id === productId);
  const filter = categoryIds.has(categoryId) ? categoryId : "all";
  const matching = availableProducts.filter((product) =>
    product.name.toLowerCase().includes(search.trim().toLowerCase()) &&
    (filter === "all" || filter === product.categoryId),
  );
  const menuError = products.error || categories.error;
  const cached = products.fromCache || categories.fromCache || (!takeaway && tableState.fromCache);
  const pricesByLine = new Map(availableProducts.flatMap((product) =>
    product.variants.map((variant) => [`${product.id}:${variant.id}`, variant.price]),
  ));
  const needsReview = !pending && draft.items.some((item) =>
    !pricesByLine.has(item.key) || toCents(pricesByLine.get(item.key)) !== toCents(item.unitPrice),
  );
  const waitingForTable = !takeaway && online && (tableState.loading || tableState.fromCache || Boolean(tableState.error));
  const canSubmit = online && Boolean(selectedId) && draft.items.length > 0 && !overTicketLimit &&
    !drafts.storageError && !drafts.draftsLoading &&
    (pending || (!unavailable && !needsReview && !waitingForTable && !menuError));
  const draftMatchesConfirmation = confirmation?.tableId === selectedId &&
    confirmation?.pendingId === draft.pendingId &&
    confirmation?.items === JSON.stringify(draft.items);
  const retryConfirmation = Boolean(confirmation?.pendingId);
  const checkoutBlocked = busy || waitingForTable || drafts.draftsLoading || Boolean(drafts.storageError) ||
    Object.values(drafts.carts).some((cart) => cart.pendingId || cart.items.length > 0);

  function back() {
    if (takeaway) onLeaveTakeaway();
    else {
      setTableId(null);
      setCategoryId("all");
      setSearch("");
      setProductId(null);
    }
  }

  async function saveDraft(operation) {
    try {
      await operation();
      return true;
    } catch (error) {
      toast.error(error.name === "Error" ? error.message : "Could not save the local draft.");
      return false;
    }
  }

  async function sendOrder() {
    if (!canSubmit || !draftMatchesConfirmation || inFlight.current) return;

    inFlight.current = true;
    setBusy(true);
    let prepared;
    let confirmed = false;
    try {
      prepared = await drafts.prepareSubmission(selectedId, draft.items);
      const result = await submitDirectOrder({
        restaurantId, userId, tableId: selectedId, items: prepared.items, requestId: prepared.pendingId,
      });
      confirmed = true;
      await drafts.finishSubmission(selectedId, prepared.pendingId, true);
      toast.success(`Order ${result.orderNumber} sent to the kitchen.`);
      back();
    } catch (error) {
      const declined = error.name !== "FirebaseError" || ["permission-denied", "invalid-argument", "failed-precondition"].includes(error.code);
      if (!confirmed && prepared && declined) {
        await drafts.finishSubmission(selectedId, prepared.pendingId, false).catch(() => {});
      }
      toast.error(confirmed ? "The order was sent. Retry the same draft to clear its local copy."
        : error.message || "Order confirmation unavailable. Retry the same draft.");
    } finally {
      inFlight.current = false;
      setBusy(false);
      setConfirmation(null);
    }
  }

  return (
    <section className="pos-page">
      <div className="page-heading">
        <div>
          <h1>{selectedId ? tableName : "Point of Sale"}</h1>
          <p>{selectedId ? "Choose food and portions for this order." : "Select a dining table or start a takeaway order."}</p>
        </div>
        {selectedId ? (
          <button className="management-secondary" type="button" onClick={back} disabled={busy}>
            <ArrowLeft size={18} /> Back to tables
          </button>
        ) : (
          <Link className="management-primary" to="/pos/takeaway"><ShoppingBag size={18} /> Takeaway</Link>
        )}
      </div>

      {drafts.storageError && <p className="management-error" role="alert">{drafts.storageError}</p>}
      {!online && <p className="management-notice">Offline. Connect to the internet to send orders.</p>}

      {!selectedId ? (
        <DiningTables tableState={tableState} onSelect={setTableId} drafts={drafts.carts} />
      ) : (
        <>
          {!takeaway && !table && !tableState.loading && (
            <p className="management-error" role="alert">This table is no longer enabled. Select another table to continue.</p>
          )}
          {takeaway && (
            <label className="management-field">
              <span>Open takeaway bill</span>
              <select value={takeawayOrderId} onChange={(event) => setTakeawayOrderId(event.target.value)}>
                <option value="">Select a bill</option>
                {takeawayOrders.data.filter((order) =>
                  order.orderType === "takeaway" && order.paymentStatus === "unpaid" && order.status !== "cancelled"
                ).map((order) => <option key={order.id} value={order.id}>{order.orderNumber}</option>)}
              </select>
              {takeawayOrders.error && <span role="alert">{takeawayOrders.error}</span>}
            </label>
          )}
          {activeOrderId && (
            <ActiveOrderDetails key={activeOrderId} orderState={orderState} isOnline={online}
              onCheckout={(order) => { if (!checkoutBlocked) setCheckout(order); }}
              onPrintBill={setBillId}
              checkoutBlocked={checkoutBlocked} />
          )}
          {waitingForTable && <p className="management-notice" role="status">Waiting for the server to confirm table availability.</p>}
          {pending && <p className="management-notice" role="status">Check or retry the previous submission before changing this draft.</p>}
          {cached && online && <p className="management-notice">Showing cached information. Availability and prices are checked when you send the order.</p>}
          {menuError && <p className="management-error" role="alert">{menuError}</p>}
          {overTicketLimit && <p className="management-notice">A new order can contain up to {MAX_LINES} different food selections.</p>}
          {needsReview && !menuError && (
            <p className="management-notice">
              A draft item is unavailable or its price has changed. Remove the affected item and add it again if it is available.
            </p>
          )}
          <div className="pos-workspace">
            <div className="pos-menu">
              <label className="pos-search">
                <Search size={20} />
                <input aria-label="Search food menu" placeholder="Search food menu…" value={search}
                  onChange={(event) => setSearch(event.target.value)} />
              </label>
              <div className="pos-categories" role="group" aria-label="Filter by category">
                {[{ id: "all", name: "All items" }, ...activeCategories].map((category) => (
                  <button key={category.id} type="button" className={filter === category.id ? "selected" : ""}
                    aria-pressed={filter === category.id} onClick={() => setCategoryId(category.id)}>
                    {category.name}
                  </button>
                ))}
              </div>
              {products.loading || categories.loading ? (
                <p className="module-empty" role="status">Loading food menu…</p>
              ) : matching.length === 0 ? (
                <p className="module-empty">No available products match this view.</p>
              ) : (
                <div className="pos-product-grid">
                  {matching.map((product) => (
                    <button type="button" className="pos-food-card" key={product.id}
                      disabled={unavailable || locked} onClick={() => setProductId(product.id)}>
                      <div className="pos-food-image">
                        {product.imageUrl ? <img src={product.imageUrl} alt="" loading="lazy" /> : <UtensilsCrossed size={32} />}
                      </div>
                      <div className="pos-food-content">
                        <h3>{product.name}</h3>
                        <span>From {formatCurrency(Math.min(...product.variants.map(({ price }) => price)))}</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
            <OrderCart
              items={draft.items}
              tableName={tableName}
              heading="Current order"
              occupied={unavailable && !pending}
              isOnline={online}
              canSubmit={canSubmit}
              locked={locked}
              pending={pending}
              submitting={busy}
              onQuantity={(key, delta) => saveDraft(() => drafts.setItems(selectedId, (items) =>
                items.map((item) => item.key === key
                  ? { ...item, quantity: Math.min(99, item.quantity + delta) }
                  : item).filter(({ quantity }) => quantity > 0),
              ))}
              onRemove={(key) => saveDraft(() => drafts.setItems(selectedId, (items) => items.filter((item) => item.key !== key)))}
              onClear={() => saveDraft(() => drafts.setItems(selectedId, () => []))}
              onSubmit={() => {
                if (canSubmit && !inFlight.current) {
                  setConfirmation({ tableId: selectedId, pendingId: draft.pendingId, items: JSON.stringify(draft.items) });
                }
              }}
            />
          </div>
        </>
      )}
      {selectedId && selectedProduct && !unavailable && !locked && (
        <ProductModal key={selectedProduct.id} product={selectedProduct} busy={adding}
          onClose={() => setProductId(null)}
          onAdd={async (product, variant, quantity) => {
            if (adding) return;
            setAdding(true);
            try {
              if (await saveDraft(() => drafts.addItem(selectedId, product, variant, quantity))) setProductId(null);
            } finally {
              setAdding(false);
            }
          }}
        />
      )}
      {confirmation && (
        <ManagementDialog label={retryConfirmation ? "Retry order" : "Send to kitchen"} busy={busy} onClose={() => setConfirmation(null)}>
          <header className="management-modal-header">
            <h2>{retryConfirmation ? "Retry order" : "Send to kitchen"}</h2>
          </header>
          <div className="management-modal-body">
            <p>{retryConfirmation ? "Check or retry this order using its original request ID?" : "Send this order to the kitchen?"}</p>
            {draftMatchesConfirmation && (
              <dl className="pos-confirmation-summary">
                <div><dt>Order for</dt><dd>{tableName}</dd></div>
                <div><dt>Total</dt><dd>{formatCurrency(calculateCartTotal(draft.items))}</dd></div>
              </dl>
            )}
            {!busy && (!canSubmit || !draftMatchesConfirmation) && (
              <p className="management-notice" role="status">
                {online ? "The order changed. Close this dialog and review your cart." : "Connect to the internet to send this order."}
              </p>
            )}
          </div>
          <footer className="management-modal-footer">
            <button type="button" className="management-secondary" autoFocus disabled={busy} onClick={() => setConfirmation(null)}>
              Cancel
            </button>
            <button type="button" className="management-primary" disabled={busy || !canSubmit || !draftMatchesConfirmation}
              onClick={sendOrder}>
              {busy ? "Sending…" : retryConfirmation ? "Check or retry" : "Send order"}
            </button>
          </footer>
        </ManagementDialog>
      )}
      {checkout && (
        <CheckoutModal order={checkout} isOnline={online && !checkoutBlocked} onClose={() => setCheckout(null)}
          onSuccess={back} />
      )}
      {billId && (
        <ReceiptModal restaurantId={restaurantId} orderId={billId} onClose={() => setBillId(null)} />
      )}
    </section>
  );
}
