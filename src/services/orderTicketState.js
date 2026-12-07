export const ticketStatuses = ["pending", "preparing", "ready", "served"];

export function ticketCounts(order) {
  if (order.ticketCounts) return order.ticketCounts;
  if (order.ticketCount !== 1 || !ticketStatuses.includes(order.status)) {
    throw new Error("This order needs ticket migration before it can be changed.");
  }
  return Object.fromEntries(ticketStatuses.map((status) => [status, Number(order.status === status)]));
}

export function aggregateTicketStatus(counts) {
  if (!counts.pending && !counts.preparing && !counts.ready) return "served";
  if (!counts.pending && !counts.preparing) return "ready";
  if (!counts.preparing && !counts.ready && !counts.served) return "pending";
  return "preparing";
}
