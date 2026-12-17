import { formatCurrency } from "../../utils/currency";
import "../../styles/takeaway-orders.css";

export default function TakeawayOrders({ state, online, drafts, onOpen, onPay, onPrint, onCancel }) {
  const orders = state.data.filter(({ orderType, paymentStatus, status }) =>
    orderType === "takeaway" && paymentStatus === "unpaid" && status !== "cancelled",
  );
  const canWrite = online && !state.fromCache && !state.error;

  return (
    <div className="takeaway-board">
      {state.error && <p className="management-error" role="alert">{state.error}</p>}
      {state.loading && <p className="management-notice" role="status">Loading takeaway orders…</p>}
      {state.fromCache && !state.loading && !state.error && <p className="management-notice">Showing cached takeaway orders.</p>}
      {!orders.length && !state.loading && !state.error && <p className="module-empty">No unpaid takeaway orders.</p>}
      <div className="takeaway-grid">
        {orders.map((order) => {
          const draft = drafts[order.id];
          const canPay = order.requestFingerprint || order.status === "served";
          return (
            <article className="takeaway-card" key={order.id}>
              <header>
                <h2>{order.orderNumber || "Takeaway order"}</h2>
                <span className="management-status unavailable">Unpaid</span>
              </header>
              <p>Kitchen <strong>{order.status}</strong></p>
              <strong className="takeaway-total">{formatCurrency(order.total)}</strong>
              <div className="takeaway-card-actions">
                <button type="button" className="management-secondary" onClick={() => onOpen(order.id)}>
                  Open bill / Add items
                </button>
                <button type="button" className="management-secondary" disabled={!canWrite}
                  onClick={() => onPrint(order.id)}>Print bill</button>
                <button type="button" className="management-primary"
                  disabled={!canWrite || !canPay || Boolean(draft?.pendingId || draft?.items?.length)}
                  onClick={() => onPay(order)}>Pay &amp; print</button>
                <button type="button" className="management-danger"
                  disabled={!canWrite || Boolean(draft?.pendingId || draft?.items?.length)}
                  onClick={() => onCancel(order)}>Cancel order</button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
