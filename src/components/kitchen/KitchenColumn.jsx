import {
  Clock3,
  Flame,
  CheckCircle2,
  ClipboardList,
} from "lucide-react";

import KitchenOrderCard from
  "./KitchenOrderCard";

const config = {
  active: { title: "Active tickets", icon: ClipboardList, empty: "No active tickets" },
  pending: {
    title: "Pending",
    icon: Clock3,
    empty: "No incoming orders",
  },

  preparing: {
    title: "Preparing",
    icon: Flame,
    empty: "No orders being prepared",
  },

  ready: {
    title: "Ready",
    icon: CheckCircle2,
    empty: "No completed food orders",
  },
};

export default function KitchenColumn({
  status,
  orders,
  now,
  isOnline,
  updatingIds,
  onUpdate,
}) {
  const column = config[status];

  const Icon = column.icon;

  return (
    <section
      className={`kds-column ${status}`}
    >

      <div className="kds-column-header">

        <Icon size={21} />

        <h2>{column.title}</h2>

        <span className="kds-column-count">
          {orders.length}
        </span>

      </div>

      <div className="kds-column-content">

        {orders.length === 0 ? (
          <div className="kds-empty">
            <ClipboardList size={36} />

            <h3>{column.empty}</h3>

            <p>
              Orders will appear here
              automatically.
            </p>
          </div>
        ) : (
          orders.map((order) => (
            <KitchenOrderCard
              key={order.id}
              order={order}
              now={now}
              isOnline={isOnline}
              updating={
                updatingIds.includes(
                  order.id
                )
              }
              onUpdate={onUpdate}
            />
          ))
        )}

      </div>

    </section>
  );
}
