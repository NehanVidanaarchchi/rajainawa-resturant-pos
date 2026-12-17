import useVariantInventory from "../../hooks/useVariantInventory";

export default function VariantStockHistory({ restaurantId }) {
  const { records, loading, error } = useVariantInventory(restaurantId, true);

  return (
    <section className="dashboard-panel">
      <div className="panel-heading"><h2>Recent product size movements</h2></div>
      {loading && <p role="status">Loading stock movements…</p>}
      {error && <p role="alert" className="management-error">{error}</p>}
      {!loading && !error && !records.length && <p>No product size movements recorded.</p>}
      {records.length > 0 && (
        <div className="management-table-scroll">
          <table className="management-table">
            <thead><tr>
              <th scope="col">Product</th><th scope="col">Size</th><th scope="col">Change</th>
              <th scope="col">Balance</th><th scope="col">Reason</th><th scope="col">Date</th>
            </tr></thead>
            <tbody>
              {records.map((movement) => (
                <tr key={movement.id}>
                  <td>{movement.productName}</td><td>{movement.variantName}</td>
                  <td>{movement.delta > 0 ? "+" : ""}{movement.delta}</td>
                  <td>{movement.quantity}</td><td>{movement.reason}</td>
                  <td>{movement.createdAt?.toDate().toLocaleString("en-LK", { timeZone: "Asia/Colombo" }) ?? "Pending"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
