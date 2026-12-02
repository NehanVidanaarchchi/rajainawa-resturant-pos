export function toCents(value) {
  return Math.round(Number(value) * 100);
}

export function formatCurrency(value) {
  return `Rs. ${Number(value).toLocaleString(
    "en-LK",
    {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }
  )}`;
}

export function calculateCartTotal(items) {
  const cents = items.reduce(
    (total, item) =>
      total +
      toCents(item.unitPrice) * item.quantity,
    0
  );

  return cents / 100;
}
