import { useEffect, useState } from "react";
import { bankFields, loadBankDetails, saveBankDetails } from "../../services/restaurantFinanceService";

export default function OnlinePaymentDetails({ restaurantId, isOnline }) {
  const [form, setForm] = useState({});
  const [loaded, setLoaded] = useState(false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState(null);
  const [loadAttempt, setLoadAttempt] = useState(0);

  useEffect(() => {
    if (!isOnline) return;
    let current = true;
    loadBankDetails(restaurantId).then((details) => {
      if (!current) return;
      setForm(details ?? {});
      setLoaded(true);
      setFeedback(null);
    }).catch((error) => {
      if (current) setFeedback({ error: true, message: error.message });
    });
    return () => { current = false; };
  }, [restaurantId, isOnline, loadAttempt]);

  async function save(event) {
    event.preventDefault();
    if (saving || !loaded || !isOnline) return;
    setSaving(true);
    setFeedback(null);
    try {
      await saveBankDetails(restaurantId, form);
      setFeedback({ message: "Bank details saved." });
    } catch (error) {
      setFeedback({ error: true, message: error.message });
    } finally {
      setSaving(false);
    }
  }

  return (
    <details className="management-card">
      <summary>Online Payment Details</summary>
      <form className="online-payment-form" onSubmit={save}>
        {!isOnline && <p role="status">Connect to manage bank details.</p>}
        {isOnline && !loaded && !feedback && <p role="status">Loading bank details…</p>}
        {bankFields.map(([key, label, limit]) => (
          <label className="management-field" key={key}>
            {label}
            <input required maxLength={limit} value={form[key] ?? ""}
              disabled={!loaded || !isOnline || saving}
              onChange={(event) => setForm({ ...form, [key]: event.target.value })} />
          </label>
        ))}
        {feedback && <p role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
        {!loaded && isOnline && feedback?.error && (
          <button type="button" className="management-secondary" onClick={() => {
            setFeedback(null);
            setLoadAttempt((attempt) => attempt + 1);
          }}>Retry loading bank details</button>
        )}
        <button type="submit" className="management-primary" disabled={!loaded || !isOnline || saving}>
          {saving ? "Saving…" : "Save bank details"}
        </button>
      </form>
    </details>
  );
}
