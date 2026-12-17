import { Armchair, LayoutGrid, CheckCircle2, Clock3 } from "lucide-react";
import "../../styles/database.css";

export default function DiningTables({ tableState, onSelect, drafts = {}, queuedTables }) {
  const { tables, loading, error, fromCache } = tableState;
  const stats = [
    { label: "Total tables", value: tables.length, icon: LayoutGrid },
    { label: "Available", value: tables.filter(({ id, status, activeOrderId }) =>
      status === "available" && !activeOrderId && !queuedTables?.has(id)).length, icon: CheckCircle2 },
    { label: "Occupied", value: tables.filter(({ status, activeOrderId }) =>
      status === "occupied" || activeOrderId).length, icon: Clock3 },
  ];

  if (loading) return <p className="database-notice" role="status">Loading dining tables…</p>;

  return (
    <>
      {error && <p className="database-error" role="alert">{error}</p>}
      {fromCache && tables.length > 0 && (
        <p className="database-notice" role="status">Showing cached table information.</p>
      )}
      <div className="dashboard-stats table-stats">
        {stats.map(({ label, value, icon: Icon }) => (
          <article className="dashboard-stat" key={label}>
            <div className="stat-top">{label}<Icon size={20} /></div>
            <h2>{fromCache && !tables.length ? "—" : value}</h2>
          </article>
        ))}
      </div>
      <section className="dashboard-panel">
        <div className="panel-heading"><h2>Dining area</h2></div>
        {tables.length ? (
          <div className="restaurant-table-grid">
            {tables.map((table) => {
              const Tag = onSelect ? "button" : "div";
              const StatusIcon = table.status === "available" ? CheckCircle2 : Clock3;
              return (
                <Tag
                  key={table.id}
                  className={`restaurant-table ${table.status}`}
                  {...(onSelect && { type: "button", onClick: () => onSelect(table.id) })}
                >
                  <Armchair size={26} aria-hidden="true" />
                  <strong>{table.name}</strong>
                  <span>{table.area} · {table.capacity} seats</span>
                  <span className={`table-status ${table.status}`}>
                    <StatusIcon size={14} aria-hidden="true" /> {table.status}
                  </span>
                  {queuedTables?.has(table.id) ? <span>Awaiting sync</span>
                    : drafts[table.id]?.items.length > 0 && <span>Draft order</span>}
                </Tag>
              );
            })}
          </div>
        ) : (
          <div className="module-empty">
            <LayoutGrid size={36} />
            <h3>{fromCache ? "No cached tables" : "No dining tables yet"}</h3>
            <p>{fromCache ? "Connect to Firebase to load the dining area." : "An administrator can enable tables from Table management."}</p>
          </div>
        )}
      </section>
    </>
  );
}
