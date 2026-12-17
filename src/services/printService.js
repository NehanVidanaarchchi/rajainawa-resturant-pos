let printing = false;

export async function runReceiptPrint(prepareWindow) {
  if (printing) throw new Error("A print operation is already active.");

  printing = true;
  const frame = document.createElement("iframe");
  frame.title = "Receipt print document";
  frame.tabIndex = -1;
  frame.setAttribute("aria-hidden", "true");
  Object.assign(frame.style, {
    position: "fixed", width: "1px", height: "1px", inset: "0 auto auto -10000px",
    border: "0", pointerEvents: "none",
  });

  try {
    document.body.append(frame);
    const printWindow = frame.contentWindow;
    if (!printWindow) throw new Error("Unable to open the receipt for printing.");
    await prepareWindow(printWindow);

    await new Promise((resolve, reject) => {
      const timeout = window.setTimeout(() => {
        finish(new Error("The browser did not report print completion. Check the printer before trying again."));
      }, 120000);

      function finish(error) {
        window.clearTimeout(timeout);
        printWindow.removeEventListener("afterprint", afterPrint);
        window.removeEventListener("afterprint", afterPrint);
        if (error) reject(error);
        else resolve();
      }

      function afterPrint() {
        finish();
      }

      printWindow.addEventListener("afterprint", afterPrint, { once: true });
      window.addEventListener("afterprint", afterPrint, { once: true });
      try {
        printWindow.print();
      } catch (error) {
        finish(error);
      }
    });
  } finally {
    frame.remove();
    printing = false;
    window.focus();
  }
}
