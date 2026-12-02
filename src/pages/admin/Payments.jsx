import { useEffect, useState } from "react";

import {
  Wallet,
  Banknote,
  CreditCard,
  Landmark,
  Search,
  ReceiptText,
  LoaderCircle,
  Printer,
} from "lucide-react";

import {
  useAuth,
} from "../../context/useAuth";

import useRestaurantCollection from
  "../../hooks/useRestaurantCollection";

import {
  formatCurrency,
  toCents,
} from "../../utils/currency";

import "../../styles/management.css";
import "../../styles/payment.css";
import { toMilliseconds } from "../../utils/timeUtils";
import ReceiptModal from "../../components/pos/ReceiptModal";

function getBusinessDate(timestamp) {
  const time = toMilliseconds(timestamp);
  if (time === null) return "";
  const date = new Date(time);

  const parts = new Intl.DateTimeFormat(
    "en-GB",
    {
      timeZone: "Asia/Colombo",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }
  ).formatToParts(date);

  const values = Object.fromEntries(
    parts.map((part) => [
      part.type,
      part.value,
    ])
  );

  return `${values.year}-${values.month}-${values.day}`;
}

function formatPaymentDate(timestamp) {
  const time = toMilliseconds(timestamp);
  if (time === null) return "—";
  const date = new Date(time);

  return date.toLocaleString("en-GB", {
    timeZone: "Asia/Colombo",
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export default function Payments() {
  const { profile } = useAuth();

  const {
    data: payments,
    loading,
    error,
    fromCache,
  } = useRestaurantCollection(
    profile?.restaurantId,
    "payments"
  );

  const [search, setSearch] =
    useState("");

  const [methodFilter, setMethodFilter] =
    useState("all");

  const [dateFilter, setDateFilter] =
    useState("");
  const [now, setNow] = useState(() => Date.now());
  const [receiptId, setReceiptId] = useState(null);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(timer);
  }, []);

  const completedPayments =
    payments.filter(
      (payment) =>
        payment.status === "completed"
    );

  const today = getBusinessDate(now);

  const todayPayments =
    completedPayments.filter(
      (payment) =>
        getBusinessDate(
          payment.createdAt
        ) === today
    );

  function sumPayments(records) {
    return records.reduce(
      (sum, payment) =>
        sum + toCents(payment.total),
      0
    ) / 100;
  }

  const stats = [
    {
      label: "Today's revenue",
      value: sumPayments(
        todayPayments
      ),
      icon: Wallet,
    },
    {
      label: "Today's cash",
      value: sumPayments(
        todayPayments.filter(
          (p) => p.paymentMethod === "cash"
        )
      ),
      icon: Banknote,
    },
    {
      label: "Today's card",
      value: sumPayments(
        todayPayments.filter(
          (p) => p.paymentMethod === "card"
        )
      ),
      icon: CreditCard,
    },
    {
      label: "Today's transfers",
      value: sumPayments(
        todayPayments.filter(
          (p) => p.paymentMethod === "transfer"
        )
      ),
      icon: Landmark,
    },
  ];

  const filteredPayments =
    completedPayments
      .filter((payment) => {
        const text =
          search.trim().toLowerCase();

        const matchesSearch = [
          payment.receiptNumber,
          payment.orderNumber,
          payment.tableName,
          payment.cashierName,
          payment.reference,
        ].some((value) =>
          String(value || "")
            .toLowerCase()
            .includes(text)
        );

        const matchesMethod =
          methodFilter === "all" ||
          payment.paymentMethod ===
            methodFilter;

        const matchesDate =
          !dateFilter ||
          getBusinessDate(
            payment.createdAt
          ) === dateFilter;

        return (
          matchesSearch &&
          matchesMethod &&
          matchesDate
        );
      });

  return (
    <section className="management-page">

      <div className="page-heading">
        <div>
          <span className="page-eyebrow">
            FINANCIAL MANAGEMENT
          </span>

          <h1>Payments</h1>

          <p>
            Monitor completed restaurant
            transactions.
          </p>
        </div>
      </div>

      {fromCache && (
        <div className="management-notice">
          Showing cached payment records.
          Revenue figures may not be current.
        </div>
      )}

      {error && (
        <div className="management-error">
          Unable to load payments: {error}
        </div>
      )}

      <div className="dashboard-stats">

        {stats.map((stat) => (
          <article
            className="dashboard-stat"
            key={stat.label}
          >
            <div className="stat-top">
              <span>{stat.label}</span>

              <stat.icon size={21} />
            </div>

            <h2 className="payment-stat-value">
              {loading || error
                ? "—"
                : formatCurrency(stat.value)}
            </h2>

          </article>
        ))}

      </div>

      <div className="management-toolbar payment-toolbar">

        <div className="management-search">
          <Search size={19} />

          <input
            aria-label="Search payments"
            placeholder="Search receipt, order or cashier..."
            value={search}
            onChange={(e) =>
              setSearch(e.target.value)
            }
          />
        </div>

        <select
          className="management-select"
          aria-label="Filter by payment method"
          value={methodFilter}
          onChange={(e) =>
            setMethodFilter(e.target.value)
          }
        >
          <option value="all">
            All methods
          </option>

          <option value="cash">
            Cash
          </option>

          <option value="card">
            Card
          </option>

          <option value="transfer">
            Bank transfer
          </option>

        </select>

        <input
          type="date"
          className="payment-date-filter"
          value={dateFilter}
          onChange={(e) =>
            setDateFilter(e.target.value)
          }
          aria-label="Payment date"
        />

        <button
          type="button"
          className="management-secondary"
          onClick={() => {
            setSearch("");
            setMethodFilter("all");
            setDateFilter("");
          }}
        >
          Reset
        </button>

      </div>

      <article className="dashboard-panel">

        <div className="panel-heading">
          <div>
            <h2>Payment transactions</h2>

            <p>
              {filteredPayments.length}
              {" "}transactions
              {" · "}
              {formatCurrency(
                sumPayments(filteredPayments)
              )}
            </p>
          </div>

          <ReceiptText size={22} />
        </div>

        {loading ? (
          <div className="module-empty">
            <LoaderCircle
              size={34}
              className="auth-spinner"
            />

            <p>Loading payments...</p>
          </div>
        ) : error ? null :
          filteredPayments.length === 0 ? (
            <div className="module-empty">
              <Wallet size={40} />

              <h3>No payments found</h3>

              <p>
                Completed customer payments
                will appear here.
              </p>
            </div>
          ) : (
            <div className="management-table-scroll">

              <table className="management-table payment-table">

                <thead>
                  <tr>
                    <th>Receipt</th>
                    <th>Order</th>
                    <th>Table</th>
                    <th>Method</th>
                    <th>Discount</th>
                    <th>Paid amount</th>
                    <th>Cashier</th>
                    <th>Date</th>
                  </tr>
                </thead>

                <tbody>

                  {filteredPayments.map(
                    (payment) => (
                      <tr key={payment.id}>

                        <td>
                          <div className="payment-receipt-id">
                            {payment.receiptNumber}
                          </div>
                          <button type="button" className="management-secondary receipt-history-action"
                            onClick={() => setReceiptId(payment.id)}>
                            <Printer size={15} /> Reprint
                          </button>
                        </td>

                        <td>
                          {payment.orderNumber}
                        </td>

                        <td>
                          {payment.tableName}
                        </td>

                        <td>
                          <span className="payment-method-label">
                            {payment.paymentMethod}
                          </span>
                        </td>

                        <td>
                          {formatCurrency(
                            payment.discountAmount || 0
                          )}
                        </td>

                        <td className="payment-paid-value">
                          {formatCurrency(
                            payment.total
                          )}
                        </td>

                        <td>
                          {payment.cashierName}
                        </td>

                        <td>
                          {formatPaymentDate(
                            payment.createdAt
                          )}
                        </td>

                      </tr>
                    )
                  )}

                </tbody>

              </table>

            </div>
          )}

      </article>

      {receiptId && (
        <ReceiptModal key={receiptId} restaurantId={profile.restaurantId} paymentId={receiptId}
          onClose={() => setReceiptId(null)} />
      )}
    </section>
  );
}
