import { useRef, useState } from "react";
import { ArrowLeft, Search, ShoppingBag, UtensilsCrossed } from "lucide-react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { doc, getDocFromServer } from "firebase/firestore";
import toast from "react-hot-toast";
import DiningTables from "../../components/common/DiningTables";
import ProductModal from "../../components/pos/ProductModal";
import OrderCart from "../../components/pos/OrderCart";
import CheckoutModal from "../../components/pos/CheckoutModal";
import { ActiveOrderDetails } from "../../components/pos/ActiveOrder";
import { useAuth } from "../../context/useAuth";
import { db } from "../../config/firebase";
import useNetwork from "../../hooks/useNetwork";
import useActiveOrder from "../../hooks/useActiveOrder";
import usePOSCart from "../../hooks/usePOSCart";
import useRestaurantCollection from "../../hooks/useRestaurantCollection";
import useTables from "../../hooks/useTables";
import useSyncQueue from "../../hooks/useSyncQueue";
import { enqueueOrder, isUnresolved } from "../../services/offlineOrderService";
import { formatCurrency, toCents } from "../../utils/currency";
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
  const queue = useSyncQueue();
  const [tableId, setTableId] = useState(null);
  const [takeawayOrderId, setTakeawayOrderId] = useState("");
  const [productId, setProductId] = useState(null);
  const [categoryId, setCategoryId] = useState("all");
  const [search, setSearch] = useState("");
  const [busy, setBusy] = useState(false);
  const [adding, setAdding] = useState(false);
  const [checkout, setCheckout] = useState(null);
  const inFlight = useRef(false);

  const selectedId = takeaway ? "takeaway" : tableId;
  const table = tableState.tables.find(({ id }) => id === tableId);
  const tableName = takeaway ? "Takeaway" : table?.name ?? "Dining table";
  const activeOrderId = takeaway ? takeawayOrderId
    : table?.status === "occupied" ? table.activeOrderId : null;
  const orderState = useActiveOrder(restaurantId, activeOrderId);
  const activeBill = orderState.order;
  const canAppend = !takeaway && activeBill?.schemaVersion === 2 && activeBill.paymentStatus === "unpaid" &&
    !["completed", "cancelled"].includes(activeBill.status) && !orderState.error;
  const unavailable = !takeaway && table?.status !== "available" && !canAppend;
  const draft = drafts.carts[selectedId] ?? emptyDraft;
  const pending = Boolean(draft.pendingId);
  const queued = queue.records.find((row) => row.entityId === selectedId && isUnresolved(row));
  const locked = pending || queued || busy || drafts.draftsLoading || queue.loading ||
    Boolean(drafts.storageError || queue.error);
  const overTicketLimit = canAppend && !pending && draft.items.length > 50;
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
  const checkoutBlocked = queue.loading || Boolean(queue.error) || queue.records.some(isUnresolved) ||
    busy || waitingForTable || drafts.draftsLoading || Boolean(drafts.storageError) ||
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
    if (!takeaway && !table) {
      toast.error("This table is no longer enabled. Select another table.");
      return;
    }
    if (inFlight.current || queued || queue.loading || queue.error || !draft.items.length ||
        (!pending && (unavailable || needsReview || overTicketLimit || waitingForTable))) return;
    if (!window.confirm(pending ? "Queue the earlier submission with its original request ID?"
      : canAppend ? `Confirm additional items for ${activeBill.orderNumber}?`
      : "Confirm this order?")) return;

    inFlight.current = true;
    setBusy(true);
    try {
      if (!takeaway && online && !pending) {
        const snapshot = await getDocFromServer(doc(db, "restaurants", restaurantId, "tables", tableId));
        const confirmedTable = snapshot.data();
        if (!confirmedTable?.active || confirmedTable.status !== table?.status ||
            (confirmedTable.activeOrderId ?? null) !== (table?.activeOrderId ?? null)) {
          throw new Error("The table changed. Review the current table before sending this order.");
        }
      }
      const record = await enqueueOrder(queue.scope, selectedId, tableName, draft, canAppend ? activeOrderId : null);
      window.dispatchEvent(new Event("pos-queue-changed"));
      toast.success("Order saved on this device for synchronization.");
      if (!record.targetOrderId) back();
    } catch (error) {
      toast.error(error.message || "Order submission could not be confirmed. Retry the same draft.");
    } finally {
      inFlight.current = false;
      setBusy(false);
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
      {queue.error && <p className="management-error" role="alert">{queue.error}</p>}
      {!online && <p className="management-notice">Offline. Confirmed orders stay on this device until they can be synchronized.</p>}

      {!selectedId ? (
        <DiningTables tableState={tableState} onSelect={setTableId} drafts={drafts.carts}
          queuedTables={new Set(queue.records.filter(isUnresolved).map(({ entityId }) => entityId))} />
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
              checkoutBlocked={checkoutBlocked} />
          )}
          {waitingForTable && <p className="management-notice" role="status">Waiting for the server to confirm table availability.</p>}
          {pending && <p className="management-notice" role="status">Queue the earlier submission to recover its status using the original request ID.</p>}
          {queued && <p className="management-notice" role="status">
            {queued.status === "conflict" ? "This order needs review." : "An order is awaiting cloud confirmation."}
            {" "}<Link to="/pos/sync">Open synchronization center</Link>
          </p>}
          {cached && online && <p className="management-notice">Showing cached information. Availability and prices are checked when you send the order.</p>}
          {menuError && <p className="management-error" role="alert">{menuError}</p>}
          {overTicketLimit && <p className="management-notice">An additional ticket can contain up to 50 different portions.</p>}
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
              heading={canAppend ? "Additional food" : "Current order"}
              occupied={unavailable && !pending}
              isOnline={online}
              canSubmit={(takeaway || Boolean(table)) && !drafts.storageError && !drafts.draftsLoading && !queued && !queue.loading && !queue.error &&
                (pending || (!needsReview && !menuError && !unavailable && !overTicketLimit && !waitingForTable))}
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
              onSubmit={sendOrder}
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
      {checkout && (
        <CheckoutModal order={checkout} isOnline={online && !checkoutBlocked} onClose={() => setCheckout(null)}
          onSuccess={back} />
      )}
    </section>
  );
}
