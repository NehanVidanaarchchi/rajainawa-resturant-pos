import { useRef, useState } from "react";
import { ArrowLeft, Search, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import toast from "react-hot-toast";
import DiningTables from "../../components/common/DiningTables";
import ProductModal from "../../components/pos/ProductModal";
import OrderCart from "../../components/pos/OrderCart";
import CheckoutModal from "../../components/pos/CheckoutModal";
import ReceiptModal from "../../components/pos/ReceiptModal";
import TakeawayOrders from "../../components/pos/TakeawayOrders";
import ManagementDialog from "../../components/ManagementDialog";
import { ActiveOrderDetails } from "../../components/pos/ActiveOrder";
import { useAuth } from "../../context/useAuth";
import { db } from "../../config/firebase";
import useNetwork from "../../hooks/useNetwork";
import useActiveOrder from "../../hooks/useActiveOrder";
import usePOSCart from "../../hooks/usePOSCart";
import useRestaurantCollection from "../../hooks/useRestaurantCollection";
import useTables from "../../hooks/useTables";
import { appendDirectItems, submitDirectOrder } from "../../services/orderService";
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
  const takeawayOrders = useRestaurantCollection(takeaway ? restaurantId : null, "orders", { orderType: "takeaway" });
  const drafts = usePOSCart(db.app.options.projectId, restaurantId, userId);
  const [tableId, setTableId] = useState(null);
  const [takeawayOrderId, setTakeawayOrderId] = useState("");
  const [takeawayEditor, setTakeawayEditor] = useState(false);
  const [productId, setProductId] = useState(null);
  const [categoryId, setCategoryId] = useState("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [checkout, setCheckout] = useState(null);
  const [billId, setBillId] = useState(null);
  const [receiptId, setReceiptId] = useState(null);
  const [confirmation, setConfirmation] = useState(null);
  const inFlight = useRef(false);

  const selectedId = takeaway ? (takeawayEditor ? takeawayOrderId || "takeaway" : null) : tableId;
  const table = tableState.tables.find(({ id }) => id === tableId);
  const tableName = takeaway ? "Takeaway" : table?.name ?? "Dining table";
  const activeOrderId = takeaway ? (takeawayEditor ? takeawayOrderId : null)
    : table?.status === "occupied" ? table.activeOrderId : null;
  const orderState = useActiveOrder(restaurantId, activeOrderId);
  const activeOrder = orderState.order;
  const appendable = activeOrder?.requestFingerprint && activeOrder.paymentStatus === "unpaid" &&
    ["pending", "preparing", "ready", "served"].includes(activeOrder.status) &&
    activeOrder.ticketCount < 50 && !orderState.fromCache && !orderState.error;
  const unavailable = activeOrderId ? !appendable : !takeaway && table?.status !== "available";
  const draft = drafts.carts[selectedId] ?? emptyDraft;
  const pending = Boolean(draft.pendingId);
  const targetOrderId = pending ? draft.targetOrderId || null : activeOrderId || null;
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
    confirmation?.targetOrderId === targetOrderId &&
    confirmation?.items === JSON.stringify(draft.items);
  const retryConfirmation = Boolean(confirmation?.pendingId);
  const checkoutBlocked = busy || waitingForTable || drafts.draftsLoading || Boolean(drafts.storageError) ||
    (draft.pendingId || draft.items.length > 0);

  function back() {
    if (takeaway) {
      setTakeawayEditor(false);
      setTakeawayOrderId("");
    } else setTableId(null);
    setCategoryId("all");
    setSearch("");
    setProductId(null);
  }

  function openTakeaway(orderId = "") {
    setTakeawayOrderId(orderId);
    setTakeawayEditor(true);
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
      prepared = await drafts.prepareSubmission(selectedId, draft.items, targetOrderId);
      const input = { restaurantId, userId, items: prepared.items, requestId: prepared.pendingId };
      const result = prepared.targetOrderId
        ? await appendDirectItems({ ...input, orderId: prepared.targetOrderId })
        : await submitDirectOrder({ ...input, tableId: takeaway ? "takeaway" : selectedId });
      confirmed = true;
      await drafts.finishSubmission(selectedId, prepared.pendingId, true);
      toast.success(prepared.targetOrderId ? `Ticket ${result.ticketNumber} sent to the kitchen.`
        : `Order ${result.orderNumber} sent to the kitchen.`);
      if (!prepared.targetOrderId) back();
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
          <h1>{selectedId ? activeOrder?.orderNumber || tableName : takeaway ? "Takeaway orders" : "Point of Sale"}</h1>
          <p>{selectedId ? "Review this order or choose food and portions." : takeaway
            ? "Open a bill, record payment, or reprint a receipt." : "Select a dining table or start a takeaway order."}</p>
        </div>
        {selectedId ? (
          <button className="management-secondary" type="button" onClick={back} disabled={busy}>
            <ArrowLeft size={18} /> {takeaway ? "Back to takeaway orders" : "Back to tables"}
          </button>
        ) : takeaway ? (
          <div className="takeaway-card-actions">
            <button type="button" className="management-secondary" onClick={onLeaveTakeaway}><ArrowLeft size={18} /> Dining tables</button>
            <button type="button" className="management-primary" onClick={() => openTakeaway()}>
              <ShoppingBag size={18} /> New takeaway order
            </button>
          </div>
        ) : (
          <Link className="management-primary" to="/pos/takeaway"><ShoppingBag size={18} /> Takeaway</Link>
        )}
      </div>

      {drafts.storageError && <p className="management-error" role="alert">{drafts.storageError}</p>}
      {!online && <p className="management-notice">Offline. Connect to the internet to send orders.</p>}

      {!selectedId ? takeaway ? (
        <TakeawayOrders state={takeawayOrders} online={online} drafts={drafts.carts}
          onOpen={openTakeaway} onPay={setCheckout} onPrint={setBillId} onReprint={setReceiptId} />
      ) : (
        <DiningTables tableState={tableState} onSelect={setTableId} drafts={drafts.carts} />
      ) : (
        <>
          {!takeaway && !table && !tableState.loading && (
            <p className="management-error" role="alert">This table is no longer enabled. Select another table to continue.</p>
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
          {overTicketLimit && <p className="management-notice">Each ticket can contain up to {MAX_LINES} different food selections.</p>}
          {needsReview && !menuError && (
            <p className="management-notice">
              A draft item is unavailable or its price has changed. Remove the affected item and add it again if it is available.
            </p>
          )}
          {activeOrder?.paymentStatus !== "paid" && <div className="pos-workspace">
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
              key={selectedId}
              items={draft.items}
              tableName={tableName}
              heading={targetOrderId ? "Additional items" : "Current order"}
              additional={Boolean(targetOrderId)}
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
                  setConfirmation({ tableId: selectedId, pendingId: draft.pendingId, targetOrderId, items: JSON.stringify(draft.items) });
                }
              }}
            />
          </div>}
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
            <p>{retryConfirmation ? "Check or retry this ticket using its original request ID?"
              : confirmation.targetOrderId ? `Add these items to ${activeOrder?.orderNumber || "the current bill"} and send a new kitchen ticket?`
                : "Send this order to the kitchen?"}</p>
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
      {receiptId && (
        <ReceiptModal restaurantId={restaurantId} paymentId={receiptId} onClose={() => setReceiptId(null)} />
      )}
    </section>
  );
}
