import useConfirm from "../../hooks/useConfirm";
import { useState } from "react";
import { Download, RefreshCw, ShieldCheck } from "lucide-react";
import toast from "react-hot-toast";
import useNetwork from "../../hooks/useNetwork";
import useSyncQueue from "../../hooks/useSyncQueue";
import { archiveConflict, isUnresolved, retryQueuedOrder } from "../../services/offlineOrderService";
import { formatCurrency } from "../../utils/currency";
import "../../styles/management.css";
import "../../styles/sync.css";

const labels = { pending: "Waiting to sync", syncing: "Synchronizing", conflict: "Needs review", synced: "Synced", archived: "Archived locally" };

export default function SyncCenter() {
  const confirm = useConfirm();
  const { scope, records, loading, error } = useSyncQueue();
  const online = useNetwork();
  const [filter, setFilter] = useState("all");
  const unresolved = records.filter(isUnresolved);
  const conflicts = records.filter(({ status }) => status === "conflict").length;
  const synced = records.filter(({ status }) => status === "synced").length;
  const visible = records.filter((row) => filter === "all" || row.status === filter);

  async function retry(record) {
    try {
      await retryQueuedOrder(scope, record.id);
      window.dispatchEvent(new Event("pos-queue-changed"));
      toast.success(online ? "Order queued for retry." : "Order will retry when connected.");
    } catch {
      toast.error("Unable to update the local queue.");
    }
  }

  async function archive(record) {
    if (!await confirm({ title: "Confirm action", message: "Verify the bill in Firebase first. Archive this conflict locally and stop retrying it?" })) return;
    try {
      await archiveConflict(scope, record.id);
      toast.success("Conflict archived on this device.");
    } catch {
      toast.error("Unable to archive the conflict.");
    }
  }

  function exportOrders() {
    const url = URL.createObjectURL(new Blob([JSON.stringify(unresolved, null, 2)], { type: "application/json" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "rajainawa-unresolved-orders.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function protectStorage() {
    try {
      const saved = await navigator.storage?.persist?.();
      if (saved) toast.success("Persistent browser storage is enabled.");
      else toast.error("This browser did not grant persistent storage.");
    } catch {
      toast.error("Persistent storage is unavailable.");
    }
  }

  return (
    <section className="management-page">
      <div className="page-heading">
        <div><h1>Synchronization center</h1><p>Review orders saved by your account on this device.</p></div>
        <button className="management-secondary" type="button" onClick={protectStorage}>
          <ShieldCheck size={18} /> Protect local storage
        </button>
      </div>
      {!online && <p className="management-notice">Offline. Orders will synchronize when this app is open and connected.</p>}
      {error && <p className="management-error" role="alert">{error}</p>}
      <div className="dashboard-stats table-stats">
        {[[ "Pending", unresolved.length - conflicts ], [ "Synced", synced ], [ "Conflicts", conflicts ]].map(([label, count]) => (
          <article className="dashboard-stat" key={label}><span>{label}</span><h2>{loading || error ? "—" : count}</h2></article>
        ))}
      </div>
      <section className="dashboard-panel">
        <div className="sync-toolbar">
          <label>Order status{" "}
            <select className="management-select" value={filter} onChange={(event) => setFilter(event.target.value)}>
              <option value="all">All orders</option>
              {Object.entries(labels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </label>
          <button className="management-secondary" type="button" disabled={!unresolved.length} onClick={exportOrders}>
            <Download size={17} /> Export unresolved orders
          </button>
        </div>
        <ul className="sync-list">
          {visible.map((row) => (
            <li key={row.operationId}>
              <div>
                <strong>{row.tableName}</strong>
                <p>{row.targetOrderId ? "Additional food" : "New order"} · {formatCurrency(row.total)}</p>
                {row.result?.orderNumber && <p>{row.result.orderNumber}</p>}
                {row.error && <p>{row.error}</p>}
              </div>
              <span className={`sync-status ${row.status}`}>{labels[row.status]}</span>
              {["pending", "conflict"].includes(row.status) && (
                <button className="management-secondary" type="button" onClick={() => retry(row)}>
                  <RefreshCw size={16} /> Retry same request
                </button>
              )}
              {row.status === "conflict" && (
                <button className="management-secondary" type="button" onClick={() => archive(row)}>
                  Archive conflict
                </button>
              )}
            </li>
          ))}
        </ul>
        {!visible.length && <p className="module-empty">{loading ? "Loading local orders…" : "No orders in this view."}</p>}
      </section>
    </section>
  );
}
