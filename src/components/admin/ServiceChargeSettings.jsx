import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { getServiceChargeSettings, saveServiceChargeSettings } from "../../services/serviceChargeService";
import { formatCurrency } from "../../utils/currency";
import "../../styles/service-charge.css";

export default function ServiceChargeSettings({ restaurantId, isOnline }) {
  const [settings, setSettings] = useState(null);
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    if (!isOnline) return;
    let active = true;
    getServiceChargeSettings(restaurantId).then(({ enabled, rateBps }) => {
      if (active) {
        setSettings({ enabled, percentage: String(rateBps / 100) });
        setError("");
      }
    }).catch(() => { if (active) setError("Service charge settings could not be loaded."); });
    return () => { active = false; };
  }, [restaurantId, isOnline, revision]);

  async function save(event) {
    event.preventDefault();
    if (!isOnline || saving || !settings) return;
    setSaving(true);
    setError("");
    try {
      await saveServiceChargeSettings(restaurantId, settings.enabled, settings.percentage);
      toast.success("Service charge settings saved.");
    } catch (err) {
      setError(err.message || "Could not save service charge settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="dashboard-panel" aria-labelledby="service-charge-heading">
      <div className="panel-heading"><h2 id="service-charge-heading">Service charge</h2></div>
      {error && <p className="management-error" role="alert">{error}</p>}
      {!settings && error && <button type="button" className="management-secondary"
        onClick={() => setRevision((value) => value + 1)}>Retry</button>}
      {!settings && !error && <p className="management-notice">{isOnline ? "Loading settings…" : "Connect to load settings."}</p>}
      {settings && (
        <form className="service-charge-form" onSubmit={save}>
          <label className="management-check">
            <input type="checkbox" checked={settings.enabled} disabled={!isOnline || saving}
              onChange={(event) => setSettings({ ...settings, enabled: event.target.checked })} />
            Enable optional service charge at checkout
          </label>
          <label className="management-field">
            <span>Service charge percentage</span>
            <input type="number" min="0" max="100" step="0.01" required value={settings.percentage}
              disabled={!isOnline || saving}
              onChange={(event) => setSettings({ ...settings, percentage: event.target.value })} />
          </label>
          <p className="payment-help">On {formatCurrency(1000)} of eligible food, the charge is{" "}
            <strong>{formatCurrency(settings.enabled ? Number(settings.percentage) * 10 : 0)}</strong>.
          </p>
          <button type="submit" className="management-primary" disabled={!isOnline || saving}>
            {saving ? "Saving…" : "Save service charge"}
          </button>
        </form>
      )}
    </section>
  );
}
