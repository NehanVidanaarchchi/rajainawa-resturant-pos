export const customerDisplayKey = "rajainawa-transfer-display";

export function publishTransfer(bank, totalCents) {
  const transfer = bank ? { bank, totalCents, expiresAt: Date.now() + 15000 } : null;
  try {
    if (transfer) localStorage.setItem(customerDisplayKey, JSON.stringify(transfer));
    else localStorage.removeItem(customerDisplayKey);
  } catch {
    // BroadcastChannel can still reach the customer window.
  }
  if (typeof BroadcastChannel !== "undefined") {
    try {
      const channel = new BroadcastChannel(customerDisplayKey);
      try {
        channel.postMessage(transfer);
      } finally {
        channel.close();
      }
    } catch {
      // Browser storage remains available in contexts where the channel is blocked.
    }
  }
}

export function readTransfer() {
  try {
    const value = JSON.parse(localStorage.getItem(customerDisplayKey));
    return value?.expiresAt > Date.now() ? value : null;
  } catch {
    return null;
  }
}
