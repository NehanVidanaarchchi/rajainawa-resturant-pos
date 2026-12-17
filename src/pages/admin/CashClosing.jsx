import useConfirm from "../../hooks/useConfirm";
import { useEffect, useRef, useState } from "react";

import {
  Wallet,
  LockKeyhole,
  CheckCircle2,
} from "lucide-react";

import toast from "react-hot-toast";
import { loadOpeningBalance } from "../../services/restaurantFinanceService";

import { useAuth } from "../../context/useAuth";

import useNetwork from "../../hooks/useNetwork";
import useSyncQueue from "../../hooks/useSyncQueue";
import { db } from "../../config/firebase";
import { isUnresolved, localOrderRecords } from "../../services/offlineOrderService";

import useSalesReport from
  "../../hooks/useSalesReport";

import useRestaurantCollection from
  "../../hooks/useRestaurantCollection";

import {
  closeCashDay,
} from "../../services/reportService";

import {
  getBusinessDate,
} from "../../utils/businessDate";

import {
  formatCurrency,
  toCents,
} from "../../utils/currency";

import "../../styles/management.css";
import "../../styles/reports.css";

export default function CashClosing() {
  const confirm = useConfirm();
  const { profile, user } = useAuth();
  const isOnline = useNetwork();
  const queue = useSyncQueue({ restaurantWide: true });
  const hasUnresolvedOrders = queue.records.some(isUnresolved);

  const [date, setDate] =
    useState(() => getBusinessDate());

  const [openingCash, setOpeningCash] =
    useState("");

  const [openingRecord, setOpeningRecord] = useState(null);
  const openingVerified = openingRecord?.day === date;
  const openingSaved = openingVerified && Boolean(openingRecord.data);

  useEffect(() => {
    if (!date || !isOnline) return;
    let current = true;
    loadOpeningBalance(profile.restaurantId, date).then((data) => {
      if (!current) return;
      setOpeningRecord({ day: date, data });
      if (data) setOpeningCash(String(data.amountCents / 100));
    }).catch((error) => { if (current) toast.error(error.message); });
    return () => { current = false; };
  }, [date, isOnline, profile.restaurantId]);

  const [countedCash, setCountedCash] =
    useState("");

  const [otherCashOut, setOtherCashOut] =
    useState("0");

  const [notes, setNotes] =
    useState("");

  const [saving, setSaving] =
    useState(false);
  const busy = useRef(false);

  const {
    data: closings,
    loading: closingsLoading,
    error: closingsError,
    fromCache: closingsCached,
  } = useRestaurantCollection(
    profile?.restaurantId,
    "cashClosings"
  );

  const {
    report,
    loading,
    errors,
    fromCache,
  } = useSalesReport(
    profile?.restaurantId,
    date,
    date,
    true
  );

  const existing = closings.find(
    (item) => item.id === date
  );

  const cashSales =
    report?.paymentMethods.find(
      (item) => item.method === "cash"
    )?.total || 0;

  const valid =
    Boolean(openingCash && countedCash) &&
    [openingCash, countedCash, otherCashOut]
      .every((value) =>
        Number.isFinite(Number(value)) &&
        Number(value) >= 0
      );

  const canClose =
    isOnline &&
    valid &&
    openingVerified &&
    !saving &&
    !loading &&
    !closingsLoading &&
    !fromCache &&
    !closingsCached &&
    !closingsError &&
    errors.length === 0 &&
    !existing &&
    !queue.loading &&
    !queue.error &&
    !hasUnresolvedOrders;

  async function handleClose(event) {
    event.preventDefault();

    if (!canClose || busy.current) return;

    const confirmed = await confirm({ title: "Confirm action", message: "Confirm that all customer bills, cash expenses " +
      "and offline orders have been reconciled. " +
      "Closing prevents further payments and expenses " +
      "for this business date. Continue?" });

    if (!confirmed) return;

    busy.current = true;
    try {
      setSaving(true);
      const scope = { projectId: db.app.options.projectId, restaurantId: profile.restaurantId };
      if (await localOrderRecords(scope).filter(isUnresolved).first()) {
        throw new Error("Resolve queued orders on this device before closing the register.");
      }

      const result = await closeCashDay({
        businessDate: date,
        openingCash: Number(openingCash),
        countedCash: Number(countedCash),
        otherCashOut: Number(otherCashOut),
        notes,
        expectedRestaurantId: scope.restaurantId,
        expectedUserId: user.uid,
      });

      toast.success(
        result.alreadyClosed
          ? "This day was already closed."
          : "Cash register successfully closed."
      );

    } catch (error) {
      toast.error(
        error.message ||
        "Closing status uncertain. Check closing history."
      );

    } finally {
      busy.current = false;
      setSaving(false);
    }
  }

  const cashExpenses = report?.cashExpenses ?? 0;
  const expected = (
    toCents(Number(openingCash || 0)) +
    toCents(cashSales) -
    toCents(cashExpenses) -
    toCents(Number(otherCashOut || 0))
  ) / 100;

  return (
    <section className="management-page">

      <div className="page-heading">
        <div>
          <span className="page-eyebrow">
            FINANCIAL MANAGEMENT
          </span>

          <h1>Daily cash closing</h1>

          <p>
            Reconcile the restaurant cash register.
          </p>
        </div>
      </div>

      {(closingsError || errors.length > 0) && (
        <div className="management-error">
          {closingsError || errors.join(" · ")}
        </div>
      )}
      {(queue.error || hasUnresolvedOrders) && (
        <p className="management-error" role="alert">
          {queue.error || "Resolve all queued orders on this device before closing the register."}
        </p>
      )}

      <article className="dashboard-panel">

        <label className="management-field">
          <span>Business date</span>

          <input
            type="date"
            required
            max={getBusinessDate()}
            value={date}
            disabled={saving}
            onChange={(e) => {
              setDate(e.target.value);
              setOpeningRecord(null);
              setOpeningCash("");
              setCountedCash("");
              setOtherCashOut("0");
              setNotes("");
            }}
          />
        </label>

      </article>

      {existing ? (
        <article className="dashboard-panel">

          <div className="cash-closed-title">
            <CheckCircle2 size={28} />
            <h2>Register closed</h2>
          </div>

          {[
            ["Opening cash", existing.openingCash],
            ["Cash sales", existing.cashSales],
            ["Cash expenses", existing.cashExpenses],
            ["Other cash outflows", existing.otherCashOut],
            ["Expected cash", existing.expectedCash],
            ["Counted cash", existing.countedCash],
            ["Difference", existing.difference],
          ].map(([label, value]) => (
            <div
              className="report-value-row"
              key={label}
            >
              <span>{label}</span>
              <strong>
                {formatCurrency(value)}
              </strong>
            </div>
          ))}

          <p>Closed by: {existing.staffName}</p>

        </article>
      ) : (
        <form
          className="dashboard-panel report-fieldset"
          onSubmit={handleClose}
        >

          <div className="panel-heading">
            <h2>Register reconciliation</h2>
            <Wallet size={24} />
          </div>

          <label className="management-field">
            <span>Opening cash (LKR)</span>

            <input
              type="number"
              required
              min="0"
              step="0.01"
              disabled={saving}
              value={openingCash}
              readOnly={openingSaved}
              onChange={(e) =>
                setOpeningCash(e.target.value)
              }
            />
          </label>

          <div className="report-value-row">
            <span>Recorded cash sales</span>

            <strong>
              {loading || errors.length
                ? "—"
                : formatCurrency(cashSales)}
            </strong>
          </div>

          <label className="management-field">
            <span>Other cash outflows (LKR)</span>

            <input
              type="number"
              min="0"
              step="0.01"
              value={otherCashOut}
              disabled={saving}
              onChange={(e) =>
                setOtherCashOut(e.target.value)
              }
            />
          </label>

          <div className="cash-summary">

            <span>
              Expected cash
            </span>

            <h2>
              {loading || errors.length
                ? "—"
                : formatCurrency(expected)}
            </h2>

            <p>
              Recorded cash expenses: {formatCurrency(cashExpenses)}
            </p>
            {valid && !loading && !errors.length && (
              <p>Difference: {formatCurrency((toCents(Number(countedCash)) - toCents(expected)) / 100)}</p>
            )}

          </div>

          <label className="management-field">
            <span>Actual counted cash (LKR)</span>

            <input
              type="number"
              required
              min="0"
              step="0.01"
              disabled={saving}
              value={countedCash}
              onChange={(e) =>
                setCountedCash(e.target.value)
              }
            />
          </label>

          <label className="management-field">
            <span>Closing notes</span>

            <textarea
              rows={3}
              maxLength={500}
              disabled={saving}
              value={notes}
              onChange={(e) =>
                setNotes(e.target.value)
              }
            />
          </label>

          <button
            className="management-primary"
            type="submit"
            disabled={!canClose}
          >
            <LockKeyhole size={19} />

            {saving
              ? "Closing register..."
              : "Confirm cash closing"}
          </button>

        </form>
      )}

      <article className="dashboard-panel">

        <div className="panel-heading">
          <h2>Closing history</h2>
        </div>

        <div className="management-table-wrapper">

          <table className="management-table">

            <thead>
              <tr>
                <th>Date</th>
                <th>Expected</th>
                <th>Counted</th>
                <th>Difference</th>
                <th>Staff</th>
              </tr>
            </thead>

            <tbody>

              {[...closings]
                .sort((a, b) =>
                  b.businessDate.localeCompare(
                    a.businessDate
                  )
                )
                .map((item) => (
                  <tr key={item.id}>

                    <td>{item.businessDate}</td>

                    <td>
                      {formatCurrency(item.expectedCash)}
                    </td>

                    <td>
                      {formatCurrency(item.countedCash)}
                    </td>

                    <td
                      className={
                        item.difference < 0
                          ? "report-negative"
                          : "report-positive"
                      }
                    >
                      {formatCurrency(item.difference)}
                    </td>

                    <td>{item.staffName}</td>

                  </tr>
                ))}

            </tbody>

          </table>

        </div>

      </article>

    </section>
  );
}
