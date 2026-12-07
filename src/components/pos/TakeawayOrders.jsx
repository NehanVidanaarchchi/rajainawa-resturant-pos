import { useState } from "react";
import { formatCurrency } from "../../utils/currency";
import "../../styles/takeaway-orders.css";

const filters = [["all", "All orders"], ["unpaid", "Unpaid"], ["paid", "Paid"], ["completed", "Completed"]];
const isCompleted = (order) => order.paymentStatus === "paid" && ["served", "completed"].includes(order.status);

export default function TakeawayOrders({ state, online, drafts, onOpen, onPay, onPrint, onReprint }) {
  const [filter, setFilter] = useState("all");
  const orders = state.data.filter((order) => order.status !== "cancelled");
  const visible = orders.filter((order) => filter === "all" ||
    (filter === "completed" ? isCompleted(order) : order.paymentStatus === filter));
  const canWrite = online && !state.fromCache && !state.error;

  return (
    <div className="takeaway-board">
      <div className="dashboard-stats table-stats">
        {[["Unpaid", orders.filter((order) => order.paymentStatus === "unpaid").length],
          ["Preparing", orders.filter((order) => order.status === "preparing").length],
          ["Completed", orders.filter(isCompleted).length]].map(([label, count]) => (
          <article className="dashboard-stat" key={label}><div className="stat-top">{label}</div><h2>{state.loading ? "—" : count}</h2></article>
        ))}
      </div>
      <div className="takeaway-filters" role="group" aria-label="Filter takeaway orders">
        {filters.map(([value, label]) => (
          <button type="button" className="management-secondary" key={value} aria-pressed={filter === value}
            onClick={() => setFilter(value)}>{label}</button>
        ))}
      </div>
      {state.error && <p className="management-error" role="alert">{state.error}</p>}
      {state.loading && <p className="management-notice" role="status">Loading takeaway orders…</p>}
      {state.fromCache && !state.loading && !state.error && <p className="management-notice">Showing cached takeaway orders.</p>}
      {!visible.length && !state.loading && !state.error && <p className="module-empty">No takeaway orders match this filter.</p>}
      <div className="takeaway-grid">
        {visible.map((order) => {
          const paid = order.paymentStatus === "paid";
          const completed = isCompleted(order);
          const draft = drafts[order.id];
          const canPay = order.requestFingerprint || order.status === "served";
          return (
            <article className="takeaway-card" key={order.id}>
              <header>
                <h2>{order.orderNumber || "Takeaway order"}</h2>
                <span className={`management-status ${paid ? "available" : "unavailable"}`}>{paid ? "Paid" : "Unpaid"}</span>
              </header>
              <p>Kitchen <strong>{completed ? "Collected" : order.status}</strong></p>
              <strong className="takeaway-total">{formatCurrency(paid ? order.paidTotal ?? order.total : order.total)}</strong>
              <div className="takeaway-card-actions">
                <button type="button" className="management-secondary" onClick={() => onOpen(order.id)}>
                  {paid ? "View order" : "Open bill / Add items"}
                </button>
                {paid ? (
                  <button type="button" className="management-primary" disabled={!order.paymentId}
                    onClick={() => onReprint(order.paymentId)}>Reprint receipt</button>
                ) : (
                  <>
                    <button type="button" className="management-secondary" disabled={!canWrite}
                      onClick={() => onPrint(order.id)}>Print bill</button>
                    <button type="button" className="management-primary"
                      disabled={!canWrite || !canPay || Boolean(draft?.pendingId || draft?.items?.length)}
                      onClick={() => onPay(order)}>Pay &amp; print</button>
                  </>
                )}
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}
