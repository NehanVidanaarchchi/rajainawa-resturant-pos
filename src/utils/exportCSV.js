function escapeCSV(value) {
  let text = String(value ?? "");

  // Prevent spreadsheet formula injection
  // from user-entered names and descriptions.

  if (
    typeof value !== "number" &&
    /^[\s\u200b\ufeff]*[=+\-@＝＋－＠]/.test(text)
  ) {
    text = "'" + text;
  }

  return `"${text.replace(/"/g, '""')}"`;
}

export function encodeCSV(rows) {
  return rows.map(
    (row) => row.map(escapeCSV).join(",")
  ).join("\r\n");
}

export function downloadCSV(filename, rows) {
  const csv = encodeCSV(rows);

  const blob = new Blob(
    ["\uFEFF", csv],
    { type: "text/csv;charset=utf-8;" }
  );

  const url = URL.createObjectURL(blob);

  const link = document.createElement("a");

  link.href = url;
  link.download = filename;

  document.body.appendChild(link);
  link.click();
  link.remove();

  setTimeout(
    () => URL.revokeObjectURL(url),
    1000
  );
}

export function exportSalesReport(
  report,
  start,
  end
) {
  downloadCSV(
    `Rajainawa-Sales-${start}-${end}.csv`,
    [
      ["RAJAINAWA RESTAURANT"],
      ["Sales report", start, end],
      [],
      ["Metric", "Amount (LKR)"],
      ["Gross sales", report.grossSales],
      ["Discounts", report.discounts],
      ["Net sales", report.netSales],
      ["Recorded ingredient costs", report.ingredientCosts],
      ["Operating expenses", report.operatingExpenses],
      ["Period earnings estimate", report.estimatedEarnings],
      ["Completed orders", report.completedOrders],
      [],
      ["Date", "Revenue", "Ingredient costs", "Expenses"],

      ...report.dailySales.map((item) => [
        item.date,
        item.revenue,
        item.ingredientCosts,
        item.expenses,
      ]),

      [],
      ["Payment method", "Transactions", "Total"],

      ...report.paymentMethods.map((item) => [
        item.method,
        item.count,
        item.total,
      ]),

      [],
      ["Cashier", "Orders", "Revenue"],

      ...report.staffSales.map((item) => [
        item.name,
        item.count,
        item.revenue,
      ]),

      [],
      ["Product", "Size", "Quantity", "Gross sales"],

      ...report.foodSales.map((item) => [
        item.name,
        item.variantName,
        item.quantity,
        item.grossSales,
      ]),

      [],
      ["Category", "Quantity", "Gross sales"],

      ...report.categorySales.map((item) => [
        item.name,
        item.quantity,
        item.grossSales,
      ]),
    ]
  );
}
