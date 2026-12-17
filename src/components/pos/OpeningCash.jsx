import { useEffect, useState } from "react";
import { useAuth } from "../../context/useAuth";
import { loadOpeningBalance, saveOpeningBalance } from "../../services/restaurantFinanceService";
import { getBusinessDate } from "../../utils/businessDate";
import { formatCurrency } from "../../utils/currency";

export default function OpeningCash({ restaurantId, isOnline }) {
  const { user } = useAuth();
  const day = getBusinessDate();
  const [record, setRecord] = useState(null);
  const [amount, setAmount] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [loadAttempt, setLoadAttempt] = useState(0);
  const loaded = record?.day === day;

  useEffect(() => {
    if (!isOnline) return;
    let current = true;
    loadOpeningBalance(restaurantId, day).then((data) => {
      if (current) setRecord({ day, data });
    }).catch((err) => { if (current) setError(err.message); });
    return () => { current = false; };
  }, [restaurantId, day, isOnline, loadAttempt]);

  async function save(event) {
    event.preventDefault();
    if (!isOnline || !loaded || saving || record.data) return;
    setSaving(true);
    setError("");
    try {
      const data = await saveOpeningBalance(restaurantId, user.uid, day, amount);
      setRecord({ day, data });
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="management-card">
      <summary>Opening cash</summary>
      {error && <p role="alert">{error}</p>}
      {!loaded && !isOnline && <p role="status">Connect to load the opening balance.</p>}
      {!loaded && isOnline && !error && <p role="status">Loading the opening balance…</p>}
      {!loaded && isOnline && error && (
        <button type="button" className="management-secondary" onClick={() => {
          setError("");
          setLoadAttempt((attempt) => attempt + 1);
        }}>Retry loading opening balance</button>
      )}
      {loaded && record.data ? (
        <p role="status">{formatCurrency(record.data.amountCents / 100)} saved for {day}</p>
      ) : (
        <form className="online-payment-form" onSubmit={save}>
          <label className="management-field">
            Opening balance (LKR)
            <input type="number" min="0" step="0.01" required value={amount}
              disabled={!loaded || !isOnline || saving} onChange={(event) => setAmount(event.target.value)} />
          </label>
          <button type="submit" className="management-primary" disabled={!loaded || !isOnline || saving}>
            {saving ? "Saving…" : "Save opening balance"}
          </button>
        </form>
      )}
    </details>
  );
}
