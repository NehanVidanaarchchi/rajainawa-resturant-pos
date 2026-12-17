import { useRef, useState } from "react";
import { ArrowLeft, ShoppingBag } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";

import toast from "react-hot-toast";
import DiningTables from "../../components/common/DiningTables";
import OpeningCash from "../../components/pos/OpeningCash";
import POSWorkspace from "../../components/pos/POSWorkspace";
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
import usePricingMode from "../../hooks/usePricingMode";
import { setEarlyLunch, variantPrice } from "../../services/pricingService";
import { cancelOrder, ORDER_BATCH_SIZE, submitDirectOrderBatches } from "../../services/orderService";
import { MAX_LINES } from "../../services/directOrderService";
import { calculateCartTotal, formatCurrency, toCents } from "../../utils/currency";
import { matchesProductSearch, normalizeProductSearch } from "../../utils/productSearch";
import "../../styles/management.css";
import "../../styles/pos.css";

const emptyDraft = { items: [] };

function orderableProducts(products, categoryIds, lunch) {
  return products.flatMap((product) => {
    if (product.available !== true || product.archived === true || product.active === false ||
        !categoryIds.has(product.categoryId)) return [];

    const variants = (product.variants ?? []).flatMap((variant) => {
      const id = variant.id ?? variant.name?.toLowerCase();
      return typeof id === "string" && /^[a-z0-9_-]{1,60}$/.test(id) && variant.enabled !== false &&
        Number.isFinite(variant.price) && variant.price >= 0 && variant.price <= 1000000
        ? [{ ...variant, id, price: variantPrice(variant, lunch) }]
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
    <CashierPOS
      key={JSON.stringify([profile.restaurantId, user.uid, takeaway])}
      restaurantId={profile.restaurantId}
      userId={user.uid}
      takeaway={takeaway}
      onLeaveTakeaway={() => navigate("/pos")}
    />
  );
}

function CashierPOS({ restaurantId, userId, takeaway, onLeaveTakeaway }) {
  const online = useNetwork();
  const pricing = usePricingMode(restaurantId);
  const [changingMode, setChangingMode] = useState(false);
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
  const [serviceChargeOrderId, setServiceChargeOrderId] = useState(null);
  const [cancellation, setCancellation] = useState(null);
  const [cancelReason, setCancelReason] = useState("");
  const [cancelError, setCancelError] = useState("");
  const [cancelling, setCancelling] = useState(false);
  const [confirmation, setConfirmation] = useState(null);
  const [skipKitchen, setSkipKitchen] = useState(false);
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
    activeOrder.ticketCount < 200 && !orderState.fromCache && !orderState.error;
  const unavailable = activeOrderId ? !appendable : !takeaway && table?.status !== "available";
  const draft = drafts.carts[selectedId] ?? emptyDraft;
  const pending = Boolean(draft.pendingId);
  const targetOrderId = pending ? draft.targetOrderId || null : activeOrderId || null;
  const locked = pending || busy || drafts.draftsLoading || Boolean(drafts.storageError);
  const remainingTickets = 200 - (activeOrder?.ticketCount ?? 0);
  const overTicketLimit = !pending && Math.ceil(draft.items.length / ORDER_BATCH_SIZE) > remainingTickets;
  const activeCategories = categories.data.filter(({ active, archived }) => active && !archived);
  const categoryIds = new Set(activeCategories.map(({ id }) => id));
  const availableProducts = orderableProducts(products.data, categoryIds, pricing.lunch);
  const selectedProduct = availableProducts.find(({ id }) => id === productId);
  const filter = categoryIds.has(categoryId) ? categoryId : "all";
  const searchQuery = normalizeProductSearch(search);
  const matching = availableProducts.filter((product) => searchQuery
    ? matchesProductSearch(product, searchQuery)
    : filter === "all" || filter === product.categoryId);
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

  function openCancellation(order) {
    setCancelReason("");
    setCancelError("");
    setCancellation(order);
  }

  async function confirmCancellation(event) {
    event.preventDefault();
    if (!online || inFlight.current || !cancellation || !cancelReason.trim()) return;
    inFlight.current = true;
    setCancelling(true);
    setCancelError("");
    try {
      await cancelOrder({ orderId: cancellation.id, reason: cancelReason, restaurantId, userId });
      if (serviceChargeOrderId === cancellation.id) setServiceChargeOrderId(null);
      if (activeOrderId === cancellation.id) back();
      setCancellation(null);
      toast.success("Order cancelled and recorded stock deductions reversed.");
    } catch (error) {
      setCancelError(error.message || "Could not cancel the order.");
    } finally {
      inFlight.current = false;
      setCancelling(false);
    }
  }

  function back() {
    if (takeaway) {
      setTakeawayEditor(false);
      setTakeawayOrderId("");
    } else setTableId(null);
    setCategoryId("all");
    setSearch("");
    setProductId(null);
    setSkipKitchen(false);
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
      prepared = await drafts.prepareSubmission(selectedId, draft.items, targetOrderId, confirmation.skipKitchen);
      const result = await submitDirectOrderBatches({
        restaurantId, userId, items: prepared.items, requestId: prepared.pendingId,
        orderId: prepared.targetOrderId, tableId: takeaway ? "takeaway" : selectedId,
        batchSize: prepared.batchSize ?? MAX_LINES,
        skipKitchen: prepared.skipKitchen,
      });
      confirmed = true;
      await drafts.finishSubmission(selectedId, prepared.pendingId, true);
      setSkipKitchen(false);
      toast.success(prepared.skipKitchen ? `Items added to ${result.orderNumber} as served.`
        : `Items for ${result.orderNumber} sent to the kitchen.`);
      if (!prepared.targetOrderId) back();
    } catch (error) {
      const declined = error.name !== "FirebaseError" || ["permission-denied", "invalid-argument", "failed-precondition"].includes(error.code);
      if (!confirmed && prepared && declined && !error.partialSubmission) {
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
      {!selectedId && <OpeningCash restaurantId={restaurantId} isOnline={online} />}
      {!selectedId && <div className="page-heading">
        <div>
          <h1>{takeaway ? "Takeaway orders" : "Point of Sale"}</h1>
          <p>{takeaway
            ? "Open a bill, record payment, or reprint a receipt." : "Select a dining table or start a takeaway order."}</p>
        </div>
        {takeaway ? (
          <div className="takeaway-card-actions">
            <button type="button" className="management-secondary" onClick={onLeaveTakeaway}><ArrowLeft size={18} /> Dining tables</button>
            <button type="button" className="management-primary" onClick={() => openTakeaway()}>
              <ShoppingBag size={18} /> New takeaway order
            </button>
          </div>
        ) : (
          <Link className="management-primary" to="/pos/takeaway"><ShoppingBag size={18} /> Takeaway</Link>
        )}
      </div>}

      {drafts.storageError && <p className="management-error" role="alert">{drafts.storageError}</p>}
      {!online && <p className="management-notice">Offline. Connect to the internet to send orders.</p>}

      {!selectedId ? takeaway ? (
        <TakeawayOrders state={takeawayOrders} online={online} drafts={drafts.carts}
          onOpen={openTakeaway} onPay={setCheckout} onPrint={setBillId} onCancel={openCancellation} />
      ) : (
        <DiningTables tableState={tableState} onSelect={setTableId} drafts={drafts.carts} />
      ) : (
        <POSWorkspace key={selectedId} tableName={tableName} takeaway={takeaway}
          activeOrder={activeOrder} online={online} busy={busy} onBack={back}
          products={matching} categories={activeCategories} selectedCategory={searchQuery ? "all" : filter}
          onCategoryChange={(id) => { setCategoryId(id); setSearch(""); }}
          search={search} onSearchChange={setSearch}
          menuLoading={products.loading || categories.loading} menuDisabled={unavailable || locked}
          onProductSelect={setProductId} items={draft.items}
          notices={
            <>
                <div className="management-toolbar">
                  <strong role="status">{pricing.lunch ? "Lunch pricing" : "Morning pricing"}</strong>
                  {pricing.beforeLunch && (
                    <label className="management-check">
                      <input type="checkbox" checked={pricing.earlyLunch}
                        disabled={!online || changingMode || pricing.loading || Boolean(pricing.error) || busy}
                        onChange={async (event) => {
                          setChangingMode(true);
                          try {
                            await setEarlyLunch(pricing.ref, event.target.checked);
                          } catch (error) {
                            toast.error(error.message);
                          } finally {
                            setChangingMode(false);
                          }
                        }} />
                      Use lunch prices early
                    </label>
                  )}
                  {pricing.error && <small role="status">Shared pricing setting is unavailable.</small>}
                </div>
                {!takeaway && !table && !tableState.loading && (
                  <p className="management-error" role="alert">This table is no longer enabled. Select another table to continue.</p>
                )}
                {waitingForTable && <p className="management-notice" role="status">Waiting for the server to confirm table availability.</p>}
                {pending && <p className="management-notice" role="status">Check or retry the previous submission before changing this draft.</p>}
                {cached && online && <p className="management-notice">Showing cached information. Availability and prices are checked when you send the order.</p>}
                {menuError && <p className="management-error" role="alert">{menuError}</p>}
                {overTicketLimit && <p className="management-notice">This bill has room for {remainingTickets} more selections.</p>}
                {needsReview && !menuError && (
                  <p className="management-notice">
                    A draft item is unavailable or its price has changed. Review your draft before sending it.
                    {draft.items.every(({ key }) => pricesByLine.has(key)) && (
                      <button type="button" className="management-secondary" disabled={locked}
                        onClick={() => saveDraft(() => drafts.setItems(selectedId, (items) => items.map((item) => ({
                          ...item, unitPrice: pricesByLine.get(item.key) ?? item.unitPrice,
                        }))))}>
                        Refresh draft prices
                      </button>
                    )}
                  </p>
                )}
            </>
          }
        >
          {activeOrderId && (
            <ActiveOrderDetails key={activeOrderId} orderState={orderState} isOnline={online}
              onCheckout={(order) => { if (!checkoutBlocked) setCheckout(order); }}
              onPrintBill={setBillId}
              onCancelOrder={openCancellation}
              checkoutBlocked={checkoutBlocked} />
          )}
          {activeOrder?.paymentStatus !== "paid" && (
            <OrderCart
              key={selectedId}
              items={draft.items}
              tableName={tableName}
              heading={targetOrderId ? "Additional items" : "Current order"}
              additional={Boolean(targetOrderId)}
              existingTotal={activeOrder?.total}
              occupied={unavailable && !pending}
              isOnline={online}
              canSubmit={canSubmit}
              locked={locked}
              pending={pending}
              submitting={busy}
              skipKitchen={pending ? draft.skipKitchen === true : skipKitchen}
              onSkipKitchen={setSkipKitchen}
              onQuantity={(key, delta) => saveDraft(() => drafts.setItems(selectedId, (items) =>
                items.map((item) => item.key === key
                  ? { ...item, quantity: Math.min(99, item.quantity + delta) }
                  : item).filter(({ quantity }) => quantity > 0),
              ))}
              onRemove={(key) => saveDraft(() => drafts.setItems(selectedId, (items) => items.filter((item) => item.key !== key)))}
              onClear={() => saveDraft(() => drafts.setItems(selectedId, () => []))}
              onSubmit={() => {
                if (canSubmit && !inFlight.current) {
                  setConfirmation({ tableId: selectedId, pendingId: draft.pendingId, targetOrderId,
                    items: JSON.stringify(draft.items), skipKitchen: pending ? draft.skipKitchen === true : skipKitchen });
                }
              }}
            />
          )}
        </POSWorkspace>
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
        <ManagementDialog label={retryConfirmation ? "Retry order" : confirmation.skipKitchen ? "Save as served" : "Send to kitchen"} busy={busy} onClose={() => setConfirmation(null)}>
          <header className="management-modal-header">
            <h2>{retryConfirmation ? "Retry order" : confirmation.skipKitchen ? "Save as served" : "Send to kitchen"}</h2>
          </header>
          <div className="management-modal-body">
            <p>{retryConfirmation ? "Check or retry this ticket using its original request ID?"
              : confirmation.skipKitchen ? "Add these items to the bill as already served?"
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
              {busy ? "Saving…" : retryConfirmation ? "Check or retry" : confirmation.skipKitchen ? "Save items" : "Send order"}
            </button>
          </footer>
        </ManagementDialog>
      )}
      {cancellation && (
        <ManagementDialog label="Cancel unpaid order" busy={cancelling} onClose={() => setCancellation(null)}>
          <form onSubmit={confirmCancellation}>
            <header className="management-modal-header">
              <h2>Cancel {cancellation.orderNumber || "unpaid order"}?</h2>
            </header>
            <div className="management-modal-body">
              <p>This cancels the kitchen tickets, releases the table if assigned, and returns recorded deductions to stock.</p>
              <label className="management-field">
                <span>Cancellation reason</span>
                <textarea required maxLength={500} value={cancelReason} disabled={cancelling}
                  onChange={(event) => setCancelReason(event.target.value)} />
              </label>
              {cancelError && <p className="management-error" role="alert">{cancelError}</p>}
            </div>
            <footer className="management-modal-footer">
              <button type="button" className="management-secondary" autoFocus disabled={cancelling}
                onClick={() => setCancellation(null)}>Keep order</button>
              <button type="submit" className="management-danger" disabled={!online || cancelling || !cancelReason.trim()}>
                {cancelling ? "Cancelling…" : "Cancel order and restore stock"}
              </button>
            </footer>
          </form>
        </ManagementDialog>
      )}
      {checkout && (
        <CheckoutModal order={checkout} initialServiceCharge={checkout.id === serviceChargeOrderId}
          onServiceChargeChange={(selected) => setServiceChargeOrderId(selected ? checkout.id : null)}
          isOnline={online && !checkoutBlocked} onClose={() => setCheckout(null)}
          onSuccess={back} />
      )}
      {billId && (
        <ReceiptModal restaurantId={restaurantId} orderId={billId}
          applyServiceCharge={billId === serviceChargeOrderId}
          onServiceChargeChange={(selected) => setServiceChargeOrderId(selected ? billId : null)}
          onClose={() => setBillId(null)} />
      )}
    </section>
  );
}
