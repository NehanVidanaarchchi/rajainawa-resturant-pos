import { useEffect, useState } from "react";
import "../../styles/customer-display.css";

import { customerDisplayKey, readTransfer } from "../../services/customerDisplayService";
import { formatCurrency } from "../../utils/currency";

export default function CustomerDisplay() {
  const [transfer, setTransfer] = useState(readTransfer);

  useEffect(() => {
    const update = (event) => {
      if (event.key === customerDisplayKey || event.key === null) setTransfer(readTransfer());
    };
    const channel = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel(customerDisplayKey);
    if (channel) channel.onmessage = (event) => setTransfer(event.data);
    window.addEventListener("storage", update);
    const timer = window.setInterval(() => {
      setTransfer((current) => current?.expiresAt > Date.now() ? current : readTransfer());
    }, 1000);
    return () => {
      channel?.close();
      window.removeEventListener("storage", update);
      window.clearInterval(timer);
    };
  }, []);
  useEffect(() => {
    const previousTitle = document.title;
    document.title = "Rajainawa Restaurant";
    document.body.classList.add("customer-display-mode");

    return () => {
      document.title = previousTitle;
      document.body.classList.remove("customer-display-mode");
    };
  }, []);

  if (transfer) {
    const { bank, totalCents } = transfer;
    return (
      <main className="customer-display-screen customer-transfer">
        <section>
          <h1>Rajainawa Restaurant</h1>
          <p>Online bank transfer</p>
          <strong>{formatCurrency(totalCents / 100)}</strong>
          <dl>
            <dt>Bank</dt><dd>{bank.bankName}</dd>
            <dt>Account number</dt><dd>{bank.accountNumber}</dd>
            <dt>Account holder</dt><dd>{bank.accountHolderName}</dd>
            <dt>Branch</dt><dd>{bank.branch}</dd>
          </dl>
        </section>
      </main>
    );
  }

  return (
    <main className="customer-display-screen" aria-label="Rajainawa Restaurant">
      <img
        src="/images/rajainawa-display.webp"
        alt="Rajainawa Restaurant"
        className="customer-display-banner"
        draggable={false}
        loading="eager"
        fetchPriority="high"
      />
    </main>
  );
}
