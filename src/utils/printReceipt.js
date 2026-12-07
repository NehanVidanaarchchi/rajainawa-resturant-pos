import { toMilliseconds } from "./timeUtils";

function escapeHtml(value) {
  return String(value ?? "").replace(
    /[&<>"']/g,
    (character) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    })[character]
  );
}

export function receiptMoney(value) {
  const amount = Number(value ?? 0);

  return Number.isFinite(amount)
    ? amount.toLocaleString("en-LK", {
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      })
    : "0.00";
}

export function receiptDate(timestamp) {
  const time = toMilliseconds(timestamp);
  if (time === null) return "Date unavailable";
  const date = new Date(time);

  return date.toLocaleString("en-GB", {
    timeZone: "Asia/Colombo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function paymentMethodLabel(method) {
  const labels = {
    cash: "CASH",
    card: "CARD",
    transfer: "BANK TRANSFER",
  };

  return labels[method] || String(method || "");
}

export function createReceiptHTML(
  receipt,
  paperWidth = 80
) {
  const settings = receipt.receiptSettings;

  const width = Number(paperWidth) === 58
    ? 58
    : 80;

  const contentWidth =
    width === 58 ? 48 : 72;

  const safeLogo =
    settings.showLogo &&
    /^data:image\/jpeg;base64,[A-Za-z0-9+/=]+$/
      .test(settings.logoUrl || "");

  function line(label, value, extraClass = "") {
    return `
      <div class="line ${extraClass}">
        <span>${escapeHtml(label)}</span>
        <strong>${escapeHtml(value)}</strong>
      </div>
    `;
  }

  const itemsHTML = receipt.items.map(
    (item) => `
      <div class="item">
        <div class="item-name">
          ${escapeHtml(item.productName)}
        </div>

        <div class="line">
          <span>
            ${escapeHtml(item.variantName)}
            · ${escapeHtml(item.quantity)}
            x ${receiptMoney(item.unitPrice)}
          </span>

          <strong>
            ${receiptMoney(item.lineTotal)}
          </strong>
        </div>
      </div>
    `
  ).join("");

  return `
    <!DOCTYPE html>
    <html lang="en">
      <head>
        <meta charset="UTF-8">
        <meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">

        <title>
          ${escapeHtml(receipt.receiptNumber)}
        </title>

        <style>
          @page {
            size: auto;
            margin: 0;
          }

          * {
            box-sizing: border-box;
          }

          html, body {
            margin: 0;
            padding: 0;
            background: #fff;
            color: #000;
          }

          body {
            font-family: Arial, sans-serif;
            font-size: ${width === 58 ? 10 : 12}px;
          }

          .receipt {
            width: ${contentWidth}mm;
            margin: 0 auto;
            padding: 3mm 1mm;
          }

          .header {
            text-align: center;
          }

          .logo {
            max-width: 30mm;
            max-height: 22mm;
            object-fit: contain;
            margin-bottom: 3mm;
            filter: grayscale(1);
          }

          h1 {
            font-size: ${width === 58 ? 16 : 20}px;
            margin: 0 0 5px;
            overflow-wrap: anywhere;
          }

          p {
            margin: 3px 0;
            white-space: pre-line;
            overflow-wrap: anywhere;
          }

          .receipt-title {
            font-weight: bold;
            margin: 8px 0;
          }

          .divider {
            border-top: 1px dashed #000;
            margin: 9px 0;
          }

          .line {
            display: flex;
            justify-content: space-between;
            align-items: flex-start;
            gap: 5px;
            margin: 5px 0;
          }

          .line span {
            min-width: 0;
            overflow-wrap: anywhere;
          }

          .line strong {
            min-width: 0;
            text-align: right;
            overflow-wrap: anywhere;
          }

          .meta strong {
            font-weight: normal;
          }

          .item {
            margin: 8px 0;
            break-inside: avoid;
          }

          .item-name {
            font-weight: bold;
            overflow-wrap: anywhere;
          }

          .total {
            font-size: ${width === 58 ? 13 : 16}px;
            font-weight: bold;
            padding: 6px 0;
          }

          .footer {
            text-align: center;
            font-size: 10px;
            margin-top: 12px;
          }

          .credit {
            font-size: 8px;
            margin-top: 10px;
          }
        </style>
      </head>

      <body>
        <main class="receipt">

          <header class="header">

            ${safeLogo
              ? `<img
                   class="logo"
                   src="${escapeHtml(settings.logoUrl)}"
                   alt="Restaurant logo"
                 >`
              : ""}

            <h1>
              ${escapeHtml(settings.restaurantName)}
            </h1>

            ${settings.address
              ? `<p>${escapeHtml(settings.address)}</p>`
              : ""}

            ${settings.phone
              ? `<p>Tel: ${escapeHtml(settings.phone)}</p>`
              : ""}

            <p class="receipt-title">
              ${receipt.unpaid ? "UNPAID BILL" : "CUSTOMER RECEIPT"}
            </p>

          </header>

          <div class="divider"></div>

          <div class="meta">
            ${receipt.unpaid ? "" : line("Receipt", receipt.receiptNumber)}
            ${line("Order", receipt.orderNumber)}
            ${line("Date", receiptDate(receipt.createdAt))}
            ${line("Table", receipt.tableName)}
            ${line("Cashier", receipt.cashierName)}
          </div>

          <div class="divider"></div>

          ${line("ITEM", "AMOUNT")}

          ${itemsHTML}

          <div class="divider"></div>

          ${line("Subtotal", receiptMoney(receipt.subtotal))}

          ${receipt.unpaid ? "" : line("Discount", receiptMoney(receipt.discountAmount))}
          ${receipt.serviceCharge > 0 ? line(
            `Service charge (${receipt.serviceChargeRateBps / 100}%)`, receiptMoney(receipt.serviceCharge)
          ) : ""}

          <div class="divider"></div>

          ${line("TOTAL LKR", receiptMoney(receipt.total), "total")}

          ${receipt.unpaid ? line("Status", "PAYMENT OUTSTANDING") : `
          ${line(
            "Payment",
            paymentMethodLabel(receipt.paymentMethod)
          )}

          ${line(
            "Received",
            receiptMoney(receipt.amountReceived)
          )}

          ${receipt.paymentMethod === "cash"
            ? line("Change", receiptMoney(receipt.changeAmount))
            : ""}

          ${receipt.reference
            ? line("Reference", receipt.reference)
            : ""}
          `}

          <div class="divider"></div>

          <footer class="footer">
            <p>${escapeHtml(settings.footer)}</p>
            ${receipt.legacyReceipt ? "<p>Historical receipt reconstructed from saved transaction data.</p>" : ""}

            <p>Please visit again.</p>

            <p class="credit">
              Powered by NeeZ Innovations
            </p>
          </footer>

        </main>
      </body>
    </html>
  `;
}

export async function printReceipt(
  receipt,
  paperWidth
) {
  const printWindow = window.open(
    "",
    "_blank",
    "width=420,height=700"
  );

  if (!printWindow) {
    throw new Error(
      "Allow browser pop-ups to print receipts."
    );
  }

  try {
    printWindow.opener = null;
    printWindow.document.open();

    printWindow.document.write(
      createReceiptHTML(
        receipt,
        paperWidth
      )
    );

    printWindow.document.close();

    const images = Array.from(
      printWindow.document.images
    );

    await Promise.all(
      images.map((image) =>
        image.decode
          ? image.decode().catch(() => {})
          : Promise.resolve()
      )
    );

    if (printWindow.document.fonts) {
      await printWindow.document.fonts.ready;
    }

    if (printWindow.closed) {
      throw new Error("Print window was closed.");
    }

    printWindow.addEventListener(
      "afterprint",
      () => printWindow.close(),
      { once: true }
    );

    printWindow.focus();
    printWindow.print();

  } catch (error) {
    printWindow.close();
    throw error;
  }
}
