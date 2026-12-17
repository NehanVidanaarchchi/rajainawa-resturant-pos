import { useState } from "react";

import {
  Download,
  Printer,
  Wallet,
  ReceiptText,
  TrendingUp,
  Package,
  Percent,
  Banknote,
} from "lucide-react";

import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
} from "recharts";

import { useAuth } from "../../context/useAuth";

import useSalesReport from
  "../../hooks/useSalesReport";

import {
  getReportRange,
} from "../../services/reportService";

import {
  formatCurrency,
} from "../../utils/currency";

import {
  formatBusinessDay,
} from "../../utils/businessDate";

import {
  exportSalesReport,
} from "../../utils/exportCSV";

import "../../styles/management.css";
import "../../styles/reports.css";

const periods = [
  ["today", "Today"],
  ["yesterday", "Yesterday"],
  ["week", "Last 7 days"],
  ["month", "This month"],
  ["custom", "Custom range"],
];

function ReportTable({
  title,
  headings,
  rows,
}) {
  return (
    <article className="dashboard-panel">

      <div className="panel-heading">
        <h2>{title}</h2>
      </div>

      {rows.length === 0 ? (
        <div className="module-empty">
          <ReceiptText size={35} />
          <p>No records for this period.</p>
        </div>
      ) : (
        <div className="management-table-wrapper">

          <table className="management-table">

            <thead>
              <tr>
                {headings.map((heading) => (
                  <th key={heading}>
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>

            <tbody>
              {rows.map((row, index) => (
                <tr key={index}>
                  {row.map((cell, position) => (
                    <td key={position}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>

          </table>

        </div>
      )}

    </article>
  );
}

export default function Reports() {
  const { profile } = useAuth();

  const [period, setPeriod] =
    useState("today");

  const [range, setRange] =
    useState(() => getReportRange("today"));

  const {
    report,
    loading,
    errors,
    validRange,
    fromCache,
  } = useSalesReport(
    profile?.restaurantId,
    range.start,
    range.end
  );

  const available =
    validRange &&
    !loading &&
    errors.length === 0 &&
    Boolean(report);

  const canExport =
    available &&
    !fromCache &&
    report.missingItemRecords === 0 &&
    report.missingCostRecords === 0;

  function changePeriod(value) {
    setPeriod(value);

    if (value !== "custom") {
      setRange(getReportRange(value));
    }
  }

  const stats = [
    ["Gross sales", report?.grossSales, Wallet],
    ["Discounts", report?.discounts, Percent],
    ["Net sales", report?.netSales, Banknote],
    ["Ingredient costs", report?.ingredientCosts, Package],
    ["Operating expenses", report?.operatingExpenses, ReceiptText],
    ["Period earnings estimate", report?.estimatedEarnings, TrendingUp],
  ];

  return (
    <section className="management-page reports-page">

      <div className="page-heading">

        <div>
          <span className="page-eyebrow">
            FINANCIAL ANALYTICS
          </span>

          <h1>Sales reports</h1>

          <p>
            Analyze restaurant financial performance.
          </p>
        </div>

        <div className="report-actions">

          <button
            className="management-secondary"
            disabled={!canExport}
            onClick={() => window.print()}
          >
            <Printer size={18} />
            Print
          </button>

          <button
            className="management-primary"
            disabled={!canExport}
            onClick={() =>
              exportSalesReport(
                report,
                range.start,
                range.end
              )
            }
          >
            <Download size={18} />
            Export CSV
          </button>

        </div>

      </div>

      <article className="dashboard-panel report-filters">

        <div className="report-periods">

          {periods.map(([id, label]) => (
            <button
              type="button"
              aria-pressed={period === id}
              key={id}
              className={
                period === id ? "selected" : ""
              }
              onClick={() => changePeriod(id)}
            >
              {label}
            </button>
          ))}

        </div>

        <div className="report-date-fields">

          <label className="management-field">
            <span>Start date</span>

            <input
              type="date"
              value={range.start}
              onChange={(e) => {
                setPeriod("custom");

                setRange((old) => ({
                  ...old,
                  start: e.target.value,
                }));
              }}
            />
          </label>

          <label className="management-field">
            <span>End date</span>

            <input
              type="date"
              value={range.end}
              onChange={(e) => {
                setPeriod("custom");

                setRange((old) => ({
                  ...old,
                  end: e.target.value,
                }));
              }}
            />
          </label>

        </div>

      </article>

      {!validRange && (
        <div className="management-error">
          Select a valid date range of up to 366 days.
        </div>
      )}

      {fromCache && (
        <div className="management-notice">
          Cached report. Connect to Firebase before exporting.
        </div>
      )}

      {errors.map((error, index) => (
        <div className="management-error" key={index}>
          {error}
        </div>
      ))}

      <div className="report-stats">

        {stats.map(([label, value, Icon]) => (
          <article
            key={label}
            className="dashboard-stat report-stat"
          >
            <div className="stat-top">
              <span>{label}</span>
              <Icon size={21} />
            </div>

            <h2>
              {available
                ? formatCurrency(value)
                : "—"}
            </h2>
          </article>
        ))}

      </div>

      {loading && (
        <div className="module-empty">
          <p>Loading financial report...</p>
        </div>
      )}

      {available && (
        <>

          <div className="report-accounting-note">
            Earnings are estimated from recorded costs.
            Missing recipes, wages, expenses or historical
            costs can overstate this figure.
          </div>

          {(
            report.missingItemRecords > 0 ||
            report.missingCostRecords > 0
          ) && (
            <div className="management-error">
              Some historical item or cost records
              are incomplete. Review before exporting.
            </div>
          )}

          <article className="dashboard-panel">

            <div className="panel-heading">
              <div>
                <h2>Sales and costs</h2>
                <p>{range.start} — {range.end}</p>
              </div>
            </div>

            <div className="report-chart">

              <ResponsiveContainer
                width="100%"
                height={300}
              >

                <BarChart
                  data={report.dailySales}
                >

                  <CartesianGrid
                    stroke="#354339"
                    vertical={false}
                    strokeDasharray="3 3"
                  />

                  <XAxis
                    dataKey="date"
                    tickFormatter={formatBusinessDay}
                    stroke="#9caca0"
                    fontSize={11}
                    minTickGap={20}
                  />

                  <YAxis
                    stroke="#9caca0"
                    fontSize={11}
                  />

                  <Tooltip
                    formatter={(value) =>
                      formatCurrency(value)
                    }
                    contentStyle={{
                      background: "#19211b",
                      border: "1px solid #354339",
                      borderRadius: 8,
                    }}
                  />

                  <Legend />

                  <Bar
                    dataKey="revenue"
                    name="Net sales"
                    fill="#a8d9b7"
                    radius={[4, 4, 0, 0]}
                  />

                  <Bar
                    dataKey="ingredientCosts"
                    name="Ingredient costs"
                    fill="#e0b66b"
                    radius={[4, 4, 0, 0]}
                  />

                  <Bar
                    dataKey="expenses"
                    name="Expenses"
                    fill="#8fb6e3"
                    radius={[4, 4, 0, 0]}
                  />

                </BarChart>

              </ResponsiveContainer>

            </div>

          </article>

          <div className="report-summary">

            <article className="dashboard-stat">
              <span>Completed orders</span>
              <h2>{report.completedOrders}</h2>
            </article>

            <article className="dashboard-stat">
              <span>Average bill</span>

              <h2>
                {formatCurrency(report.averageBill)}
              </h2>
            </article>

          </div>

          <ReportTable
            title="Payment methods"
            headings={[
              "Method",
              "Transactions",
              "Total",
            ]}
            rows={report.paymentMethods.map(
              (item) => [
                item.method.toUpperCase(),
                item.count,
                formatCurrency(item.total),
              ]
            )}
          />

          <ReportTable
            title="Cashier sales performance"
            headings={[
              "Cashier",
              "Completed orders",
              "Net sales",
            ]}
            rows={report.staffSales.map(
              (item) => [
                item.name,
                item.count,
                formatCurrency(item.revenue),
              ]
            )}
          />

          <ReportTable
            title="Product sales by size"
            headings={[
              "Food item",
              "Size",
              "Portions sold",
              "Gross sales",
            ]}
            rows={report.foodSales.map(
              (item) => [
                item.name,
                item.variantName,
                item.quantity,
                formatCurrency(item.grossSales),
              ]
            )}
          />

          <ReportTable
            title="Category performance"
            headings={[
              "Category",
              "Portions sold",
              "Gross sales",
            ]}
            rows={report.categorySales.map(
              (item) => [
                item.name,
                item.quantity,
                formatCurrency(item.grossSales),
              ]
            )}
          />

          <ReportTable
            title="Daily financial summary"
            headings={[
              "Date",
              "Net sales",
              "Ingredient costs",
              "Expenses",
            ]}
            rows={report.dailySales.map(
              (item) => [
                item.date,
                formatCurrency(item.revenue),
                formatCurrency(item.ingredientCosts),
                formatCurrency(item.expenses),
              ]
            )}
          />

        </>
      )}

    </section>
  );
}
