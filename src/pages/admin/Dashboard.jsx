import { useState } from "react";

import {
  Wallet,
  ReceiptText,
  UtensilsCrossed,
  ChartNoAxesCombined,
  Clock3,
  Flame,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  Package,
  CreditCard,
  LoaderCircle,
  Wifi,
  WifiOff,
} from "lucide-react";

import {
  Link,
} from "react-router-dom";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell,
} from "recharts";

import {
  useAuth,
} from "../../context/useAuth";

import useNetwork from
  "../../hooks/useNetwork";

import useDashboardData from
  "../../hooks/useDashboardData";

import DatabaseSetup from
  "../../components/common/DatabaseSetup";

import {
  formatCurrency,
} from "../../utils/currency";

import {
  formatStock,
} from "../../services/inventoryService";

import {
  formatBusinessTime,
} from "../../utils/businessDate";

import "../../styles/dashboard.css";

function StatCard({
  label,
  value,
  description,
  icon: Icon,
  tone,
}) {
  return (
    <article className={tone ? `business-stat business-stat--${tone}` : "business-stat"}>

      <div className="business-stat-top">

        <span>{label}</span>

        <div className="business-stat-icon">
          <Icon size={21} />
        </div>

      </div>

      <h2>{value}</h2>

      <p>{description}</p>

    </article>
  );
}

function PanelHeader({
  title,
  description,
  link,
}) {
  return (
    <div className="business-panel-header">

      <div>
        <h2>{title}</h2>

        {description && (
          <p>{description}</p>
        )}
      </div>

      {link && (
        <Link
          className="business-view-link"
          to={link}
        >
          View all
          <ArrowUpRight size={15} />
        </Link>
      )}

    </div>
  );
}

function EmptyState({
  text,
  icon: Icon = ReceiptText,
}) {
  return (
    <div className="business-empty">
      <Icon size={36} />
      <p>{text}</p>
    </div>
  );
}

export default function Dashboard() {
  const { profile, user } = useAuth();

  const isOnline = useNetwork();

  const {
    dashboard: data,
    loading,
    errorMessages,
    fromCache,
  } = useDashboardData(
    profile?.restaurantId
  );

  const [period, setPeriod] =
    useState("week");

  const hasErrors =
    errorMessages.length > 0;

  const unavailable =
    loading || hasErrors;

  const chartData =
    period === "week"
      ? data.weeklyRevenue
      : data.monthlyRevenue;

  const chartTotal =
    chartData.reduce(
      (sum, item) =>
        sum + Math.round(item.revenue * 100),
      0
    ) / 100;

  const stats = [
    {
      label: "Today's revenue",

      value:
        formatCurrency(data.revenue),

      description:
        "Completed payments today",

      icon: Wallet,
      tone: "sage",
    },

    {
      label: "Completed orders",

      value: data.completedOrders,

      description:
        "Successfully paid customer bills",

      icon: ReceiptText,
      tone: "sand",
    },

    {
      label: "Food portions sold",

      value: data.itemsSold,

      description:
        "Quantity from paid orders",

      icon: UtensilsCrossed,
    },

    {
      label: "Average bill",

      value:
        formatCurrency(data.averageBill),

      description:
        "Average completed payment",

      icon: ChartNoAxesCombined,
      tone: "clay",
    },
  ];

  const kitchenStats = [
    {
      label: "Pending",
      value: data.kitchen.pending,
      icon: Clock3,
      type: "pending",
    },

    {
      label: "Preparing",
      value: data.kitchen.preparing,
      icon: Flame,
      type: "preparing",
    },

    {
      label: "Ready",
      value: data.kitchen.ready,
      icon: CheckCircle2,
      type: "ready",
    },
  ];

  const pieData =
    data.paymentMethods.filter(
      (method) => method.value > 0
    );

  return (
    <section className="business-dashboard">

      {/* PAGE HEADER */}

      <div className="page-heading">

        <div>

          <h1>Dashboard</h1>

          <p>Sales, table activity, and payments.</p>

        </div>

        <div
          role="status"
          className={`business-live-status ${
            isOnline && !fromCache && !hasErrors && !loading
              ? "online"
              : "offline"
          }`}
        >

          {isOnline ? (
            <Wifi size={17} />
          ) : (
            <WifiOff size={17} />
          )}

          {loading
            ? "Connecting"
            : hasErrors
            ? "Data unavailable"
            : isOnline && !fromCache
            ? "Live data"
            : "Cached data"}

        </div>

      </div>

      {/* EXISTING DATABASE INITIALIZATION */}

      <DatabaseSetup key={JSON.stringify([user?.uid, profile.restaurantId])} />

      {hasErrors && (
        <div className="business-error">

          <AlertTriangle size={21} />

          <div>
            <strong>
              Some dashboard information
              could not be loaded.
            </strong>

            {errorMessages.map((message) => (
              <p key={message}>
                {message}
              </p>
            ))}
          </div>

        </div>
      )}

      {(!isOnline || fromCache) && (
        <div className="business-notice">
          <WifiOff size={18} />

          Showing cached information.
          Financial and inventory figures
          may not be current.
        </div>
      )}

      {/* PRIMARY STATISTICS */}

      <div className="business-stats">

        {stats.map((stat) => (
          <StatCard
            key={stat.label}
            {...stat}

            value={
              unavailable ||
              (
                stat.label === "Food portions sold" &&
                data.missingItemRecords > 0
              )
                ? "—"
                : stat.value
            }
          />
        ))}

      </div>

      {data.missingItemRecords > 0 && (
        <div className="business-notice">
          Some older payments do not have
          accessible food item records.
          Food sales totals may be incomplete.
        </div>
      )}

      <div className="business-overview-grid">

      <article className="business-panel business-revenue">

        <div className="business-panel-header">

          <div>

            <h2>Revenue overview</h2>

            <p>
              Completed payment revenue
            </p>

            <h3 className="business-chart-total">
              {unavailable
                ? "—"
                : formatCurrency(chartTotal)}
            </h3>

          </div>

          <div className="business-period">

            <button
              type="button"
              aria-pressed={period === "week"}
              className={
                period === "week"
                  ? "selected"
                  : ""
              }
              onClick={() =>
                setPeriod("week")
              }
            >
              Last 7 days
            </button>

            <button
              type="button"
              aria-pressed={period === "month"}
              className={
                period === "month"
                  ? "selected"
                  : ""
              }
              onClick={() =>
                setPeriod("month")
              }
            >
              Last 30 days
            </button>

          </div>

        </div>

        <div className="business-chart">

          {loading ? (
            <div className="business-empty">

              <LoaderCircle
                className="auth-spinner"
                size={32}
              />

              <p>Loading revenue...</p>

            </div>
          ) : hasErrors ? (
            <EmptyState
              text="Revenue data unavailable"
            />
          ) : (
            <ResponsiveContainer
              width="100%"
              height={280}
            >

              <BarChart
                data={chartData}

                margin={{
                  top: 15,
                  right: 10,
                  left: 0,
                  bottom: 5,
                }}
              >

                <CartesianGrid
                  stroke="var(--border)"
                  strokeDasharray="4 4"
                  vertical={false}
                />

                <XAxis
                  dataKey="label"
                  stroke="var(--text-secondary)"
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}
                  minTickGap={16}
                />

                <YAxis
                  stroke="var(--text-secondary)"
                  tickLine={false}
                  axisLine={false}
                  fontSize={11}

                  tickFormatter={(value) =>
                    value >= 1000
                      ? `${value / 1000}k`
                      : value
                  }
                />

                <Tooltip
                  cursor={{
                    fill: "var(--surface-hover)",
                  }}

                  contentStyle={{
                    background: "var(--surface)",
                    border: "1px solid var(--border)",
                    borderRadius: 9,
                    color: "var(--text-primary)",
                  }}

                  formatter={(value) => [
                    formatCurrency(value),
                    "Revenue",
                  ]}
                />

                <Bar
                  dataKey="revenue"
                  radius={[6, 6, 0, 0]}
                  maxBarSize={44}
                >

                  {chartData.map((item, index) => (
                    <Cell
                      key={item.date}

                      fill={
                        index === chartData.length - 1
                          ? "var(--primary)"
                          : "#548278"
                      }
                    />
                  ))}

                </Bar>

              </BarChart>

            </ResponsiveContainer>
          )}

        </div>

        {!unavailable && chartData.length > 0 && (
          <details className="business-chart-data">
            <summary>View revenue data</summary>
            <table className="business-transactions">
              <caption>Revenue for the selected period</caption>
              <thead>
                <tr><th scope="col">Date</th><th scope="col">Revenue</th></tr>
              </thead>
              <tbody>
                {chartData.map(({ date, revenue }) => (
                  <tr key={date}><th scope="row">{date}</th><td>{formatCurrency(revenue)}</td></tr>
                ))}
              </tbody>
            </table>
          </details>
        )}

      </article>

      {/* OCCUPANCY AND PAYMENTS */}

      <div className="business-overview-details">

        <article className="business-panel">

          <PanelHeader
            title="Table occupancy"
            description="Current dining area status"
            link="/admin/tables"
          />

          <div className="business-occupancy">

            <div className="occupancy-ring">

              <svg viewBox="0 0 140 140">

                <circle
                  cx="70"
                  cy="70"
                  r="57"
                  fill="none"
                  stroke="var(--border)"
                  strokeWidth="13"
                />

                {!unavailable && (
                  <circle
                    cx="70"
                    cy="70"
                    r="57"
                    fill="none"
                    stroke="var(--primary)"
                    strokeWidth="13"
                    strokeLinecap="round"

                    strokeDasharray={
                      `${
                        data.occupancy / 100 *
                        2 * Math.PI * 57
                      } ${2 * Math.PI * 57}`
                    }

                    transform="rotate(-90 70 70)"
                  />
                )}

              </svg>

              <div className="occupancy-value">

                <strong>
                  {unavailable
                    ? "—"
                    : `${data.occupiedTables}/${data.totalTables}`}
                </strong>

                <span>Occupied</span>

              </div>

            </div>

            <div className="occupancy-details">

              {[
                [
                  "Available",
                  data.availableTables,
                ],
                [
                  "Occupied",
                  data.occupiedTables,
                ],
                [
                  "Other",
                  data.otherTables,
                ],
                [
                  "Total tables",
                  data.totalTables,
                ],
              ].map(([label, value]) => (
                <div
                  className="business-detail-row"
                  key={label}
                >
                  <span>{label}</span>

                  <strong>
                    {unavailable ? "—" : value}
                  </strong>
                </div>
              ))}

            </div>

          </div>

        </article>

        <article className="business-panel">

          <PanelHeader
            title="Payment methods"
            description="Today's revenue distribution"
            link="/admin/payments"
          />

          {unavailable ? (
            <EmptyState
              text="Payment data unavailable"
              icon={CreditCard}
            />
          ) : (
            <div className="business-payment-breakdown">

              <div className="business-donut">

                {pieData.length > 0 ? (
                  <ResponsiveContainer
                    width="100%"
                    height={175}
                  >

                    <PieChart>

                      <Pie
                        data={pieData}
                        dataKey="value"
                        nameKey="name"

                        innerRadius={52}
                        outerRadius={74}

                        paddingAngle={3}
                        stroke="none"
                      >

                        {pieData.map((method) => (
                          <Cell
                            key={method.id}
                            fill={method.color}
                          />
                        ))}

                      </Pie>

                      <Tooltip
                        contentStyle={{
                          background: "var(--surface)",
                          border: "1px solid var(--border)",
                          borderRadius: 8,
                        }}

                        formatter={(value) =>
                          formatCurrency(value)
                        }
                      />

                    </PieChart>

                  </ResponsiveContainer>
                ) : (
                  <div className="business-empty-ring" />
                )}

                <div className="business-donut-value">

                  <strong>
                    {data.completedOrders}
                  </strong>

                  <span>Payments</span>

                </div>

              </div>

              <div className="business-payment-legend">

                {data.paymentMethods.map(
                  (method) => (
                    <div
                      key={method.id}
                      className="business-legend-row"
                    >

                      <span
                        className="business-legend-dot"

                        style={{
                          background: method.color,
                        }}
                      />

                      <div>
                        <strong>
                          {method.name}
                        </strong>

                        <small>
                          {formatCurrency(
                            method.value
                          )}
                        </small>
                      </div>

                      <span>
                        {method.percentage.toFixed(1)}%
                      </span>

                    </div>
                  )
                )}

              </div>

            </div>
          )}

        </article>

      </div>

      </div>

      {/* TOP PRODUCTS AND ACTIVE ORDERS */}

      <div className="business-two-column">

        <article className="business-panel">

          <PanelHeader
            title="Top-selling food"
            description="Most purchased portions today"
            link="/admin/products"
          />

          {unavailable ||
          data.missingItemRecords > 0 ? (
            <EmptyState
              text="Complete food sales data unavailable"
              icon={UtensilsCrossed}
            />
          ) : data.topProducts.length === 0 ? (
            <EmptyState
              text="No food sales recorded today"
              icon={UtensilsCrossed}
            />
          ) : (
            <div className="business-products">

              {data.topProducts.map(
                (product, index) => (
                  <div
                    className="business-product"
                    key={product.id}
                  >

                    <span className="business-product-rank">
                      {String(index + 1).padStart(2, "0")}
                    </span>

                    <div className="business-product-details">

                      <div className="business-product-title">

                        <strong>
                          {product.name}
                        </strong>

                        <span>
                          {product.quantity} sold
                        </span>

                      </div>

                      <div className="business-progress">

                        <div
                          style={{
                            width: `${
                              product.quantity /
                              data.topProducts[0].quantity *
                              100
                            }%`,
                          }}
                        />

                      </div>

                    </div>

                  </div>
                )
              )}

            </div>
          )}

        </article>

        <article className="business-panel">

          <PanelHeader
            title="Active customer bills"
            description="Outstanding restaurant orders"
            link="/admin/orders"
          />

          <div className="business-outstanding">

            <div className="business-outstanding-icon">
              <ReceiptText size={30} />
            </div>

            <span>Outstanding total</span>

            <h2>
              {unavailable
                ? "—"
                : formatCurrency(
                    data.outstanding
                  )}
            </h2>

          </div>

          <div className="business-detail-row">

            <span>Active customer bills</span>

            <strong>
              {unavailable
                ? "—"
                : data.activeOrders}
            </strong>

          </div>

          <div className="business-detail-row">

            <span>Today's discounts</span>

            <strong>
              {unavailable
                ? "—"
                : formatCurrency(
                    data.discountTotal
                  )}
            </strong>

          </div>

        </article>

      </div>

      {/* KITCHEN OVERVIEW */}

      <article className="business-panel">

        <PanelHeader
          title="Kitchen activity"
          description="Current preparation tickets"
          link="/kitchen"
        />

        <div className="business-kitchen-grid">

          {kitchenStats.map((stat) => (
            <div
              key={stat.label}
              className={`business-kitchen-stat ${stat.type}`}
            >

              <stat.icon size={25} />

              <div>
                <span>{stat.label}</span>

                <h2>
                  {unavailable
                    ? "—"
                    : stat.value}
                </h2>
              </div>

            </div>
          ))}

        </div>

      </article>

      {/* INVENTORY ALERTS */}

      <article className="business-panel">

        <PanelHeader
          title="Inventory alerts"
          description="Ingredients requiring attention"
          link="/admin/inventory"
        />

        <div className="business-inventory-summary">

          <div>

            <Package size={20} />

            <span>Estimated stock value</span>

            <strong>
              {unavailable
                ? "—"
                : formatCurrency(
                    data.stockValue
                  )}
            </strong>

          </div>

          <div>

            <AlertTriangle size={20} />

            <span>Out of stock</span>

            <strong>
              {unavailable
                ? "—"
                : data.outOfStock}
            </strong>

          </div>

        </div>

        {unavailable ? (
          <EmptyState
            text="Inventory information unavailable"
            icon={Package}
          />
        ) : data.lowStock.length === 0 ? (
          <EmptyState
            text="No low-stock alerts"
            icon={CheckCircle2}
          />
        ) : (
          <div className="business-stock-alerts">

            {data.lowStock.slice(0, 6).map(
              (item) => (
                <div
                  className="business-stock-row"
                  key={item.id}
                >

                  <div className="business-stock-icon">
                    <AlertTriangle size={19} />
                  </div>

                  <div>
                    <strong>{item.name}</strong>

                    <span>
                      Minimum:{" "}
                      {formatStock(
                        item.minimumStock,
                        item.unit
                      )}
                    </span>
                  </div>

                  <strong
                    className={
                      item.quantity === 0
                        ? "business-stock-out"
                        : "business-stock-low"
                    }
                  >
                    {formatStock(
                      item.quantity,
                      item.unit
                    )} remaining
                  </strong>

                </div>
              )
            )}

          </div>
        )}

      </article>

      {/* RECENT TRANSACTIONS */}

      <article className="business-panel">

        <PanelHeader
          title="Recent transactions"
          description="Latest completed payments"
          link="/admin/payments"
        />

        {unavailable ? (
          <EmptyState
            text="Transaction data unavailable"
          />
        ) : data.recentTransactions.length === 0 ? (
          <EmptyState
            text="No completed payments in the last 30 days"
          />
        ) : (
          <div className="business-transactions-wrapper">

            <table className="business-transactions">

              <thead>

                <tr>
                  <th>Order</th>
                  <th>Table</th>
                  <th>Method</th>
                  <th>Cashier</th>
                  <th>Amount</th>
                  <th>Time</th>
                </tr>

              </thead>

              <tbody>

                {data.recentTransactions.map(
                  (payment) => (
                    <tr key={payment.id}>

                      <td>
                        <strong>
                          {payment.orderNumber}
                        </strong>
                      </td>

                      <td>
                        {payment.tableName}
                      </td>

                      <td>
                        <span className="business-method">
                          {payment.paymentMethod}
                        </span>
                      </td>

                      <td>
                        {payment.cashierName}
                      </td>

                      <td className="business-paid">

                        {formatCurrency(
                          payment.total
                        )}

                      </td>

                      <td>
                        {formatBusinessTime(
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

      <div className="business-footer">

        <span>
          Rajainawa Restaurant POS
        </span>

        <span>
          Powered by NeeZ Innovations
        </span>

      </div>

    </section>
  );
}
