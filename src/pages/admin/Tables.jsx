import { useRef, useState } from "react";
import { Armchair, Pencil, Plus, Power } from "lucide-react";
import toast from "react-hot-toast";
import ManagementDialog from "../../components/ManagementDialog";
import { db } from "../../config/firebase";
import { useAuth } from "../../context/useAuth";
import useNetwork from "../../hooks/useNetwork";
import useTables from "../../hooks/useTables";
import {
  addRestaurantTable, configureRestaurantTables, setRestaurantTableActive, updateRestaurantTable,
} from "../../services/tableService";
import "../../styles/management.css";
import "../../styles/tables.css";

const defaults = { name: "", capacity: 4, area: "Ground Floor" };
const presets = [5, 10, 15, 20];
const filters = ["All", "Enabled", "Disabled", "Occupied"];
const occupied = (table) => table.status === "occupied" || Boolean(table.activeOrderId);

export default function Tables() {
  const { profile, user } = useAuth();
  const online = useNetwork();
  const { tables, loading, error, fromCache } = useTables(profile.restaurantId, { includeDisabled: true });
  const [editor, setEditor] = useState(null);
  const [count, setCount] = useState("5");
  const [filter, setFilter] = useState("All");
  const [saving, setSaving] = useState(false);
  const busy = useRef(false);
  const scope = { expectedRestaurantId: profile.restaurantId, expectedUserId: user.uid };
  const enabled = tables.filter((table) => table.active);
  const visible = tables.filter((table) => filter === "All" ||
    (filter === "Enabled" && table.active) || (filter === "Disabled" && !table.active) ||
    (filter === "Occupied" && occupied(table)));
  const canModify = online && !fromCache && !loading && !error && !saving;
  const validCount = Number.isInteger(Number(count)) && Number(count) >= 1 && Number(count) <= 100;
  const pendingKey = JSON.stringify(["table-creation", db.app.options.projectId, profile.restaurantId, user.uid]);

  async function run(action) {
    if (!canModify || busy.current) return;
    busy.current = true;
    setSaving(true);
    try {
      await action();
    } catch (err) {
      toast.error(err.code === "permission-denied"
        ? "Firestore denied the table change. Check your administrator access and whether the updated table rules are published."
        : err.message || "Could not confirm the table change. Check the table list before retrying.");
    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  function openEditor(table) {
    if (table) {
      setEditor({ tableId: table.id, name: table.name, capacity: table.capacity, area: table.area });
      return;
    }
    try {
      const pending = JSON.parse(localStorage.getItem(pendingKey) || "null");
      if (!pending && tables.length >= 100) {
        toast.error("The restaurant already has 100 tables.");
        return;
      }
      setEditor(pending || { ...defaults });
    } catch {
      toast.error("The browser could not read the pending table request.");
    }
  }

  function saveTable(event) {
    event.preventDefault();
    run(async () => {
      const { tableId, requestId, ...fields } = editor;
      const details = { name: fields.name.trim(), area: fields.area.trim(), capacity: Number(fields.capacity) };
      if (tableId) {
        await updateRestaurantTable({ ...scope, ...details, tableId });
      } else {
        const request = { ...details, requestId: requestId || crypto.randomUUID() };
        localStorage.setItem(pendingKey, JSON.stringify(request));
        setEditor(request);
        try {
          await addRestaurantTable({ ...scope, ...request });
        } catch (err) {
          if (["functions/invalid-argument", "functions/failed-precondition", "functions/permission-denied"].includes(err.code)) {
            localStorage.removeItem(pendingKey);
            setEditor(details);
          }
          throw err;
        }
        localStorage.removeItem(pendingKey);
      }
      setEditor(null);
      toast.success(tableId ? "Table updated." : "Table created.");
    });
  }

  return (
    <section className="management-page">
      <div className="page-heading">
        <div><h1>Table management</h1><p>Manage seating and choose which tables appear on the cashier screen.</p></div>
        <button type="button" className="management-primary" disabled={!canModify}
          onClick={() => openEditor()}><Plus size={18} /> Add table</button>
      </div>

      {error && <p className="management-error" role="alert">{error}</p>}
      {loading && <p className="management-notice" role="status">Loading dining tables…</p>}
      {(!online || fromCache) && <p className="management-notice" role="status">Connect to Firebase to change tables.</p>}

      <div className="dashboard-stats table-stats">
        {[[ "Total tables", tables.length ], [ "Enabled", enabled.length ], [ "Occupied", tables.filter(occupied).length ]]
          .map(([label, value]) => (
            <article className="dashboard-stat" key={label}><div className="stat-top">{label}</div><h2>{loading ? "—" : value}</h2></article>
          ))}
      </div>

      <section className="dashboard-panel">
        <div className="panel-heading"><div><h2>Quick table configuration</h2>
          <p>Enable the first N numbered tables. Sync cashier orders before changing the table count.</p></div></div>
        <form className="table-config" onSubmit={(event) => {
          event.preventDefault();
          if (!validCount) return;
          run(async () => {
            const result = await configureRestaurantTables({ ...scope, count: Number(count) });
            toast.success(`${result.activeTableCount} tables enabled.`);
          });
        }}>
          <div className="table-presets" role="group" aria-label="Table count presets">
            {presets.map((value) => (
              <button type="button" className="management-secondary" aria-pressed={Number(count) === value}
                key={value} onClick={() => setCount(String(value))}>{value} tables</button>
            ))}
          </div>
          <label className="management-field"><span>Table count</span>
            <input type="number" min="1" max="100" required value={count} onChange={(event) => setCount(event.target.value)} />
          </label>
          <button className="management-primary" disabled={!canModify || !validCount}>Apply configuration</button>
        </form>
      </section>

      <section className="dashboard-panel">
        <div className="panel-heading"><h2>Dining tables</h2>
          <label className="management-field"><span>Filter tables</span>
            <select value={filter} onChange={(event) => setFilter(event.target.value)}>
              {filters.map((value) => <option key={value}>{value}</option>)}
            </select>
          </label>
        </div>
        {visible.length === 0 && !loading && <p className="module-empty">No matching tables.</p>}
        <div className="manage-table-grid">
          {visible.map((table) => {
            const status = occupied(table) ? "Occupied" : !table.active ? "Disabled" :
              table.status === "available" ? "Available" : "Reserved";
            return (
              <article className="manage-table-card" key={table.id}>
                <div className="manage-table-status" data-status={status}><Armchair size={18} /> {status}</div>
                <h3>{table.name}</h3>
                <p>{table.area} · {table.capacity} seats</p>
                <div className="manage-table-actions">
                  <button type="button" className="management-secondary" disabled={!canModify}
                    aria-label={`Edit ${table.name}`} onClick={() => openEditor(table)}><Pencil size={15} /> Edit</button>
                  <button type="button" className="management-secondary"
                    disabled={!canModify || (table.active && (table.status !== "available" || occupied(table)))}
                    aria-label={`${table.active ? "Disable" : "Enable"} ${table.name}`}
                    onClick={() => run(async () => {
                      await setRestaurantTableActive({ ...scope, tableId: table.id, active: !table.active });
                      toast.success(table.active ? "Table disabled." : "Table enabled.");
                    })}><Power size={15} /> {table.active ? "Disable" : "Enable"}</button>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section className="dashboard-panel">
        <div className="panel-heading"><h2>Cashier screen preview</h2></div>
        {enabled.length ? (
          <ul className="table-preview">{enabled.map((table) => <li key={table.id}>{table.name}</li>)}</ul>
        ) : <p className="module-empty">No enabled tables.</p>}
      </section>

      {editor && (
        <ManagementDialog label={editor.tableId ? "Edit table" : "Add table"} busy={saving} onClose={() => setEditor(null)}>
          <header className="management-modal-header"><h2>{editor.tableId ? "Edit table" : "Add table"}</h2></header>
          <form className="management-form" onSubmit={saveTable}>
            {editor.requestId && <p className="management-notice" role="status">Retry the pending request to confirm whether this table was created.</p>}
            <fieldset disabled={saving || Boolean(editor.requestId)} className="table-editor">
              <label className="management-field"><span>Table name</span>
                <input value={editor.name} maxLength={60} required={Boolean(editor.tableId)} placeholder="Automatic if left blank"
                  onChange={(event) => setEditor({ ...editor, name: event.target.value })} />
              </label>
              <label className="management-field"><span>Seating capacity</span>
                <input type="number" value={editor.capacity} min="1" max="100" required
                  onChange={(event) => setEditor({ ...editor, capacity: event.target.value })} />
              </label>
              <label className="management-field"><span>Dining area</span>
                <input value={editor.area} maxLength={80} onChange={(event) => setEditor({ ...editor, area: event.target.value })} />
              </label>
            </fieldset>
            <footer className="management-modal-footer">
              <button type="button" className="management-secondary" disabled={saving} onClick={() => setEditor(null)}>Cancel</button>
              <button className="management-primary" disabled={!canModify}>{saving ? "Saving…" : editor.requestId ? "Retry creation" : "Save table"}</button>
            </footer>
          </form>
        </ManagementDialog>
      )}
    </section>
  );
}
