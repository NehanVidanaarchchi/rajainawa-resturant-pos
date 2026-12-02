import { useRef, useState } from "react";

import {
  Plus,
  ReceiptText,
  X,
  Search,
} from "lucide-react";

import toast from "react-hot-toast";

import { useAuth } from "../../context/useAuth";
import { db } from "../../config/firebase";

import useNetwork from "../../hooks/useNetwork";

import useRestaurantCollection from
  "../../hooks/useRestaurantCollection";

import {
  createExpense,
} from "../../services/reportService";

import {
  getBusinessDate,
} from "../../utils/businessDate";

import {
  formatCurrency,
  toCents,
} from "../../utils/currency";

import ManagementDialog from "../../components/ManagementDialog";
import "../../styles/management.css";
import "../../styles/reports.css";

const categories = [
  ["electricity", "Electricity"],
  ["water", "Water"],
  ["gas", "Cooking gas"],
  ["salary", "Staff salaries"],
  ["rent", "Rent"],
  ["transport", "Transport"],
  ["maintenance", "Maintenance"],
  ["cleaning", "Cleaning"],
  ["other", "Other"],
];

function emptyForm() {
  return {
    title: "",
    category: "other",
    amount: "",
    paymentMethod: "cash",
    businessDate: getBusinessDate(),
    notes: "",
  };
}

export default function Expenses() {
  const { profile, user } = useAuth();
  const storageKey = JSON.stringify(["expense", db.app.options.projectId, profile.restaurantId, user.uid]);
  return <ExpenseLedger key={storageKey} storageKey={storageKey} profile={profile} userId={user.uid} />;
}

function ExpenseLedger({ profile, userId, storageKey }) {
  const isOnline = useNetwork();

  const {
    data: expenses,
    loading,
    error,
    fromCache,
  } = useRestaurantCollection(
    profile?.restaurantId,
    "expenses"
  );

  const [pending, setPending] = useState(() => {
    try {
      return JSON.parse(
        localStorage.getItem(storageKey) || "null"
      );
    } catch {
      return null;
    }
  });

  const [open, setOpen] = useState(
    Boolean(pending)
  );

  const [form, setForm] = useState(
    pending || emptyForm()
  );

  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const busy = useRef(false);

  function change(key, value) {
    if (pending || saving) return;

    setForm((old) => ({
      ...old,
      [key]: value,
    }));
  }

  async function handleSave(event) {
    event.preventDefault();

    if (!isOnline || busy.current) return;

    if (
      !form.title.trim() ||
      !Number.isFinite(Number(form.amount)) ||
      Number(form.amount) <= 0
    ) {
      return toast.error(
        "Enter valid expense details."
      );
    }

    busy.current = true;
    try {
      setSaving(true);
      const existing = JSON.parse(localStorage.getItem(storageKey) || "null");
      const payload = existing ?? pending ?? {
        ...form,
        amount: Number(form.amount),
        expectedRestaurantId: profile.restaurantId,
        expectedUserId: userId,
        requestId: Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) =>
          byte.toString(16).padStart(2, "0"),
        ).join(""),
      };
      if (existing && existing.requestId !== pending?.requestId) {
        setForm(existing);
        setPending(existing);
        toast.error("An expense is already saved in another tab. Review it before retrying.");
        return;
      }

      localStorage.setItem(
        storageKey,
        JSON.stringify(payload)
      );

      setPending(payload);

      await createExpense(payload);

      localStorage.removeItem(storageKey);

      setPending(null);
      setOpen(false);
      setForm(emptyForm());

      toast.success("Expense recorded.");

    } catch (error) {
      const rejected = [
        "functions/invalid-argument",
        "functions/permission-denied",
        "functions/failed-precondition",
        "functions/unauthenticated",
      ].includes(error.code);

      if (rejected && !pending) {
        try {
          localStorage.removeItem(storageKey);
          setPending(null);
        } catch { /* Keep the saved request available for recovery. */ }
      }

      toast.error(
        error.message ||
        "Unable to confirm expense. Retry the same request."
      );

    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const recorded = expenses.filter(
    (item) => item.status === "recorded"
  );

  const today = getBusinessDate();

  const todayTotal = recorded
    .filter((item) => item.businessDate === today)
    .reduce(
      (sum, item) => sum + toCents(item.amount),
      0
    ) / 100;

  const monthTotal = recorded
    .filter((item) =>
      item.businessDate?.startsWith(today.slice(0, 7))
    )
    .reduce(
      (sum, item) => sum + toCents(item.amount),
      0
    ) / 100;

  const filtered = recorded
    .filter((item) =>
      [
        item.title,
        item.category,
        item.staffName,
      ].some((value) =>
        String(value || "")
          .toLowerCase()
          .includes(search.toLowerCase())
      )
    )
    .sort((a, b) =>
      b.businessDate.localeCompare(a.businessDate)
    );

  return (
    <section className="management-page">

      <div className="page-heading">
        <div>
          <span className="page-eyebrow">
            EXPENSE MANAGEMENT
          </span>

          <h1>Expenses</h1>
          <p>Track restaurant operating expenses.</p>
        </div>

        <button
          type="button"
          className="management-primary"
          disabled={!isOnline}
          onClick={() => {
            setForm(pending || emptyForm());
            setOpen(true);
          }}
        >
          <Plus size={18} />
          {pending ? "Resume expense" : "Add expense"}
        </button>
      </div>

      {error && (
        <div className="management-error">{error}</div>
      )}

      {fromCache && (
        <div className="management-notice">
          Showing cached expenses.
        </div>
      )}

      <div className="report-summary">

        <article className="dashboard-stat">
          <span>Today's expenses</span>
          <h2>
            {loading || error
              ? "—"
              : formatCurrency(todayTotal)}
          </h2>
        </article>

        <article className="dashboard-stat">
          <span>This month's expenses</span>
          <h2>
            {loading || error
              ? "—"
              : formatCurrency(monthTotal)}
          </h2>
        </article>

      </div>

      <div className="management-toolbar">

        <div className="management-search">
          <Search size={19} />

          <input
            placeholder="Search expenses..."
            value={search}
            onChange={(e) =>
              setSearch(e.target.value)
            }
          />
        </div>

      </div>

      <article className="dashboard-panel">

        <div className="panel-heading">
          <h2>Expense history</h2>
          <ReceiptText size={22} />
        </div>

        {loading ? (
          <p>Loading expenses...</p>
        ) : error ? null : (
          <div className="management-table-wrapper">

            <table className="management-table">

              <thead>
                <tr>
                  <th>Date</th>
                  <th>Expense</th>
                  <th>Category</th>
                  <th>Method</th>
                  <th>Amount</th>
                  <th>Staff</th>
                </tr>
              </thead>

              <tbody>

                {filtered.map((item) => (
                  <tr key={item.id}>
                    <td>{item.businessDate}</td>
                    <td>{item.title}</td>
                    <td>{item.category}</td>
                    <td>{item.paymentMethod}</td>
                    <td>
                      {formatCurrency(item.amount)}
                    </td>
                    <td>{item.staffName}</td>
                  </tr>
                ))}

                {!filtered.length && (
                  <tr>
                    <td colSpan={6}>
                      No expenses recorded.
                    </td>
                  </tr>
                )}

              </tbody>

            </table>

          </div>
        )}

      </article>

      {open && (
        <ManagementDialog label="Record expense" busy={saving} onClose={() => setOpen(false)}>

            <div className="management-modal-header">

              <h2>Record expense</h2>

              <button
                className="modal-close"
                disabled={saving}
                onClick={() => setOpen(false)}
              >
                <X size={21} />
              </button>

            </div>

            <form
              className="expense-form"
              onSubmit={handleSave}
            >

              {pending && (
                <div className="management-notice">
                  Saved submission. Retry without
                  changing the expense details.
                </div>
              )}

              <fieldset
                className="report-fieldset"
                disabled={saving || Boolean(pending)}
              >

                <label className="management-field">
                  <span>Expense title</span>
                  <input
                    required
                    maxLength={150}
                    value={form.title}
                    onChange={(e) =>
                      change("title", e.target.value)
                    }
                  />
                </label>

                <label className="management-field">
                  <span>Category</span>

                  <select
                    value={form.category}
                    onChange={(e) =>
                      change("category", e.target.value)
                    }
                  >
                    {categories.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="management-field">
                  <span>Amount (LKR)</span>

                  <input
                    type="number"
                    required
                    min="0.01"
                    step="0.01"
                    value={form.amount}
                    onChange={(e) =>
                      change("amount", e.target.value)
                    }
                  />
                </label>

                <label className="management-field">
                  <span>Payment method</span>

                  <select
                    value={form.paymentMethod}
                    onChange={(e) =>
                      change("paymentMethod", e.target.value)
                    }
                  >
                    <option value="cash">Cash</option>
                    <option value="card">Card</option>
                    <option value="transfer">Bank transfer</option>
                  </select>
                </label>

                <label className="management-field">
                  <span>Expense date</span>

                  <input
                    type="date"
                    required
                    max={today}
                    value={form.businessDate}
                    onChange={(e) =>
                      change("businessDate", e.target.value)
                    }
                  />
                </label>

                <label className="management-field">
                  <span>Notes</span>

                  <textarea
                    rows={3}
                    maxLength={500}
                    value={form.notes}
                    onChange={(e) =>
                      change("notes", e.target.value)
                    }
                  />
                </label>

              </fieldset>

              <button
                className="management-primary"
                type="submit"
                disabled={saving || !isOnline}
              >
                {saving
                  ? "Saving..."
                  : pending
                  ? "Retry same expense"
                  : "Save expense"}
              </button>

            </form>
        </ManagementDialog>
      )}

    </section>
  );
}
