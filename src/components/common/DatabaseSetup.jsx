import { useEffect, useState } from "react";
import { CheckCircle2, Database } from "lucide-react";
import toast from "react-hot-toast";
import { useAuth } from "../../context/useAuth";
import useNetwork from "../../hooks/useNetwork";
import { checkRestaurantSetup, initializeRestaurant } from "../../services/restaurantService";
import "../../styles/database.css";

export default function DatabaseSetup() {
  const { profile, user } = useAuth();
  const isOnline = useNetwork();
  const [status, setStatus] = useState("checking");
  const [checkingAttempt, setCheckingAttempt] = useState(0);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const restaurantId = profile.restaurantId;

  useEffect(() => {
    if (!isOnline) return;
    let active = true;
    checkRestaurantSetup(restaurantId).then((ready) => {
      if (active) setStatus(ready ? "ready" : "required");
    }).catch((err) => {
      if (!active) return;
      setError(err.code === "permission-denied"
        ? "Access denied. Check that the restaurant setup rules are published."
        : "Could not check restaurant setup. Check your connection and retry.");
      setStatus("error");
    });
    return () => { active = false; };
  }, [restaurantId, isOnline, checkingAttempt]);

  async function runSetup() {
    if (busy || !isOnline || profile.role !== "admin" || !user?.uid) return;
    setBusy(true);
    setError("");
    try {
      const { createdTables } = await initializeRestaurant(restaurantId, user.uid);
      setStatus("ready");
      toast.success(createdTables ? `Created ${createdTables} dining tables.` : "Restaurant database is ready.");
    } catch (err) {
      setError(err.code === "permission-denied"
        ? "Access denied. Check that the restaurant setup rules are published."
        : "Restaurant setup did not finish. Check your connection and retry.");
    } finally {
      setBusy(false);
    }
  }

  if (!isOnline) return <p className="database-notice" role="status">Restaurant setup requires an internet connection.</p>;
  if (status === "checking") return <p className="database-notice" role="status">Checking restaurant database…</p>;

  const ready = status === "ready";
  const Icon = ready ? CheckCircle2 : Database;
  return (
    <section className="database-setup">
      <Icon size={26} />
      <div>
        <h2>{ready ? "Restaurant database ready" : "Initialize your restaurant"}</h2>
        <p>{ready ? "Manage your dining area from Tables." : "Create the restaurant settings and 15 starter tables."}</p>
        {error && <p className="database-error" role="alert">{error}</p>}
      </div>
      {status === "error" ? (
        <button type="button" onClick={() => {
          setError("");
          setStatus("checking");
          setCheckingAttempt((attempt) => attempt + 1);
        }}>Check again</button>
      ) : !ready && (
        <button type="button" disabled={busy} onClick={runSetup}>
          {busy ? "Working…" : "Initialize restaurant database"}
        </button>
      )}
    </section>
  );
}
