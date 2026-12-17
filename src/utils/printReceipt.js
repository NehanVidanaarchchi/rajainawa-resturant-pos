import { runReceiptPrint } from "../services/printService";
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

export function receiptDate(timestamp, includeTime = true) {
  const time = toMilliseconds(timestamp);
  if (time === null) return "Date unavailable";
  const date = new Date(time);

  return date.toLocaleString("en-GB", {
    timeZone: "Asia/Colombo",
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    ...(includeTime ? { hour: "2-digit", minute: "2-digit" } : {}),
  });
}

export function paymentMethodLabel(method) {
  const labels = {
    cash: "Cash",
    card: "Bank / Card",
    transfer: "Online Transfer",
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
          ${escapeHtml(item.productName)}${item.variantName ? ` - ${escapeHtml(item.variantName)}` : ""}
        </div>

        <div class="line">
          <span>
            ${escapeHtml(item.quantity)}
            × ${receiptMoney(item.unitPrice).replace(/\.00$/, "")}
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
            padding: 3mm 2mm;
          }

          .header {
            text-align: center;
          }

          .logo {
            display: block;
            width: auto;
            height: auto;
            max-width: min(100%, ${width === 58 ? 30 : 42}mm);
            max-height: 27mm;
            object-fit: contain;
            margin: 0 auto 1.5mm;
            filter: grayscale(1);
          }

          h1 {
            font-size: ${width === 58 ? 11 : 13}px;
            margin: 0 0 5px;
            overflow-wrap: anywhere;
          }

          p {
            margin: 3px 0;
            white-space: pre-line;
            overflow-wrap: anywhere;
          }

          .header > p {
            font-size: ${width === 58 ? 9 : 10}px;
          }

          .divider {
            border-top: 1px solid #aaa;
            margin: 3mm 0;
          }

          .divider-dashed { border-top: 1px dashed #000; }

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
            font-weight: normal;
          }

          .item {
            margin: 0 0 3mm;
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

          .total strong { font-weight: bold; }
          .totals .line { margin-block: 2mm; }

          .footer {
            text-align: center;
            font-size: 10px;
            margin-top: 12px;
          }

          .credit {
            font-size: 8px;
            margin-top: 2mm;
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
              ? `<p>${escapeHtml(settings.phone)}</p>`
              : ""}

          </header>

          <div class="divider"></div>

          ${line(receipt.unpaid ? "Unpaid bill" : `Receipt: ${receipt.receiptNumber ?? ""}`,
            receiptDate(receipt.createdAt, false))}

          <div class="divider divider-dashed"></div>
          ${itemsHTML}

          <div class="divider"></div>

          <div class="totals">
            ${line("Subtotal", receiptMoney(receipt.subtotal))}
            ${!receipt.unpaid && receipt.discountAmount > 0 ? line("Discount", receiptMoney(receipt.discountAmount)) : ""}
            ${receipt.serviceCharge > 0 ? line("Service charge", receiptMoney(receipt.serviceCharge)) : ""}
            ${line(receipt.unpaid ? "AMOUNT DUE LKR" : "TOTAL LKR", receiptMoney(receipt.total), "total")}
          </div>
          <div class="divider"></div>

          ${receipt.unpaid ? "" : `
          ${line(
            "Payment",
            paymentMethodLabel(receipt.paymentMethod)
          )}

          ${receipt.paymentMethod === "cash" ? line("Received", receiptMoney(receipt.amountReceived)) : ""}

          ${receipt.paymentMethod === "cash"
            ? line("Change", receiptMoney(receipt.changeAmount))
            : ""}

          ${receipt.reference
            ? line("Reference", receipt.reference)
            : ""}
          `}

          <footer class="footer">
            <p>${escapeHtml(settings.footer || "Thank you! Come again.")}</p>

            <p class="credit">
              Powered by NeeZ Innovations
            </p>
          </footer>

        </main>
      </body>
    </html>
  `;
}

export function printReceipt(receipt, paperWidth) {
  return runReceiptPrint(async (printWindow) => {
    const printDocument = printWindow.document;
    printDocument.open();
    printDocument.write(createReceiptHTML(receipt, paperWidth));
    printDocument.close();

    await Promise.all(Array.from(printDocument.images, (image) =>
      image.decode ? image.decode().catch(() => {}) : Promise.resolve(),
    ));
    await printDocument.fonts?.ready;
  });
}
