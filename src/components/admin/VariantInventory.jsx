import { useState } from "react";
import toast from "react-hot-toast";
import ManagementDialog from "../ManagementDialog";
import useVariantInventory from "../../hooks/useVariantInventory";
import useRestaurantCollection from "../../hooks/useRestaurantCollection";
import { adjustVariantStock, variantStockId } from "../../services/variantStockService";

export default function VariantInventory({ restaurantId, uid, online }) {
  const products = useRestaurantCollection(restaurantId, "products");
  const { records, loading, error } = useVariantInventory(restaurantId);
  const [selected, setSelected] = useState(null);
  const [delta, setDelta] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);
  const quantities = new Map(records.map(({ id, quantity }) => [id, quantity]));

  async function save(event) {
    event.preventDefault();
    if (saving || !online) return;
    setSaving(true);
    try {
      await adjustVariantStock({ restaurantId, uid, ...selected, delta: Number(delta), reason });
      setSelected(null);
      toast.success("Stock adjustment recorded.");
    } catch (error) {
      toast.error(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dashboard-panel">
      <div className="panel-heading"><h2>Product size stock</h2></div>
      {(error || products.error) && <p role="alert" className="management-error">{error || products.error}</p>}
      {(loading || products.loading) && <p role="status">Loading product sizes…</p>}
      {!loading && !products.loading && !error && !products.error && (
        <div className="management-table-scroll">
          <table className="management-table">
            <thead><tr><th scope="col">Product</th><th scope="col">Size</th><th scope="col">Balance</th><th scope="col">Action</th></tr></thead>
            <tbody>
              {products.data.filter((product) => !product.archived).flatMap((product) =>
                (product.variants ?? []).map((variant) => {
                  const id = variantStockId(product.id, variant.id ?? variant.name.toLowerCase());
                  return (
                    <tr key={id}>
                      <td>{product.name}</td><td>{variant.name}</td><td>{quantities.get(id) ?? "Untracked"}</td>
                      <td><button type="button" className="management-secondary" disabled={!online}
                        aria-label={`Adjust stock for ${product.name}, ${variant.name}`}
                        onClick={() => { setDelta(""); setReason(""); setSelected({ product, variant }); }}>
                        Adjust stock
                      </button></td>
                    </tr>
                  );
                }),
              )}
            </tbody>
          </table>
        </div>
      )}
      {selected && (
        <ManagementDialog label="Adjust product stock" busy={saving} onClose={() => setSelected(null)}>
          <form onSubmit={save}>
            <header className="management-modal-header"><h2>Adjust product stock</h2></header>
            <div className="management-modal-body">
              <p>{selected.product.name} · {selected.variant.name}</p>
              <label className="management-field">
                <span>Units to add or remove</span>
                <input type="number" step="1" required value={delta} onChange={(event) => setDelta(event.target.value)} />
              </label>
              <label className="management-field">
                <span>Reason</span>
                <input required maxLength={200} value={reason} onChange={(event) => setReason(event.target.value)} />
              </label>
            </div>
            <footer className="management-modal-footer">
              <button type="button" className="management-secondary" disabled={saving} onClick={() => setSelected(null)}>Cancel</button>
              <button type="submit" className="management-primary" disabled={saving || !online}>Save adjustment</button>
            </footer>
          </form>
        </ManagementDialog>
      )}
    </section>
  );
}
